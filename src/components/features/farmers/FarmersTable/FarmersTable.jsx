import { useMemo } from 'react';
import { useNavigate }  from 'react-router-dom';
import DataTable    from '@common/DataTable/DataTable';
import Badge        from '@common/Badge/Badge';
import Avatar       from '@common/Avatar/Avatar';
import Button       from '@common/Button/Button';
import PlanMiniStatus from '@common/PlanMiniStatus/PlanMiniStatus';
import { ROUTES }   from '@constants/routes';
import FORM_OPTIONS from '@data/config/formOptions.json';

const STATUS_OPTIONS = FORM_OPTIONS.planStatusOptions;

const inputCls = 'h-9 px-3 rounded-lg border border-input bg-white text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring transition-colors';

const SCORE_INFO = (s) =>
  s >= 70 ? { variant: 'success', label: 'High',   color: 'hsl(var(--primary))' }
  : s >= 40 ? { variant: 'warning', label: 'Medium', color: '#9A5000' }
  :           { variant: 'muted',   label: 'Low',    color: '#92400e' };

const PLAN_VARIANT = { active: 'success', pending: 'warning', completed: 'info', rejected: 'destructive' };
// No column is marked sortable — rows always come back in the server's default order
// (newest first). DataTable requires this prop regardless; onSortChange is a no-op.
const NO_SORT = { key: 'created_at', dir: 'desc' };
const noopSort = () => {};

