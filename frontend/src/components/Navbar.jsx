import { memo } from 'react';
import { LogOut, Menu, Moon, Sun } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';

const ROLE_BADGE = {
  admin: 'bg-indigo-50 text-indigo-700 ring-indigo-200 dark:bg-violet-500/15 dark:text-violet-200 dark:ring-violet-500/30',
  user: 'bg-slate-100 text-slate-700 ring-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-700',
  'read-only': 'bg-amber-50 text-amber-800 ring-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-500/30',
};

const iconButton =
  'rounded-xl p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white';

function Navbar({ title, onMenuClick }) {
  const { user, role, logout } = useAuth();
  const { isDark, toggleTheme, currency, setCurrency, currencies } = useTheme();
  const initial = user?.name?.trim().charAt(0).toUpperCase() || '?';

  return (
    <header className="sticky top-0 z-20 flex h-16 items-center gap-2 border-b border-slate-200 bg-white/80 px-4 backdrop-blur-md sm:gap-3 sm:px-6 dark:border-slate-800 dark:bg-slate-900/80">
      {/* Opens the sidebar on small screens */}
      <button type="button" onClick={onMenuClick} className={`${iconButton} lg:hidden`} aria-label="Open menu">
        <Menu className="h-5 w-5" />
      </button>

      {/* Page title */}
      <h1 className="flex-1 truncate text-lg font-semibold tracking-tight text-slate-900 sm:text-xl dark:text-white">
        {title}
      </h1>

      {/* App setting: display currency */}
      <label htmlFor="currency" className="sr-only">
        Display currency
      </label>
      <select
        id="currency"
        value={currency}
        onChange={(event) => setCurrency(event.target.value)}
        className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-sm font-medium text-slate-700 shadow-sm hover:border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-slate-600"
      >
        {currencies.map((code) => (
          <option key={code} value={code}>
            {code}
          </option>
        ))}
      </select>

      {/* Light / dark toggle */}
      <button
        type="button"
        onClick={toggleTheme}
        className={iconButton}
        aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
        title={isDark ? 'Light mode' : 'Dark mode'}
      >
        {isDark ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
      </button>

      {/* Current user: avatar on all screens, name and role from md up */}
      <div className="flex items-center gap-3 border-l border-slate-200 pl-2 sm:pl-3 dark:border-slate-700">
        <div
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-sm font-semibold text-indigo-700 dark:bg-violet-500/20 dark:text-violet-200"
          title={user?.name}
          aria-hidden="true"
        >
          {initial}
        </div>
        <div className="hidden md:block">
          <p className="max-w-40 truncate text-sm font-medium leading-tight text-slate-900 dark:text-white">
            {user?.name}
          </p>
          <span
            className={`mt-0.5 inline-block rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${
              ROLE_BADGE[role] ?? ROLE_BADGE.user
            }`}
          >
            {role}
          </span>
        </div>
      </div>

      {/* Log out: icon on phones, icon + text from sm up */}
      <button
        type="button"
        onClick={logout}
        className="inline-flex items-center gap-2 rounded-xl p-2 text-sm font-medium text-slate-500 hover:bg-red-50 hover:text-red-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 sm:px-3 dark:text-slate-400 dark:hover:bg-red-500/10 dark:hover:text-red-400"
        aria-label="Log out"
        title="Log out"
      >
        <LogOut className="h-5 w-5" />
        <span className="hidden sm:inline">Log out</span>
      </button>
    </header>
  );
}

export default memo(Navbar);
