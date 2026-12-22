import { memo } from 'react';
import { NavLink } from 'react-router-dom';
import { ArrowLeftRight, LayoutDashboard, Tags, Users, Wallet, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

// Navigation items. adminOnly items are hidden for other roles
// (the backend still blocks non-admins from the admin APIs).
const NAV_ITEMS = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/transactions', label: 'Transactions', icon: ArrowLeftRight },
  { to: '/categories', label: 'Categories', icon: Tags },
  { to: '/users', label: 'Users', icon: Users, adminOnly: true },
];

const ROLE_INFO = {
  admin: { label: 'Admin', description: 'Full access' },
  user: { label: 'User', description: 'Manage your own transactions' },
  'read-only': { label: 'Read-only', description: 'View only' },
};

function Sidebar({ open, onClose }) {
  const { user, isAdmin, role } = useAuth();
  const items = NAV_ITEMS.filter((item) => !item.adminOnly || isAdmin);
  const roleInfo = ROLE_INFO[role] ?? { label: role, description: '' };
  const initial = user?.name?.trim().charAt(0).toUpperCase() || '?';

  return (
    <>
      {/* Dark overlay behind the sidebar on small screens */}
      {open && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/40 backdrop-blur-sm lg:hidden"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-slate-200 bg-white shadow-xl transition-transform duration-200 lg:translate-x-0 lg:shadow-none dark:border-slate-800 dark:bg-slate-900 ${
          open ? 'translate-x-0' : '-translate-x-full'
        }`}
        aria-label="Main navigation"
      >
        {/* Brand */}
        <div className="flex h-16 items-center justify-between gap-2 px-5">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-sm">
              <Wallet className="h-5 w-5" aria-hidden="true" />
            </div>
            <span className="text-sm font-semibold leading-tight text-slate-900 dark:text-white">
              Personal Finance Tracker
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white lg:hidden"
            aria-label="Close menu"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Links */}
        <nav className="flex-1 overflow-y-auto px-3 py-4">
          <p className="mb-2 px-3 text-xs font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
            Menu
          </p>
          <ul className="space-y-1">
            {items.map(({ to, label, icon: Icon, end }) => (
              <li key={to}>
                <NavLink
                  to={to}
                  end={end}
                  className={({ isActive }) =>
                    `group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                      isActive
                        ? 'bg-indigo-50 text-indigo-700 dark:bg-violet-500/15 dark:text-violet-200'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white'
                    }`
                  }
                >
                  {({ isActive }) => (
                    <>
                      {/* Small coloured bar on the left of the active item */}
                      {isActive && (
                        <span
                          className="absolute inset-y-2 left-0 w-1 rounded-r-full bg-indigo-600 dark:bg-violet-400"
                          aria-hidden="true"
                        />
                      )}
                      <Icon
                        className={`h-5 w-5 shrink-0 ${
                          isActive
                            ? 'text-indigo-600 dark:text-violet-300'
                            : 'text-slate-400 group-hover:text-slate-600 dark:text-slate-500 dark:group-hover:text-slate-300'
                        }`}
                        aria-hidden="true"
                      />
                      {label}
                    </>
                  )}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>

        {/* Signed-in user and their access level */}
        <div className="border-t border-slate-200 p-3 dark:border-slate-800">
          <div className="flex items-center gap-3 rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
            <div
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-sm font-semibold text-indigo-700 dark:bg-violet-500/20 dark:text-violet-200"
              aria-hidden="true"
            >
              {initial}
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">{user?.name}</p>
              <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                {roleInfo.label}
                {roleInfo.description && ` · ${roleInfo.description}`}
              </p>
            </div>
          </div>
        </div>
      </aside>
    </>
  );
}

// memo: the sidebar only re-renders when its props (open, onClose) change.
export default memo(Sidebar);