export default function FarmersTable({
  farmers,
  role,
  loading,
  searchQuery,
  onSearchChange,
  statusFilter,
  onStatusChange,
  page,
  pageSize = 10,
  setPageSize,
  total,
  setPage,
  onLogVisit,
  onReject,
  onApprove,
  approvingId,
}) {
  const navigate   = useNavigate();
  const isTeamLead = role === 'team_lead' || role === 'supervisor';
  const isRep      = role === 'agronomist' || role === 'data_entry_operator';

  const columns = useMemo(() => {
    const cols = [
      {
        key: 'farmer', header: 'Farmer',
        render: (farmer) => {
          const isRejected = farmer.reviewStatus === 'rejected';
          return (
            <div className="flex items-center gap-2">
              <Avatar initials={farmer.initials} gradient={farmer.avatarGradient} size="sm" />
              <div>
                <div className="text-xs font-semibold text-foreground">{farmer.name}</div>
                <div className="text-[0.68rem] text-muted-foreground flex items-center gap-1">
                  ID: {farmer.farmer_code ?? farmer.id}
                  {farmer.registrationSource === 'bulk_import' && (
                    <span className="inline-flex items-center gap-1 px-1 py-0.5 rounded bg-blue-50 text-blue-600 text-[0.58rem] font-semibold" title="Imported via spreadsheet upload">
                      <i className="fas fa-file-import text-[0.5rem]" />
                      Imported
                    </span>
                  )}
                </div>
                {isRejected && (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-red-100 text-red-700 text-[0.6rem] font-semibold mt-0.5">
                    <i className="fas fa-times-circle text-[0.55rem]" />
                    Rejected
                  </span>
                )}
                {isTeamLead && farmer.reviewStatus === 'pending_review' && (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 text-[0.6rem] font-semibold mt-0.5">
                    <i className="fas fa-clock text-[0.55rem]" />
                    Pending review
                  </span>
                )}
                {farmer.reviewStatus === 'approved' && (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-green-50 text-green-700 text-[0.6rem] font-semibold mt-0.5">
                    <i className="fas fa-check-circle text-[0.55rem]" />
                    Approved
                  </span>
                )}
              </div>
            </div>
          );
        },
      },
      {
        key: 'location', header: 'Village / District',
        render: (farmer) => (
          <>
            <div className="text-xs">{farmer.village}</div>
            <div className="text-[0.68rem] text-muted-foreground">{farmer.district}</div>
          </>
        ),
      },
      { key: 'crop', header: 'Crop', render: (farmer) => <span className="text-xs">{farmer.crop}</span> },
      { key: 'land', header: 'Land (Ac)', render: (farmer) => <span className="text-xs">{farmer.landAcres != null ? Number(farmer.landAcres).toFixed(1) : '—'}</span> },
      {
        key: 'score', header: 'Adoption Score',
        render: (farmer) => {
          const si = SCORE_INFO(farmer.adoptionScore);
          return (
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-bold" style={{ color: si.color }}>{farmer.adoptionScore}</span>
              <Badge variant={si.variant}>{si.label}</Badge>
            </div>
          );
        },
      },
      {
        key: 'status', header: 'Plan Status',
        render: (farmer) => (
          <Badge variant={PLAN_VARIANT[farmer.planStatus] ?? 'warning'}>
            <i className="fas fa-circle text-[0.4rem]" aria-hidden="true" />
            {' '}{farmer.planStatus.charAt(0).toUpperCase() + farmer.planStatus.slice(1)}
          </Badge>
        ),
      },
    ];

    if (isTeamLead) {
      cols.push({
        key: 'registeredBy', header: 'Registered By',
        render: (farmer) => (
          <>
            <div className="text-xs font-medium text-foreground">{farmer.repName}</div>
            {farmer.rejectionReason && (
              <div className="text-[0.62rem] text-red-600 mt-0.5 max-w-[140px] truncate" title={farmer.rejectionReason}>
                <i className="fas fa-comment-slash mr-0.5" />
                {farmer.rejectionReason}
              </div>
            )}
          </>
        ),
      });
    }

    cols.push(
      { key: 'components', header: 'Components', render: (farmer) => <PlanMiniStatus components={farmer.components} /> },
      { key: 'lastVisit', header: 'Last Visit', render: (farmer) => <span className="text-xs">{farmer.lastVisit}</span> },
      {
        key: 'actions', header: 'Actions', align: 'right', stickyRight: '0',
        className: 'shadow-[-8px_0_8px_-8px_rgba(0,0,0,0.18)]',
        render: (farmer) => {
          const isRejected = farmer.reviewStatus === 'rejected';
          return (
            <div className="flex gap-1 justify-end">
              <Button variant="blue" size="sm" onClick={() => navigate(`/app/farmers/${farmer.id}`)} aria-label={`View detail for ${farmer.name}`}>
                <i className="fas fa-eye" aria-hidden="true" />
              </Button>
              {isRep && isRejected && (
                <Button
                  variant="outline" size="sm"
                  onClick={() => navigate(ROUTES.abs.registerFarmer, { state: { resumeFarmerId: farmer.id } })}
                  aria-label={`Edit rejected record for ${farmer.name}`}
                  title={farmer.rejectionReason ? `Rejected: ${farmer.rejectionReason}` : 'Record rejected — click to edit'}
                  className="border-red-300 text-red-600 hover:bg-red-50"
                >
                  <i className="fas fa-pencil" aria-hidden="true" />
                </Button>
              )}
              {isTeamLead && !isRejected && farmer.reviewStatus === 'pending_review' && (
                <Button
                  variant="ghost" size="sm" disabled={approvingId === farmer.id}
                  onClick={() => onApprove?.(farmer)} aria-label={`Approve registration of ${farmer.name}`}
                  title="Approve this registration" className="text-green-600 hover:bg-green-50 hover:text-green-700"
                >
                  {approvingId === farmer.id
                    ? <i className="fas fa-spinner fa-spin" aria-hidden="true" />
                    : <i className="fas fa-check-circle" aria-hidden="true" />}
                </Button>
              )}
              {isTeamLead && !isRejected && (
                <Button
                  variant="ghost" size="sm" onClick={() => onReject?.(farmer)}
                  aria-label={`Reject registration of ${farmer.name}`} title="Reject this registration"
                  className="text-red-500 hover:bg-red-50 hover:text-red-700"
                >
                  <i className="fas fa-times-circle" aria-hidden="true" />
                </Button>
              )}
              {!isTeamLead && (
                <Button
                  variant="ghost" size="sm" disabled={farmer.planStatus === 'completed'}
                  onClick={() => onLogVisit?.(farmer)} aria-label={`Log visit for ${farmer.name}`}
                >
                  <i className="fas fa-map-marker-alt" aria-hidden="true" />
                </Button>
              )}
            </div>
          );
        },
      },
    );

    return cols;
  }, [isTeamLead, isRep, navigate, onApprove, onReject, onLogVisit, approvingId]);

  return (
    <>
      {/* Search & Filter bar */}
      <div className="flex flex-col sm:flex-row flex-wrap gap-2 sm:gap-3 mb-4">
        <div className="relative flex-1 min-w-0 sm:min-w-[220px]">
          <i className="fas fa-search absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground text-sm pointer-events-none" aria-hidden="true" />
          <input
            type="text"
            className={`${inputCls} pl-9 w-full`}
            placeholder="Search name, mobile, village, district..."
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            aria-label="Search farmers"
          />
        </div>
        <select
          className={`${inputCls} flex-1 sm:flex-none pr-8`}
          value={statusFilter}
          onChange={(e) => onStatusChange(e.target.value)}
          aria-label="Filter by status"
        >
          <option value="">All Status</option>
          {STATUS_OPTIONS.map((s) => (
            <option key={s} value={s}>{s.charAt(0).toUpperCase() + s.slice(1)}</option>
          ))}
        </select>
      </div>

      {/* Mobile card view */}
      <div className="md:hidden space-y-2.5">
        {farmers.length > 0 ? farmers.map((farmer) => {
          const si  = SCORE_INFO(farmer.adoptionScore);
          const cap = (str) => str.charAt(0).toUpperCase() + str.slice(1);
          const isRejected = farmer.reviewStatus === 'rejected';
          return (
            <div key={farmer.id} className={`rounded-2xl border bg-card shadow-sm p-4 space-y-3 ${isRejected ? 'border-red-200' : 'border-border'}`}>
              <div className="flex items-center gap-3">
                <Avatar initials={farmer.initials} gradient={farmer.avatarGradient} size="md" />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5">
                    <div className="text-sm font-semibold text-foreground truncate">{farmer.name}</div>
                    {farmer.registrationSource === 'bulk_import' && (
                      <span className="inline-flex items-center gap-1 px-1 py-0.5 rounded bg-blue-50 text-blue-600 text-[0.58rem] font-semibold shrink-0" title="Imported via spreadsheet upload">
                        <i className="fas fa-file-import text-[0.5rem]" />
                        Imported
                      </span>
                    )}
                  </div>
                  <div className="text-[0.68rem] text-muted-foreground">{farmer.village}, {farmer.district}</div>
                  {isTeamLead && (
                    <div className="text-[0.62rem] text-primary/70 mt-0.5">
                      <i className="fas fa-user mr-1" />
                      {farmer.repName}
                    </div>
                  )}
                  {isRejected && (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-red-100 text-red-700 text-[0.6rem] font-semibold mt-0.5">
                      <i className="fas fa-times-circle text-[0.55rem]" />
                      Rejected{farmer.rejectionReason ? ` — ${farmer.rejectionReason}` : ''}
                    </span>
                  )}
                </div>
                <Badge variant={PLAN_VARIANT[farmer.planStatus] ?? 'warning'}>{cap(farmer.planStatus)}</Badge>
              </div>
              <div className="grid grid-cols-3 gap-2 text-xs">
                <div>
                  <div className="text-[0.6rem] text-muted-foreground uppercase tracking-wide mb-0.5">Crop</div>
                  <div className="font-medium">{farmer.crop}</div>
                </div>
                <div>
                  <div className="text-[0.6rem] text-muted-foreground uppercase tracking-wide mb-0.5">Land</div>
                  <div className="font-medium">{farmer.landAcres != null ? Number(farmer.landAcres).toFixed(1) : '—'} Ac</div>
                </div>
                <div>
                  <div className="text-[0.6rem] text-muted-foreground uppercase tracking-wide mb-0.5">Score</div>
                  <span className="font-bold" style={{ color: si.color }}>{farmer.adoptionScore}</span>
                  <span className="text-[0.65rem] text-muted-foreground ml-1">{si.label}</span>
                </div>
              </div>
              <div className="flex items-center justify-between">
                <div className="text-[0.68rem] text-muted-foreground">
                  <i className="fas fa-calendar-check mr-1 opacity-60" aria-hidden="true" />
                  {farmer.lastVisit}
                </div>
                <div className="flex gap-1.5">
                  <Button variant="blue" size="sm" onClick={() => navigate(`/app/farmers/${farmer.id}`)}>
                    <i className="fas fa-eye" aria-hidden="true" /> View
                  </Button>
                  {isTeamLead && !isRejected && farmer.reviewStatus === 'pending_review' && (
                    <Button
                      variant="ghost" size="sm"
                      className="text-green-600 hover:bg-green-50"
                      disabled={approvingId === farmer.id}
                      onClick={() => onApprove?.(farmer)}
                    >
                      {approvingId === farmer.id
                        ? <i className="fas fa-spinner fa-spin" aria-hidden="true" />
                        : <i className="fas fa-check-circle" aria-hidden="true" />} Approve
                    </Button>
                  )}
                  {isTeamLead && !isRejected && (
                    <Button
                      variant="ghost" size="sm"
                      className="text-red-500 hover:bg-red-50"
                      onClick={() => onReject?.(farmer)}
                    >
                      <i className="fas fa-times-circle" aria-hidden="true" /> Reject
                    </Button>
                  )}
                  {(role === 'agronomist' || role === 'data_entry_operator') && isRejected && (
                    <Button
                      variant="outline" size="sm"
                      className="border-red-300 text-red-600"
                      onClick={() => navigate('/app/register', { state: { resumeFarmerId: farmer.id } })}
                    >
                      <i className="fas fa-pencil" aria-hidden="true" /> Edit
                    </Button>
                  )}
                  {!isTeamLead && (
                    <Button variant="ghost" size="sm" disabled={farmer.planStatus === 'completed'} onClick={() => onLogVisit?.(farmer)}>
                      <i className="fas fa-map-marker-alt" aria-hidden="true" /> Visit
                    </Button>
                  )}
                </div>
              </div>
            </div>
          );
        }) : !loading && (
          <div className="py-12 text-center text-muted-foreground text-sm">
            <i className="fas fa-search mr-2" aria-hidden="true" />
            No farmers match the current filters.
          </div>
        )}
        <div className="text-xs text-muted-foreground px-1 py-2">
          Showing {farmers.length} of {total} farmers
        </div>
      </div>

      {/* Desktop table */}
      <div className="hidden md:block">
        <DataTable
          columns={columns}
          rows={farmers}
          rowKey={(f) => f.id}
          loading={loading}
          sort={NO_SORT}
          onSortChange={noopSort}
          page={page}
          pageSize={pageSize}
          total={total}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
          empty={(
            <>
              <i className="fas fa-search mr-2" aria-hidden="true" />
              No farmers match the current filters.
            </>
          )}
        />
      </div>
    </>
  );
}
