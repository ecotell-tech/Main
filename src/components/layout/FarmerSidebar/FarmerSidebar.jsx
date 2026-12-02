import { NavLink } from 'react-router-dom';
import { APP_CONFIG } from '@constants/appConfig';
import { useFarmerAuth } from '@context/FarmerAuthContext';
import Avatar from '@common/Avatar/Avatar';

const NAV_ITEMS = [
  { to: '/farmer', label: 'My Reports', icon: 'fas fa-flask-vial', end: true },
  { to: '/farmer/new-test', label: 'New Soil Test', icon: 'fas fa-plus' },
];

/** Farmer-portal counterpart to layout/Sidebar — same visual language (dark green
 * panel, logo header, active-link highlight), but just the 2 screens a farmer has,
 * no role/permission-driven registry since there's only one kind of visitor here. */
export default function FarmerSidebar({ isOpen, onClose }) {
  const { currentFarmer, logout } = useFarmerAuth();

  return (
    <>
      <div
        className={`fixed inset-0 z-40 bg-black/50 transition-opacity duration-300 lg:hidden ${
          isOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
        onClick={onClose}
        aria-hidden="true"
      />

      <aside
        className={`fixed inset-y-0 left-0 z-50 flex flex-col text-white transition-transform duration-300 ${
          isOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
        style={{ width: 'var(--sidebar-w)', background: 'linear-gradient(180deg, #052e21 0%, #14532d 100%)' }}
        aria-label="Primary navigation"
      >
        {/* Logo / Brand */}
        <div className="flex items-center gap-3 px-5 py-5 border-b border-white/10 shrink-0" style={{ paddingTop: 'calc(1.25rem + var(--safe-top))' }}>
          <div className="flex items-center justify-center w-9 h-9 rounded-xl bg-white/15">
            <img src={APP_CONFIG.brand.logoSrc} alt={`${APP_CONFIG.brand.name} logo`} width={22} height={22} />
          </div>
          <div>
            <div className="text-[0.85rem] font-bold font-heading leading-tight">My Soil Test</div>
            <div className="text-[0.65rem] text-white/55 leading-tight">{APP_CONFIG.brand.name}</div>
          </div>
        </div>

        {/* Navigation */}
        <nav className="flex-1 overflow-y-auto py-4 px-3 space-y-0.5" aria-label="Farmer portal navigation">
          <div className="px-3 mb-2 text-[0.6rem] font-semibold uppercase tracking-widest text-white/35">Soil Testing</div>
          {NAV_ITEMS.map(({ to, label, icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              onClick={onClose}
              className={({ isActive }) =>
                `relative flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-[0.83rem] font-medium transition-colors mb-0.5 ${
                  isActive
                    ? "bg-white/20 text-white font-semibold before:content-[''] before:absolute before:left-0 before:top-1/2 before:-translate-y-1/2 before:w-[3px] before:h-6 before:bg-white/90 before:rounded-r-full"
                    : 'text-white/65 hover:bg-white/10 hover:text-white'
                }`
              }
            >
              <i className={`${icon} w-4 text-center text-sm shrink-0`} aria-hidden="true" />
              <span className="flex-1 truncate">{label}</span>
            </NavLink>
          ))}
        </nav>

        {/* Sidebar footer */}
        <div className="shrink-0 border-t border-white/10 p-3" style={{ paddingBottom: 'calc(0.75rem + var(--safe-bottom))' }}>
          <div className="flex items-center gap-2.5 p-2 rounded-xl hover:bg-white/10 transition-colors">
            <Avatar initials={currentFarmer?.name?.slice(0, 2).toUpperCase() ?? '??'} size="md" />
            <div className="flex-1 min-w-0">
              <div className="text-[0.82rem] font-semibold truncate">{currentFarmer?.name}</div>
              <div className="text-[0.65rem] text-white/60 truncate">{currentFarmer?.village || currentFarmer?.mobile}</div>
            </div>
            <button
              className="flex items-center justify-center w-7 h-7 rounded-lg text-white/60 hover:text-white hover:bg-white/15 transition-colors"
              onClick={logout}
              title="Logout"
              aria-label="Logout"
            >
              <i className="fas fa-sign-out-alt text-xs" aria-hidden="true" />
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}
