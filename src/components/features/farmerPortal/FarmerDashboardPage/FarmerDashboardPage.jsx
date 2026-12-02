import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import Button from '@common/Button/Button';
import { useFarmerAuth } from '@context/FarmerAuthContext';
import { useToast } from '@hooks/useToast';
import { listMySoilTests, getMySoilTestReport } from '@services/farmerPortalService';
import { reportToBlobUrl } from '@features/soilTest/SoilTestPage/reportDocument';

const STATUS_STYLE = {
  completed:  'bg-green-100 text-green-700',
  processing: 'bg-amber-100 text-amber-700',
  pending:    'bg-blue-100 text-blue-700',
  failed:     'bg-red-100 text-red-700',
  error:      'bg-red-100 text-red-700',
};

function fmtDate(iso) {
  if (!iso) return '—';
  const d = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : `${iso}Z`);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}

export default function FarmerDashboardPage() {
  const { currentFarmer } = useFarmerAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [rows, setRows]       = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState('');
  const [openingId, setOpeningId] = useState(null);

  const load = useCallback(() => {
    setLoading(true);
    setError('');
    listMySoilTests({ page: 1, limit: 50 })
      .then((res) => setRows(res.items))
      .catch((err) => setError(err.message || 'Could not load your soil tests.'))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  async function handleViewResult(row) {
    const tab = window.open('', '_blank');
    if (!tab) { showToast('Allow pop-ups for this site to open the report.', 'error'); return; }
    tab.document.write('<p style="font-family:sans-serif;padding:24px">Preparing report…</p>');

    setOpeningId(row.id);
    try {
      const res = await getMySoilTestReport(row.id);
      if (res.status === 'completed' && res.report) {
        tab.location.replace(await reportToBlobUrl(res.report, row));
      } else {
        tab.close();
        if (res.status === 'failed' || res.status === 'error') {
          showToast(res.failure?.message || 'The soil test could not be completed.', 'error');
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

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      {/* Welcome message */}
      <div className="rounded-2xl border border-border bg-card shadow-sm p-5">
        <h1 className="text-lg font-extrabold text-foreground font-heading">
          Welcome, {currentFarmer?.name?.split(' ')[0]} 👋
        </h1>
        <p className="text-sm text-muted-foreground mt-1">
          {currentFarmer?.village ? `${currentFarmer.village}, ` : ''}{currentFarmer?.district}
        </p>
      </div>

      {/* My Reports section */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-foreground"><i className="fas fa-flask-vial text-primary mr-2" aria-hidden="true" />My Reports</h2>
          <Button variant="primary" size="sm" onClick={() => navigate('/farmer/new-test')}>
            <i className="fas fa-plus mr-2" aria-hidden="true" />New soil test
          </Button>
        </div>

        {error && (
          <div role="alert" className="rounded-xl bg-destructive/10 border border-destructive/20 px-4 py-3 text-sm text-destructive flex items-center gap-2">
            <i className="fas fa-circle-exclamation" aria-hidden="true" /> {error}
            <button className="ml-auto underline text-xs" onClick={load}>Retry</button>
          </div>
        )}

        {loading ? (
          <div className="flex items-center justify-center py-16 text-muted-foreground text-sm">
            <i className="fas fa-spinner fa-spin mr-2" />Loading…
          </div>
        ) : rows.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border p-10 text-center text-muted-foreground">
            <i className="fas fa-flask-vial text-3xl opacity-30 block mb-3" aria-hidden="true" />
            No soil tests yet.
            <Button variant="primary" size="sm" className="mt-4" onClick={() => navigate('/farmer/new-test')}>
              Order your first soil test
            </Button>
          </div>
        ) : (
          <div className="space-y-2.5">
            {rows.map((row) => (
              <div key={row.id} className="rounded-2xl border border-border bg-card shadow-sm p-4 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs text-muted-foreground truncate">{row.partner_order_id}</span>
                    <span className={`px-2 py-0.5 rounded-full text-[0.65rem] font-semibold capitalize shrink-0 ${STATUS_STYLE[row.status] ?? 'bg-muted text-muted-foreground'}`}>{row.status}</span>
                  </div>
                  <div className="text-sm font-semibold text-foreground mt-0.5">{row.crop || 'General advice'}</div>
                  <div className="text-xs text-muted-foreground mt-0.5">{[row.village, row.district].filter(Boolean).join(', ')} · {fmtDate(row.created_at)}</div>
                  {row.error_message && <div className="text-xs text-destructive mt-1">{row.error_message}</div>}
                </div>
                <Button
                  size="sm" variant={row.status === 'completed' ? 'primary' : 'outline'}
                  onClick={() => handleViewResult(row)} disabled={openingId === row.id} className="shrink-0"
                >
                  {openingId === row.id
                    ? <i className="fas fa-spinner fa-spin" aria-hidden="true" />
                    : <i className={`fas ${row.status === 'completed' ? 'fa-file-pdf' : 'fa-rotate'} mr-2`} aria-hidden="true" />}
                  {row.status === 'completed' ? 'View result' : 'Check status'}
                </Button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
