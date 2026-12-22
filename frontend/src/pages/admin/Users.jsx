import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { AlertCircle, ChevronLeft, ChevronRight, Eye, Inbox, Loader2, RefreshCw, Search, ShieldCheck, X } from 'lucide-react';
import api, { getErrorMessage } from '../../api/axios';
import { useAuth } from '../../context/AuthContext';

/* ------------------------------------------------------------------
 * Constants and shared styles
 * ------------------------------------------------------------------ */

const ROLES = ['admin', 'user', 'read-only'];
const PAGE_SIZE_OPTIONS = [10, 20, 50];
const SEARCH_DELAY_MS = 400;

const ROLE_BADGE = {
  admin: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300',
  user: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  'read-only': 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300',
};

const ROLE_DESCRIPTION = {
  admin: 'Full access, including all users and their data',
  user: 'Can manage only their own transactions',
  'read-only': 'Can only view their own transactions and analytics',
};

const dateFormatter = new Intl.DateTimeFormat(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
const formatDate = (value) => (value ? dateFormatter.format(new Date(value)) : '—');
const formatDateTime = (value) => (value ? new Date(value).toLocaleString() : '—');

const inputClass =
  'block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white';
const primaryButton =
  'inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 dark:focus-visible:ring-offset-slate-900';
const secondaryButton =
  'inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700';
const iconButton =
  'rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white';

/* ------------------------------------------------------------------
 * Modal
 * ------------------------------------------------------------------ */

function Modal({ title, onClose, children }) {
  useEffect(() => {
    const handleKey = (event) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-4 sm:items-center" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-title"
        className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl dark:bg-slate-900"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 id="modal-title" className="text-lg font-semibold text-slate-900 dark:text-white">{title}</h2>
          <button type="button" onClick={onClose} className={iconButton} aria-label="Close">
            <X className="h-5 w-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------
 * Confirm role change: PUT /users/:id/role with { role }
 * ------------------------------------------------------------------ */

function RoleChangeConfirm({ user, newRole, onClose, onChanged }) {
  const [saving, setSaving] = useState(false);
  const [apiError, setApiError] = useState('');

  const handleConfirm = useCallback(async () => {
    setSaving(true);
    setApiError('');
    try {
      const response = await api.put(`/users/${user.id}/role`, { role: newRole });
      onChanged(response.data.data.user); // updated user (no password fields)
    } catch (error) {
      setApiError(getErrorMessage(error, 'Could not change the role.'));
      setSaving(false);
    }
  }, [user, newRole, onChanged]);

  return (
    <div className="space-y-4">
      {apiError && (
        <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-900/30 dark:text-red-300" role="alert">{apiError}</p>
      )}
      <p className="text-sm text-slate-600 dark:text-slate-300">
        Change <span className="font-semibold">{user.name}</span>&apos;s role from{' '}
        <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${ROLE_BADGE[user.role]}`}>{user.role}</span> to{' '}
        <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${ROLE_BADGE[newRole]}`}>{newRole}</span>?
      </p>
      <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:bg-slate-800 dark:text-slate-300">
        <span className="font-medium capitalize">{newRole}:</span> {ROLE_DESCRIPTION[newRole]}. The change applies immediately.
      </p>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onClose} className={secondaryButton}>Cancel</button>
        <button type="button" onClick={handleConfirm} disabled={saving} className={primaryButton}>
          {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
          Change role
        </button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------
 * User details: GET /users/:id
 * ------------------------------------------------------------------ */

function UserDetails({ userId }) {
  const [details, setDetails] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    api
      .get(`/users/${userId}`, { signal: controller.signal })
      .then((response) => setDetails(response.data.data.user))
      .catch((err) => {
        if (!controller.signal.aborted) setError(getErrorMessage(err, 'Could not load user details.'));
      });
    return () => controller.abort();
  }, [userId]);

  if (error) {
    return <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-900/30 dark:text-red-300" role="alert">{error}</p>;
  }
  if (!details) {
    return (
      <div className="flex h-32 items-center justify-center" role="status">
        <Loader2 className="h-6 w-6 animate-spin text-indigo-600" aria-hidden="true" />
        <span className="sr-only">Loading…</span>
      </div>
    );
  }

  const rows = [
    ['Name', details.name],
    ['Email', details.email],
    ['Role', details.role],
    ['Account created', formatDateTime(details.created_at)],
    ['Last updated', formatDateTime(details.updated_at)],
    ['User ID', details.id],
  ];
  return (
    <dl className="divide-y divide-slate-100 text-sm dark:divide-slate-800">
      {rows.map(([label, value]) => (
        <div key={label} className="flex justify-between gap-4 py-2">
          <dt className="shrink-0 text-slate-500 dark:text-slate-400">{label}</dt>
          <dd className="break-all text-right font-medium text-slate-900 dark:text-white">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/* ------------------------------------------------------------------
 * One table row (memo: re-renders only when its user changes)
 * ------------------------------------------------------------------ */

const UserRow = memo(function UserRow({ user, isSelf, onRoleSelect, onView }) {
  return (
    <tr className="border-t border-slate-100 dark:border-slate-800">
      <td className="px-4 py-3">
        <p className="font-medium text-slate-900 dark:text-white">
          {user.name}
          {isSelf && (
            <span className="ml-2 rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
              You
            </span>
          )}
        </p>
        {/* Email under the name on small screens */}
        <p className="break-all text-xs text-slate-500 dark:text-slate-400 md:hidden">{user.email}</p>
      </td>
      <td className="hidden break-all px-4 py-3 text-slate-600 dark:text-slate-300 md:table-cell">{user.email}</td>
      <td className="px-4 py-3">
        <label htmlFor={`role-${user.id}`} className="sr-only">Role for {user.name}</label>
        <select
          id={`role-${user.id}`}
          value={user.role}
          onChange={(event) => onRoleSelect(user, event.target.value)}
          disabled={isSelf}
          title={isSelf ? 'You cannot change your own role' : undefined}
          className={`rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:cursor-not-allowed disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200`}
        >
          {ROLES.map((role) => (
            <option key={role} value={role}>{role}</option>
          ))}
        </select>
      </td>
      <td className="hidden px-4 py-3 text-slate-600 dark:text-slate-300 sm:table-cell">{formatDate(user.created_at)}</td>
      <td className="px-4 py-3 text-right">
        <button type="button" onClick={() => onView(user)} className={iconButton} aria-label={`View ${user.name}`}>
          <Eye className="h-4 w-4" />
        </button>
      </td>
    </tr>
  );
});

/* ------------------------------------------------------------------
 * Users page
 * ------------------------------------------------------------------ */

export default function Users() {
  const { user: currentUser } = useAuth();

  const [users, setUsers] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState(''); // debounced value sent to the API
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(PAGE_SIZE_OPTIONS[1]);

  const [modal, setModal] = useState(null); // { mode: 'role'|'view', user, newRole? }
  const [notice, setNotice] = useState('');

  // Debounced search: wait until typing pauses, then go back to page 1.
  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [searchInput]);

  // useMemo: request parameters change only when search, page or limit change.
  const queryParams = useMemo(() => {
    const params = { page, limit };
    if (search) params.search = search;
    return params;
  }, [page, limit, search]);

  // GET /users → { data: { users: [...], pagination: { page, limit, total, totalPages, hasNextPage, hasPrevPage } } }
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    api
      .get('/users', { params: queryParams, signal: controller.signal })
      .then((response) => {
        setUsers(response.data.data.users);
        setPagination(response.data.data.pagination);
        setLoading(false);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setError(getErrorMessage(err, 'Could not load users.'));
        setLoading(false);
      });
    return () => controller.abort();
  }, [queryParams, reloadKey]);

  // Hide the success message after 3 seconds.
  useEffect(() => {
    if (!notice) return undefined;
    const timer = setTimeout(() => setNotice(''), 3000);
    return () => clearTimeout(timer);
  }, [notice]);

  /* ---- useCallback: stable handlers for the memoized rows and modals ---- */

  const handleRetry = useCallback(() => setReloadKey((key) => key + 1), []);
  const closeModal = useCallback(() => setModal(null), []);
  const openView = useCallback((user) => setModal({ mode: 'view', user }), []);

  // Choosing a new role in a row opens the confirmation (the row keeps its old value until confirmed).
  const handleRoleSelect = useCallback(
    (user, newRole) => {
      if (newRole === user.role) return;
      if (user.id === currentUser?.id) return; // never change your own role (the backend blocks it too)
      setModal({ mode: 'role', user, newRole });
    },
    [currentUser?.id]
  );

  // After a successful change, update that row in place: no full reload needed.
  const handleRoleChanged = useCallback((updatedUser) => {
    setUsers((list) => list.map((u) => (u.id === updatedUser.id ? { ...u, ...updatedUser } : u)));
    setModal(null);
    setNotice(`${updatedUser.name} is now "${updatedUser.role}"`);
  }, []);

  const totalPages = pagination?.totalPages ?? 0;

  return (
    <div className="space-y-6">
      {/* ---- Heading ---- */}
      <div className="flex flex-col gap-1">
        <h2 className="flex items-center gap-2 text-xl font-semibold text-slate-900 dark:text-white">
          <ShieldCheck className="h-6 w-6 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
          User Management
        </h2>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          View registered users and change their roles. You cannot change your own role.
        </p>
      </div>

      {notice && (
        <p className="rounded-lg bg-green-50 px-4 py-2 text-sm text-green-700 dark:bg-green-900/30 dark:text-green-300" role="status">{notice}</p>
      )}

      {/* ---- Search + refresh ---- */}
      <div className="flex gap-2">
        <div className="relative flex-1 sm:max-w-sm">
          <label htmlFor="user-search" className="sr-only">Search by name or email</label>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input
            id="user-search"
            type="search"
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            maxLength={100}
            placeholder="Search by name or email"
            className={`${inputClass} pl-9`}
          />
        </div>
        <button type="button" onClick={handleRetry} disabled={loading} className={secondaryButton} aria-label="Refresh users">
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span className="hidden sm:inline">Refresh</span>
        </button>
      </div>

      {/* ---- Error ---- */}
      {error && (
        <div className="flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300" role="alert">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <p className="flex-1">{error}</p>
          <button type="button" onClick={handleRetry} className="font-medium underline">Try again</button>
        </div>
      )}

      {/* ---- Table ---- */}
      <section className="overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800">
        {loading && users.length === 0 ? (
          <div className="flex h-48 items-center justify-center" role="status">
            <Loader2 className="h-7 w-7 animate-spin text-indigo-600" aria-hidden="true" />
            <span className="sr-only">Loading users…</span>
          </div>
        ) : users.length === 0 ? (
          !error && (
            <div className="flex flex-col items-center gap-2 p-12 text-center">
              <Inbox className="h-8 w-8 text-slate-400" aria-hidden="true" />
              <p className="font-medium text-slate-900 dark:text-white">{search ? 'No users match your search' : 'No users found'}</p>
            </div>
          )
        ) : (
          <div className={`overflow-x-auto ${loading ? 'opacity-60' : ''}`}>
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500 dark:bg-slate-800/50 dark:text-slate-400">
                <tr>
                  <th scope="col" className="px-4 py-2 font-medium">Name</th>
                  <th scope="col" className="hidden px-4 py-2 font-medium md:table-cell">Email</th>
                  <th scope="col" className="px-4 py-2 font-medium">Role</th>
                  <th scope="col" className="hidden px-4 py-2 font-medium sm:table-cell">Joined</th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">Details</th>
                </tr>
              </thead>
              <tbody>
                {users.map((user) => (
                  <UserRow
                    key={user.id}
                    user={user}
                    isSelf={user.id === currentUser?.id}
                    onRoleSelect={handleRoleSelect}
                    onView={openView}
                  />
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* ---- Pagination ---- */}
        {pagination && pagination.total > 0 && (
          <div className="flex flex-col gap-3 border-t border-slate-200 px-4 py-3 text-sm dark:border-slate-800 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-slate-600 dark:text-slate-400">
              Page <span className="font-medium text-slate-900 dark:text-white">{pagination.page}</span> of{' '}
              <span className="font-medium text-slate-900 dark:text-white">{totalPages}</span> · {pagination.total} users
            </p>
            <div className="flex items-center gap-2">
              <label htmlFor="users-page-size" className="text-slate-600 dark:text-slate-400">Per page</label>
              <select
                id="users-page-size"
                value={limit}
                onChange={(event) => {
                  setLimit(Number(event.target.value));
                  setPage(1);
                }}
                className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                {PAGE_SIZE_OPTIONS.map((size) => (
                  <option key={size} value={size}>{size}</option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setPage((p) => p - 1)}
                disabled={!pagination.hasPrevPage || loading}
                className={secondaryButton}
                aria-label="Previous page"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setPage((p) => p + 1)}
                disabled={!pagination.hasNextPage || loading}
                className={secondaryButton}
                aria-label="Next page"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
      </section>

      {/* ---- Modals ---- */}
      {modal?.mode === 'role' && (
        <Modal title="Change role" onClose={closeModal}>
          <RoleChangeConfirm user={modal.user} newRole={modal.newRole} onClose={closeModal} onChanged={handleRoleChanged} />
        </Modal>
      )}

      {modal?.mode === 'view' && (
        <Modal title="User details" onClose={closeModal}>
          <UserDetails userId={modal.user.id} />
        </Modal>
      )}
    </div>
  );
}
