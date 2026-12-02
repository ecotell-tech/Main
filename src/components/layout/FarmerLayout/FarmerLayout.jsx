import { useState, useEffect, useCallback } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import FarmerSidebar from '@layout/FarmerSidebar/FarmerSidebar';

const TITLES = { '/farmer': 'My Reports', '/farmer/new-test': 'New Soil Test' };

/** Farmer-portal counterpart to layout/AppLayout — same sidebar-offset shell, just
 * without the role/permission machinery (notifications, impersonation, bottom nav)
 * that only makes sense for staff. */
export default function FarmerLayout() {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const location = useLocation();
  const closeSidebar = useCallback(() => setIsSidebarOpen(false), []);

  useEffect(() => { setIsSidebarOpen(false); }, [location.pathname]);

  return (
    <div className="flex min-h-screen bg-background">
      <FarmerSidebar isOpen={isSidebarOpen} onClose={closeSidebar} />

      <div
        className="flex-1 flex flex-col min-h-screen min-w-0 overflow-x-hidden"
        style={{ marginLeft: 'var(--footer-left)' }}
      >
        <header
          className="sticky top-0 z-30 flex items-center gap-4 min-h-16 px-4 sm:px-6 bg-white/95 backdrop-blur-sm border-b border-border shadow-[0_1px_3px_0_rgb(0_0_0_/_0.06)] shrink-0"
          style={{ paddingTop: 'var(--safe-top)' }}
        >
          <button
            className="lg:hidden flex items-center justify-center w-9 h-9 rounded-xl text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
            onClick={() => setIsSidebarOpen((p) => !p)}
            aria-label="Toggle sidebar navigation"
          >
            <i className="fas fa-bars text-sm" aria-hidden="true" />
          </button>
          <div className="text-base font-bold text-foreground font-heading leading-tight">
            {TITLES[location.pathname] ?? 'My Soil Test'}
          </div>
        </header>

        <main className="flex-1 p-3 sm:p-4 lg:p-6" style={{ paddingBottom: 'var(--main-pb-no-nav)' }}>
          <Outlet />
        </main>
      </div>
    </div>
  );
}
