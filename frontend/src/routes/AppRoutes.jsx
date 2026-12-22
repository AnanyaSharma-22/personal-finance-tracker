
import { lazy, Suspense } from 'react';
import { Link, Route, Routes } from 'react-router-dom';
import { Construction, Loader2 } from 'lucide-react';
import ProtectedRoute from './protectedRoute';
import GuestRoute from './GuestRoute';
import MainLayout from '../layouts/MainLayout';
const Users = lazy(() => import('../pages/admin/Users'));

// Route-based code splitting
const Login = lazy(() => import('../pages/auth/Login'));
const Register = lazy(() => import('../pages/auth/Register'));
const Dashboard = lazy(() => import('../pages/dashboard/Dashboard'));
const Transactions = lazy(() => import('../pages/transactions/Transactions'));
const Categories = lazy(
  () => import('../pages/categories/Categories')
);

// Loading screen
function PageLoader() {
  return (
    <div
      className="flex min-h-screen items-center justify-center bg-slate-50 dark:bg-slate-950"
      role="status"
    >
      <Loader2
        className="h-8 w-8 animate-spin text-indigo-600"
        aria-hidden="true"
      />
      <span className="sr-only">Loading...</span>
    </div>
  );
}

// Temporary placeholder for pages not yet developed
function ComingSoon({ title }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 p-12 text-center dark:border-slate-700">
      <Construction
        className="h-8 w-8 text-slate-400"
        aria-hidden="true"
      />
      <h2 className="mt-3 text-lg font-semibold text-slate-900 dark:text-white">
        {title}
      </h2>
      <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
        This page will be added in the next development batch.
      </p>
    </div>
  );
}

// 404 page
function NotFound() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-3 bg-slate-50 p-6 text-center dark:bg-slate-950">
      <h1 className="text-3xl font-bold text-slate-900 dark:text-white">
        404
      </h1>

      <p className="text-slate-600 dark:text-slate-400">
        This page does not exist.
      </p>

      <Link
        to="/"
        className="font-medium text-indigo-600 hover:underline dark:text-indigo-400"
      >
        Go to home
      </Link>
    </main>
  );
}

export default function AppRoutes() {
  return (
    <Suspense fallback={<PageLoader />}>
      <Routes>
        {/* Only logged-out users */}
        <Route element={<GuestRoute />}>
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
        </Route>

        {/* All authenticated users */}
        <Route element={<ProtectedRoute />}>
          <Route element={<MainLayout />}>
            <Route path="/" element={<Dashboard />} />

            {/* Transactions */}
            <Route path="/transactions" element={<Transactions />} />

            {/* Categories - temporary */}
            <Route path="/categories" element={<Categories />} />

            {/* Admin-only user management */}
            <Route element={<ProtectedRoute allowedRoles={['admin']} />}>
              <Route
                 path="/users"
                 element={<Users />}
                />
            </Route>
          </Route>
        </Route>

        {/* Unknown routes */}
        <Route path="*" element={<NotFound />} />
      </Routes>
    </Suspense>
  );
}
