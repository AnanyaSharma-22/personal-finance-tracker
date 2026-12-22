import { Suspense, useCallback, useEffect, useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Loader2, ShieldAlert, X } from 'lucide-react';
import Sidebar from '../components/Sidebar';
import Navbar from '../components/Navbar';

const PAGE_TITLES = {
  '/': 'Dashboard',
  '/transactions': 'Transactions',
  '/categories': 'Categories',
  '/users': 'User Management',
};

function getPageTitle(pathname) {
  if (PAGE_TITLES[pathname]) return PAGE_TITLES[pathname];
  // e.g. /transactions/123 → "Transactions"
  const section = Object.keys(PAGE_TITLES).find((path) => path !== '/' && pathname.startsWith(`${path}/`));
  return section ? PAGE_TITLES[section] : 'Finance Tracker';
}

// Shown inside the content area while a lazy page loads (sidebar and navbar stay visible).
function ContentLoader() {
  return (
    <div className="flex h-64 items-center justify-center" role="status">
      <Loader2 className="h-7 w-7 animate-spin text-indigo-600" aria-hidden="true" />
      <span className="sr-only">Loading…</span>
    </div>
  );
}

export default function MainLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  const title = getPageTitle(location.pathname);
  const accessDenied = location.state?.accessDenied === true; // set by ProtectedRoute

  // Close the mobile sidebar whenever the page changes.
  useEffect(() => {
    setSidebarOpen(false);
  }, [location.pathname]);

  // Close the mobile sidebar with the Escape key.
  useEffect(() => {
    if (!sidebarOpen) return undefined;
    const handleKey = (event) => {
      if (event.key === 'Escape') setSidebarOpen(false);
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [sidebarOpen]);

  // Browser tab title
  useEffect(() => {
    document.title = `${title} · Finance Tracker`;
  }, [title]);

  // useCallback: stable functions, so the memoized Sidebar/Navbar don't re-render needlessly.
  const openSidebar = useCallback(() => setSidebarOpen(true), []);
  const closeSidebar = useCallback(() => setSidebarOpen(false), []);

  const dismissAccessDenied = () => navigate(location.pathname, { replace: true, state: null });

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950">
      <Sidebar open={sidebarOpen} onClose={closeSidebar} />

      <div className="flex min-h-screen flex-col lg:pl-64">
        <Navbar title={title} onMenuClick={openSidebar} />

        <main className="flex-1 p-4 sm:p-6 lg:p-8">
          {accessDenied && (
            <div
              className="mb-6 flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300"
              role="alert"
            >
              <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
              <p className="flex-1">You don&apos;t have permission to open that page.</p>
              <button type="button" onClick={dismissAccessDenied} aria-label="Dismiss" className="rounded p-0.5 hover:bg-amber-100 dark:hover:bg-amber-500/20">
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          <Suspense fallback={<ContentLoader />}>
            <Outlet />
          </Suspense>
        </main>
      </div>
    </div>
  );
}
