import { useState, useEffect, useCallback } from 'react';
import { useLocation } from 'react-router-dom';
import Button        from '@common/Button/Button';
import DataTable     from '@common/DataTable/DataTable';
import { useToast }  from '@hooks/useToast';
import { useAuth }   from '@context/AuthContext';
import { ROLES }     from '@constants/roles';
import { listSoilTests, getSoilTestReport, getSoilTestReceipt, retrySoilTest, shareSoilTestReport } from '@services/soilTestService';
import { reportToBlobUrl } from './reportDocument';
import { receiptToBlobUrl } from './receiptDocument';
import SoilTestForm  from './SoilTestForm';

const STATUS_STYLE = {
  completed:  'bg-green-100 text-green-700',
  processing: 'bg-amber-100 text-amber-700',
  pending:    'bg-blue-100 text-blue-700',
  failed:     'bg-red-100 text-red-700',
  error:      'bg-red-100 text-red-700',
};
const LANG_LABEL = { en: 'English', hi: 'हिन्दी', mr: 'मराठी' };

function fmtDate(iso) {
  if (!iso) return '—';
  // The API sends naive UTC timestamps; mark them as UTC so they show in local time.
  const d = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : `${iso}Z`);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString('en-IN', { day: 'numeric', month: 'short', year: '2-digit', hour: 'numeric', minute: '2-digit' });
}

