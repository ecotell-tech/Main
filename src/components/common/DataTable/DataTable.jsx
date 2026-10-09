import { useMemo } from 'react';

/**
 * DataTable — server-driven table with sortable headers and full pagination.
 *
 * The parent owns the data, sort and page state (so sorting/paging happen on the server and cover
 * every row, not just the visible page); this component renders it and reports changes.
 *
 * @param {Object}   props
 * @param {Array<{
 *   key: string,                    unique column id; also the default sort key
 *   header: React.ReactNode,
 *   sortable?: boolean,
 *   sortKey?: string,               server sort key when it differs from `key`
 *   align?: 'left'|'center'|'right',
 *   className?: string,             extra classes for the cell
 *   stickyRight?: string,           pin the column to the right edge at this offset (e.g. '0', '8.5rem')
 *   render: (row, index: number) => React.ReactNode,
 * }>} props.columns
 * @param {Array}    props.rows
 * @param {(row) => string|number} props.rowKey
 * @param {boolean}  [props.loading]
 * @param {{ key: string, dir: 'asc'|'desc' }} props.sort
 * @param {(sort: { key: string, dir: 'asc'|'desc' }) => void} props.onSortChange
 * @param {number}   props.page          1-based
 * @param {number}   props.pageSize
 * @param {number}   props.total
 * @param {(page: number) => void}     props.onPageChange
 * @param {(size: number) => void}     props.onPageSizeChange
 * @param {number[]} [props.pageSizeOptions]
 * @param {React.ReactNode} [props.empty]  shown when there are no rows
 */

const ALIGN = { left: 'text-left', center: 'text-center', right: 'text-right' };

// Pinned columns need an opaque background so scrolled content slides underneath them.
const STICKY_TH = 'sticky z-10 bg-[hsl(var(--muted))]';
const STICKY_TD = 'sticky z-[1] bg-card group-hover:bg-[hsl(var(--muted))]';

function SortIcon({ state }) {
  const cls = state === 'asc' ? 'fa-sort-up' : state === 'desc' ? 'fa-sort-down' : 'fa-sort';
  return <i className={`fas ${cls} text-[0.7rem] ${state ? 'text-primary' : 'opacity-40'}`} aria-hidden="true" />;
}

/** 1 … 4 5 [6] 7 8 … 20 — always the first, last and a window around the current page. */
function pageWindow(page, pages) {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1);
  const out = [1];
  const from = Math.max(2, page - 1);
  const to = Math.min(pages - 1, page + 1);
  if (from > 2) out.push('…');
  for (let p = from; p <= to; p += 1) out.push(p);
  if (to < pages - 1) out.push('…');
  out.push(pages);
  return out;
}

export default function DataTable({
  columns, rows, rowKey, loading = false,
  sort, onSortChange,
  page, pageSize, total, onPageChange, onPageSizeChange, pageSizeOptions = [10, 20, 50],
  empty,
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const first = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const last = Math.min(total, page * pageSize);
  const window = useMemo(() => pageWindow(page, pages), [page, pages]);

  function toggleSort(col) {
    const key = col.sortKey ?? col.key;
    onSortChange(sort.key === key ? { key, dir: sort.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'asc' });
  }

  const pageBtn = 'min-w-8 h-8 px-2 rounded-lg text-xs font-semibold border transition-colors disabled:opacity-40 disabled:cursor-not-allowed';

  return (
    <div className="bg-card rounded-2xl border border-border shadow-sm overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-muted/50 border-b border-border">
              {columns.map((col) => {
                const key = col.sortKey ?? col.key;
                const state = col.sortable && sort.key === key ? sort.dir : null;
                return (
                  <th
                    key={col.key}
                    scope="col"
                    aria-sort={col.sortable ? (state === 'asc' ? 'ascending' : state === 'desc' ? 'descending' : 'none') : undefined}
                    style={col.stickyRight != null ? { right: col.stickyRight } : undefined}
                    className={`px-3 py-3 text-[0.68rem] font-bold uppercase tracking-wide text-muted-foreground whitespace-nowrap ${ALIGN[col.align ?? 'left']} ${col.stickyRight != null ? STICKY_TH : ''} ${col.className ?? ''}`}
                  >
                    {col.sortable ? (
                      <button
                        type="button"
                        onClick={() => toggleSort(col)}
                        className={`inline-flex items-center gap-1.5 uppercase tracking-wide font-bold hover:text-foreground transition-colors ${state ? 'text-foreground' : ''}`}
                        title={`Sort by ${typeof col.header === 'string' ? col.header : col.key}`}
                      >
                        {col.header}<SortIcon state={state} />
                      </button>
                    ) : col.header}
                  </th>
                );
              })}
            </tr>
          </thead>

          <tbody className="divide-y divide-border">
            {loading && [...Array(Math.min(pageSize, 6))].map((_, i) => (
              <tr key={`sk-${i}`} className="animate-pulse">
                {columns.map((c) => <td key={c.key} className="px-3 py-4"><div className="h-3 bg-muted rounded w-3/4" /></td>)}
              </tr>
            ))}

            {!loading && rows.length === 0 && (
              <tr><td colSpan={columns.length} className="px-4 py-14 text-center text-muted-foreground">{empty ?? 'No records found.'}</td></tr>
            )}

            {!loading && rows.map((row, i) => (
              <tr key={rowKey(row)} className="group hover:bg-muted/20 transition-colors">
                {columns.map((col) => (
                  <td
                    key={col.key}
                    style={col.stickyRight != null ? { right: col.stickyRight } : undefined}
                    className={`px-3 py-2.5 align-middle ${ALIGN[col.align ?? 'left']} ${col.stickyRight != null ? STICKY_TD : ''} ${col.className ?? ''}`}
                  >
                    {col.render(row, (page - 1) * pageSize + i)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Footer: range · rows per page · page buttons */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-t border-border bg-muted/30 text-xs text-muted-foreground">
        <div className="flex items-center gap-4">
          <span>{total === 0 ? 'No results' : <>Showing <b className="text-foreground">{first}–{last}</b> of <b className="text-foreground">{total}</b></>}</span>
          <label className="flex items-center gap-2">
            Rows per page
            <select
              value={pageSize}
              onChange={(e) => onPageSizeChange(Number(e.target.value))}
              className="h-8 px-2 rounded-lg border border-input bg-card text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
            >
              {pageSizeOptions.map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
        </div>

        <nav className="flex items-center gap-1" aria-label="Pagination">
          <button type="button" className={`${pageBtn} border-border bg-card hover:bg-muted`} onClick={() => onPageChange(1)} disabled={page <= 1 || loading} aria-label="First page">
            <i className="fas fa-angles-left" aria-hidden="true" />
          </button>
          <button type="button" className={`${pageBtn} border-border bg-card hover:bg-muted`} onClick={() => onPageChange(page - 1)} disabled={page <= 1 || loading} aria-label="Previous page">
            <i className="fas fa-angle-left" aria-hidden="true" />
          </button>
          {window.map((p, i) => (p === '…'
            ? <span key={`gap-${i}`} className="px-1.5 text-muted-foreground">…</span>
            : (
              <button
                key={p}
                type="button"
                onClick={() => onPageChange(p)}
                disabled={loading}
                aria-current={p === page ? 'page' : undefined}
                className={`${pageBtn} ${p === page ? 'bg-primary text-primary-foreground border-primary' : 'border-border bg-card hover:bg-muted text-foreground'}`}
              >
                {p}
              </button>
            )))}
          <button type="button" className={`${pageBtn} border-border bg-card hover:bg-muted`} onClick={() => onPageChange(page + 1)} disabled={page >= pages || loading} aria-label="Next page">
            <i className="fas fa-angle-right" aria-hidden="true" />
          </button>
          <button type="button" className={`${pageBtn} border-border bg-card hover:bg-muted`} onClick={() => onPageChange(pages)} disabled={page >= pages || loading} aria-label="Last page">
            <i className="fas fa-angles-right" aria-hidden="true" />
          </button>
        </nav>
      </div>
    </div>
  );
}