export default function SoilTestPage() {
  const { currentUser } = useAuth();
  const { showToast }   = useToast();
  const seesEveryone = currentUser?.role === ROLES.MANAGER || currentUser?.role === ROLES.ADMIN;

  const [view, setView]       = useState('list'); // 'list' | 'form'
  const [rows, setRows]       = useState([]);
  const [total, setTotal]     = useState(0);
  const [page, setPage]       = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [sort, setSort]       = useState({ key: 'created_at', dir: 'desc' });
  const [search, setSearch]   = useState('');
  const [query, setQuery]     = useState('');     // debounced search actually sent
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState('');
  const [openingId, setOpeningId] = useState(null);
  const [receiptId, setReceiptId] = useState(null);
  const [sharingId, setSharingId] = useState(null);
  const location = useLocation();

  // Clicking "My Soil Test" in the sidebar while on the form / success screen goes back to the list.
  useEffect(() => { setView('list'); }, [location.key]);

  useEffect(() => {
    const t = setTimeout(() => { setQuery(search); setPage(1); }, 350);
    return () => clearTimeout(t);
  }, [search]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await listSoilTests({ page, limit: pageSize, search: query, sort: sort.key, dir: sort.dir });
      setRows(res.items);
      setTotal(res.total);
    } catch (err) {
      setError(err.message || 'Failed to load soil tests.');
    } finally {
      setLoading(false);
    }
  }, [page, pageSize, query, sort]);

  useEffect(() => { if (view === 'list') load(); }, [view, load]);

  async function handleRetry(row) {
    setOpeningId(row.id);
    try {
      const res = await retrySoilTest(row.id);
      if (res.ok) showToast('Order sent to MySoil.', 'success');
      else showToast(res.data?.error?.message || res.raw || `MySoil rejected the order (${res.statusCode}).`, 'error');
    } catch (err) {
      showToast(err.message || 'Could not reach MySoil. Please try again.', 'error');
    } finally {
      setOpeningId(null);
      load(); // the row now shows MySoil's latest answer
    }
  }

  async function handleShare(row) {
    setSharingId(row.id);
    try {
      const res = await shareSoilTestReport(row.id);
      if (res.ok) {
        showToast('Report link sent on WhatsApp.', 'success');
      } else if (res.link) {
        // WhatsApp isn't configured (or the send failed) — still give staff the link
        // instead of leaving them stuck, copying it to the clipboard when possible.
        try { await navigator.clipboard.writeText(res.link); } catch { /* clipboard unavailable — link is in the toast either way */ }
        showToast(`${res.error || 'Could not send automatically.'} Link copied: ${res.link}`, 'warning');
      } else {
        showToast(res.error || 'Could not send the WhatsApp message.', 'error');
      }
    } catch (err) {
      showToast(err.message || 'Could not send the WhatsApp message.', 'error');
    } finally {
      setSharingId(null);
    }
  }

  async function handleDownloadReceipt(row) {
    // Open the tab synchronously inside the click so the browser doesn't block it as a popup.
    const tab = window.open('', '_blank');
    if (!tab) { showToast('Allow pop-ups for this site to download the receipt.', 'error'); return; }
    tab.document.write('<p style="font-family:sans-serif;padding:24px">Preparing receipt…</p>');

    setReceiptId(row.id);
    try {
      const receipt = await getSoilTestReceipt(row.id);
      tab.location.replace(await receiptToBlobUrl(receipt)); // the page opens the print dialog — choose "Save as PDF"
    } catch (err) {
      tab.close();
      showToast(err.message || 'Could not prepare the receipt.', 'error');
    } finally {
      setReceiptId(null);
    }
  }

  async function handleViewResult(row) {
    // Open the tab synchronously inside the click so the browser doesn't block it as a popup.
    const tab = window.open('', '_blank');
    if (!tab) { showToast('Allow pop-ups for this site to open the report.', 'error'); return; }
    tab.document.write('<p style="font-family:sans-serif;padding:24px">Preparing report…</p>');

    setOpeningId(row.id);
    try {
      const res = await getSoilTestReport(row.id);
      if (res.status === 'completed' && res.report) {
        tab.location.replace(await reportToBlobUrl(res.report, row));
        if (row.status !== 'completed') load(); // the list row was stale — refresh it
      } else {
        tab.close();
        if (res.status === 'failed' || res.status === 'error') {
          showToast(res.failure?.message || 'MySoil could not produce this report.', 'error');
          load();
        } else {
          showToast("The satellite report isn't ready yet. Please try again in about 15 minutes.", 'info');
        }
      }
    } catch (err) {
      tab.close();
      showToast(err.message || 'Could not load the report.', 'error');
    } finally {
      setOpeningId(null);
    }
  }

  if (view === 'form') return <SoilTestForm onClose={() => setView('list')} />;

  const columns = [
    { key: 'index', header: '#', className: 'text-muted-foreground w-10', render: (_r, i) => i + 1 },
    {
      key: 'partner_order_id', header: 'Order ref', sortable: true, className: 'whitespace-nowrap',
      render: (r) => (
        <>
          <div className="font-mono text-xs">{r.partner_order_id}</div>
          {r.mode === 'test' && <span className="inline-block mt-0.5 px-1 rounded bg-amber-100 text-amber-700 text-[0.6rem] font-bold">TEST</span>}
        </>
      ),
    },
    {
      key: 'farmer_name', header: 'Farmer', sortable: true, className: 'whitespace-nowrap',
      render: (r) => (
        <>
          <div className="font-semibold text-foreground">{r.farmer_name || '—'}</div>
          <div className="text-xs text-muted-foreground">{r.farmer_mobile || ''}</div>
        </>
      ),
    },
    { key: 'location', header: 'Village / District', sortable: true, className: 'min-w-[8rem]', render: (r) => [r.village, r.district].filter(Boolean).join(', ') || '—' },
    {
      key: 'crop', header: 'Crop', sortable: true, className: 'whitespace-nowrap',
      render: (r) => (
        <>
          <div>{r.crop || <span className="text-muted-foreground">General</span>}</div>
          <div className="text-xs text-muted-foreground">{LANG_LABEL[r.language] ?? r.language}</div>
        </>
      ),
    },
    ...(seesEveryone ? [{ key: 'ordered_by', header: 'Done by', sortable: true, className: 'whitespace-nowrap', render: (r) => r.ordered_by || '—' }] : []),
    {
      key: 'status', header: 'Status', sortable: true, className: 'whitespace-nowrap',
      render: (r) => (
        <>
          <span className={`px-2 py-0.5 rounded-full text-xs font-semibold capitalize ${STATUS_STYLE[r.status] ?? 'bg-muted text-muted-foreground'}`}>{r.status}</span>
          {r.error_message && (
            <div className="text-[0.65rem] text-destructive mt-1 max-w-[16rem] leading-tight" title={r.error_message}>{r.error_message}</div>
          )}
        </>
      ),
    },
    { key: 'created_at', header: 'Date', sortable: true, className: 'whitespace-nowrap', render: (r) => fmtDate(r.created_at) },
    {
      key: 'share', header: 'Share', align: 'center',
      render: (r) => {
        const ready = r.status === 'completed';
        return (
          <span title={ready ? 'Send the report link on WhatsApp' : 'Available once the report is completed'} className={ready ? '' : 'inline-block cursor-not-allowed'}>
            <Button variant="outline" size="sm" onClick={() => handleShare(r)} disabled={!ready || sharingId === r.id} aria-label="Share on WhatsApp">
              <i className={`fas ${sharingId === r.id ? 'fa-spinner fa-spin' : 'fa-share-nodes'} mr-1.5`} aria-hidden="true" />Share
            </Button>
          </span>
        );
      },
    },
    {
      key: 'receipt', header: 'Receipt', align: 'center',
      render: (r) => {
        const accepted = !!r.report_id; // a receipt exists once MySoil has accepted the order
        return (
          <span title={accepted ? 'Download payment receipt' : 'Available once MySoil accepts the order'} className={accepted ? '' : 'inline-block cursor-not-allowed'}>
            <Button size="sm" variant="outline" onClick={() => handleDownloadReceipt(r)} disabled={!accepted || receiptId === r.id} aria-label="Download receipt">
              <i className={`fas ${receiptId === r.id ? 'fa-spinner fa-spin' : 'fa-file-invoice'} mr-1.5`} aria-hidden="true" />Download
            </Button>
          </span>
        );
      },
    },
    {
      key: 'result', header: 'Result', align: 'right', stickyRight: '0', className: 'w-[8.5rem] min-w-[8.5rem] shadow-[-8px_0_8px_-8px_rgba(0,0,0,0.18)]',
      render: (r) => {
        const resend = ['error', 'pending'].includes(r.status) && !r.report_id;
        return (
          <Button
            size="sm"
            variant={r.status === 'completed' ? 'primary' : 'outline'}
            onClick={() => (resend ? handleRetry(r) : handleViewResult(r))}
            disabled={openingId === r.id}
          >
            {openingId === r.id
              ? <i className="fas fa-spinner fa-spin mr-2" aria-hidden="true" />
              : <i className={`fas ${r.status === 'completed' ? 'fa-file-pdf' : 'fa-rotate'} mr-2`} aria-hidden="true" />}
            {r.status === 'completed' ? 'View result' : resend ? 'Retry' : 'Check result'}
          </Button>
        );
      },
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-xl font-extrabold text-foreground font-heading">
            <i className="fas fa-flask-vial text-green-700 mr-2" aria-hidden="true" />My Soil Test
          </h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            {seesEveryone ? 'Soil tests ordered by all users' : 'Soil tests you have ordered'}
          </p>
        </div>
        <Button variant="primary" onClick={() => setView('form')}>
          <i className="fas fa-plus mr-2" aria-hidden="true" /> New soil test
        </Button>
      </div>

      <div className="relative max-w-sm">
        <i className="fas fa-search text-xs text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search farmer, mobile, village, crop…"
          aria-label="Search soil tests"
          className="w-full h-10 pl-9 pr-4 text-sm rounded-xl border border-input bg-card focus:outline-none focus:ring-1 focus:ring-ring"
        />
      </div>

      {error && (
        <div role="alert" className="rounded-xl bg-destructive/10 border border-destructive/20 px-4 py-3 text-sm text-destructive flex items-center gap-2">
          <i className="fas fa-circle-exclamation" aria-hidden="true" /> {error}
          <button className="ml-auto underline text-xs" onClick={load}>Retry</button>
        </div>
      )}

      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(r) => r.id}
        loading={loading}
        sort={sort}
        onSortChange={(next) => { setSort(next); setPage(1); }}
        page={page}
        pageSize={pageSize}
        total={total}
        onPageChange={setPage}
        onPageSizeChange={(n) => { setPageSize(n); setPage(1); }}
        empty={(
          <>
            <i className="fas fa-flask-vial text-3xl opacity-30 block mb-3" aria-hidden="true" />
            {query ? 'No soil tests match your search.' : 'No soil tests yet. Start with “New soil test”.'}
          </>
        )}
      />
    </div>
  );
}
