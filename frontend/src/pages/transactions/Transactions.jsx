import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Eye,
  FilterX,
  Inbox,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import api, { getErrorMessage } from '../../api/axios';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';

/* ------------------------------------------------------------------
 * Constants and helpers
 * ------------------------------------------------------------------ */

const PAGE_SIZE_OPTIONS = [20, 50, 100];
const SEARCH_DELAY_MS = 400;

// Virtual scrolling settings
const ROW_HEIGHT = 64;
const LIST_MAX_HEIGHT = 560;
const OVERSCAN = 5;

const AMOUNT_PATTERN = /^\d{1,10}(\.\d{1,2})?$/;
const EMPTY_FILTERS = {
  type: '',
  categoryId: '',
  startDate: '',
  endDate: '',
  userId: '',
};

const dateFormatter = new Intl.DateTimeFormat(undefined, {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
});

function formatDate(value) {
  if (!value) return '—';

  const [year, month, day] = value.split('-').map(Number);

  return dateFormatter.format(new Date(year, month - 1, day));
}

function formatDateTime(value) {
  return value ? new Date(value).toLocaleString() : '—';
}

function todayString() {
  const now = new Date();

  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

// Shared styles
const cardClass =
  'rounded-2xl border border-slate-200/80 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900';

const inputClass =
  'block w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder-slate-400 shadow-sm hover:border-slate-300 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:hover:border-slate-600 dark:focus:border-violet-400 dark:focus:ring-violet-400/30';

const labelClass =
  'mb-1.5 block text-xs font-medium text-slate-500 dark:text-slate-400';

const primaryButton =
  'inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-violet-600 dark:hover:bg-violet-500 dark:focus-visible:ring-offset-slate-900';

const secondaryButton =
  'inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 shadow-sm hover:border-slate-300 hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700';

const iconButton =
  'rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:text-slate-500 dark:hover:bg-slate-800 dark:hover:text-white';

const TYPE_BADGE = {
  income:
    'bg-blue-50 text-blue-700 ring-blue-200 dark:bg-blue-500/15 dark:text-blue-300 dark:ring-blue-500/30',
  expense:
    'bg-orange-50 text-orange-700 ring-orange-200 dark:bg-orange-500/15 dark:text-orange-300 dark:ring-orange-500/30',
};

/* ------------------------------------------------------------------
 * Modal
 * ------------------------------------------------------------------ */

function Modal({ title, onClose, children }) {
  const dialogRef = useRef(null);

  // Focus the first control when the modal opens.
  // Restore focus when the modal closes.
  useEffect(() => {
    const previousFocus = document.activeElement;
    const dialog = dialogRef.current;

    const getFocusableElements = () =>
      dialog?.querySelectorAll(
        'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [href], [tabindex]:not([tabindex="-1"])'
      ) ?? [];

    getFocusableElements()[0]?.focus();

    const handleKey = (event) => {
      if (event.key === 'Escape') {
        onClose();
        return;
      }

      if (event.key !== 'Tab') return;

      const focusable = getFocusableElements();

      if (!focusable.length) {
        event.preventDefault();
        dialog?.focus();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];

      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener('keydown', handleKey);

    return () => {
      window.removeEventListener('keydown', handleKey);
      previousFocus?.focus?.();
    };
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 p-4 backdrop-blur-sm sm:items-center"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-title"
        tabIndex={-1}
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mb-5 flex items-center justify-between border-b border-slate-100 pb-4 dark:border-slate-800">
          <h2
            id="modal-title"
            className="text-lg font-semibold text-slate-900 dark:text-white"
          >
            {title}
          </h2>

          <button
            type="button"
            onClick={onClose}
            className={iconButton}
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {children}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------
 * Create / edit form
 * ------------------------------------------------------------------ */

function validateForm(form) {
  const errors = {};

  if (!form.type) {
    errors.type = 'Choose income or expense';
  }

  if (!form.categoryId) {
    errors.categoryId = 'Choose a category';
  }

  const amount = String(form.amount).trim();

  if (!amount) {
    errors.amount = 'Amount is required';
  } else if (!AMOUNT_PATTERN.test(amount) || Number(amount) <= 0) {
    errors.amount = 'Enter a positive amount with at most 2 decimals';
  }

  if (!form.date) {
    errors.date = 'Date is required';
  }

  if (form.description.length > 255) {
    errors.description = 'At most 255 characters';
  }

  return errors;
}

function TransactionForm({
  transaction,
  categories,
  users,
  isAdmin,
  onClose,
  onSaved,
}) {
  const isEdit = Boolean(transaction);

  const [form, setForm] = useState({
    type: transaction?.type ?? 'expense',
    categoryId: transaction?.category_id ?? '',
    amount: transaction?.amount ?? '',
    date: transaction?.transaction_date ?? todayString(),
    description: transaction?.description ?? '',
    userId: '',
  });

  const [errors, setErrors] = useState({});
  const [apiError, setApiError] = useState('');
  const [saving, setSaving] = useState(false);

  // Show only categories matching the selected transaction type.
  const categoryOptions = useMemo(
    () => categories.filter((category) => category.type === form.type),
    [categories, form.type]
  );

  const handleChange = useCallback((event) => {
    const { name, value } = event.target;

    setForm((prev) => {
      const next = { ...prev, [name]: value };

      if (name === 'type') {
        next.categoryId = '';
      }

      return next;
    });

    setErrors((prev) => ({
      ...prev,
      [name]: undefined,
    }));
  }, []);

  const handleSubmit = useCallback(
    async (event) => {
      event.preventDefault();

      const validationErrors = validateForm(form);

      setErrors(validationErrors);

      if (Object.keys(validationErrors).length > 0) {
        return;
      }

      const body = {
        category_id: form.categoryId,
        type: form.type,
        amount: String(form.amount).trim(),
        description: form.description.trim() || null,
        transaction_date: form.date,
      };

      // Admins can create transactions for another user.
      if (!isEdit && isAdmin && form.userId) {
        body.user_id = form.userId;
      }

      setSaving(true);
      setApiError('');

      try {
        if (isEdit) {
          await api.put(`/transactions/${transaction.id}`, body);
        } else {
          await api.post('/transactions', body);
        }

        onSaved(
          isEdit ? 'Transaction updated' : 'Transaction added'
        );
      } catch (error) {
        setApiError(
          getErrorMessage(error, 'Could not save the transaction.')
        );
        setSaving(false);
      }
    },
    [form, isEdit, isAdmin, transaction, onSaved]
  );

  const fieldError = (name) =>
    errors[name] ? (
      <p
        id={`${name}-error`}
        className="mt-1 text-xs text-red-600 dark:text-red-400"
      >
        {errors[name]}
      </p>
    ) : null;

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      {apiError && (
        <p
          className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300"
          role="alert"
        >
          {apiError}
        </p>
      )}

      <fieldset>
        <legend className={labelClass}>Type</legend>

        <div className="grid grid-cols-2 gap-2">
          {['expense', 'income'].map((type) => (
            <label
              key={type}
              className={`flex cursor-pointer items-center justify-center rounded-xl border px-3 py-2.5 text-sm font-semibold capitalize has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-indigo-500 ${
                form.type === type
                  ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:border-violet-400 dark:bg-violet-500/15 dark:text-violet-200'
                  : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <input
                type="radio"
                name="type"
                value={type}
                checked={form.type === type}
                onChange={handleChange}
                className="sr-only"
              />

              {type}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="categoryId" className={labelClass}>
            Category
          </label>

          <select
            id="categoryId"
            name="categoryId"
            value={form.categoryId}
            onChange={handleChange}
            aria-invalid={Boolean(errors.categoryId)}
            aria-describedby={
              errors.categoryId ? 'categoryId-error' : undefined
            }
            className={inputClass}
          >
            <option value="">Select…</option>

            {categoryOptions.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </select>

          {fieldError('categoryId')}
        </div>

        <div>
          <label htmlFor="amount" className={labelClass}>
            Amount
          </label>

          <input
            id="amount"
            name="amount"
            type="number"
            inputMode="decimal"
            min="0.01"
            step="0.01"
            value={form.amount}
            onChange={handleChange}
            aria-invalid={Boolean(errors.amount)}
            aria-describedby={
              errors.amount ? 'amount-error' : undefined
            }
            className={inputClass}
            placeholder="0.00"
          />

          {fieldError('amount')}
        </div>

        <div>
          <label htmlFor="date" className={labelClass}>
            Date
          </label>

          <input
            id="date"
            name="date"
            type="date"
            value={form.date}
            onChange={handleChange}
            aria-invalid={Boolean(errors.date)}
            aria-describedby={
              errors.date ? 'date-error' : undefined
            }
            className={inputClass}
          />

          {fieldError('date')}
        </div>

        {isAdmin && !isEdit && (
          <div>
            <label htmlFor="userId" className={labelClass}>
              Owner
            </label>

            <select
              id="userId"
              name="userId"
              value={form.userId}
              onChange={handleChange}
              className={inputClass}
            >
              <option value="">Myself</option>

              {users.map((user) => (
                <option key={user.id} value={user.id}>
                  {user.name} ({user.email})
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      <div>
        <label htmlFor="description" className={labelClass}>
          Description (optional)
        </label>

        <input
          id="description"
          name="description"
          type="text"
          maxLength={255}
          value={form.description}
          onChange={handleChange}
          aria-invalid={Boolean(errors.description)}
          aria-describedby={
            errors.description ? 'description-error' : undefined
          }
          className={inputClass}
          placeholder="e.g. Groceries at the market"
        />

        {fieldError('description')}
      </div>

      <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end dark:border-slate-800">
        <button
          type="button"
          onClick={onClose}
          className={secondaryButton}
        >
          Cancel
        </button>

        <button
          type="submit"
          disabled={saving}
          className={primaryButton}
        >
          {saving && (
            <Loader2
              className="h-4 w-4 animate-spin"
              aria-hidden="true"
            />
          )}

          {isEdit ? 'Save changes' : 'Add transaction'}
        </button>
      </div>
    </form>
  );
}

/* ------------------------------------------------------------------
 * Transaction details
 * ------------------------------------------------------------------ */

function TransactionDetails({
  transaction,
  isAdmin,
  formatCurrency,
}) {
  const rows = [
    ['Description', transaction.description || '—'],
    ['Category', transaction.category_name],
    ['Type', transaction.type],
    ['Amount', formatCurrency(transaction.amount)],
    ['Date', formatDate(transaction.transaction_date)],
    ...(isAdmin ? [['Owner', transaction.user_name]] : []),
    ['Created', formatDateTime(transaction.created_at)],
    ['Last updated', formatDateTime(transaction.updated_at)],
  ];

  return (
    <dl className="divide-y divide-slate-100 text-sm dark:divide-slate-800">
      {rows.map(([label, value]) => (
        <div
          key={label}
          className="flex justify-between gap-4 py-2.5"
        >
          <dt className="text-slate-500 dark:text-slate-400">
            {label}
          </dt>

          <dd className="text-right font-medium first-letter:uppercase text-slate-900 dark:text-white">
            {value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/* ------------------------------------------------------------------
 * Delete confirmation
 * ------------------------------------------------------------------ */

function DeleteConfirm({
  transaction,
  formatCurrency,
  onClose,
  onDeleted,
}) {
  const [deleting, setDeleting] = useState(false);
  const [apiError, setApiError] = useState('');

  const handleDelete = useCallback(async () => {
    setDeleting(true);
    setApiError('');

    try {
      await api.delete(`/transactions/${transaction.id}`);
      onDeleted('Transaction deleted');
    } catch (error) {
      setApiError(
        getErrorMessage(error, 'Could not delete the transaction.')
      );
      setDeleting(false);
    }
  }, [transaction, onDeleted]);

  return (
    <div className="space-y-4">
      {apiError && (
        <p
          className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300"
          role="alert"
        >
          {apiError}
        </p>
      )}

      <p className="text-sm text-slate-600 dark:text-slate-300">
        Delete{' '}
        <span className="font-semibold">
          {transaction.description || transaction.category_name}
        </span>{' '}
        ({formatCurrency(transaction.amount)} on{' '}
        {formatDate(transaction.transaction_date)})? This cannot be undone.
      </p>

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button
          type="button"
          onClick={onClose}
          className={secondaryButton}
        >
          Cancel
        </button>

        <button
          type="button"
          onClick={handleDelete}
          disabled={deleting}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-red-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-offset-2 disabled:opacity-60 dark:focus-visible:ring-offset-slate-900"
        >
          {deleting && (
            <Loader2
              className="h-4 w-4 animate-spin"
              aria-hidden="true"
            />
          )}

          Delete
        </button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------
 * Transaction row
 * ------------------------------------------------------------------ */

const TransactionRow = memo(function TransactionRow({
  transaction,
  style,
  gridClass,
  showOwner,
  canModify,
  formatCurrency,
  onView,
  onEdit,
  onDelete,
}) {
  const isIncome = transaction.type === 'income';

  return (
    <div
      role="row"
      style={style}
      className={`flex items-center gap-3 border-b border-slate-100 px-4 text-sm transition-colors hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/40 md:grid md:gap-4 ${gridClass}`}
    >
      <div
        role="cell"
        className="hidden text-slate-500 dark:text-slate-400 md:block"
      >
        {formatDate(transaction.transaction_date)}
      </div>

      <div role="cell" className="min-w-0 flex-1">
        <p className="truncate font-medium text-slate-900 dark:text-white">
          {transaction.description || '—'}
        </p>

        <p className="truncate text-xs text-slate-500 dark:text-slate-400 md:hidden">
          {transaction.category_name} ·{' '}
          {formatDate(transaction.transaction_date)}
        </p>
      </div>

      <div
        role="cell"
        className="hidden truncate text-slate-600 dark:text-slate-300 md:block"
      >
        {transaction.category_name}
      </div>

      <div role="cell" className="hidden md:block">
        <span
          className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium capitalize ring-1 ring-inset ${TYPE_BADGE[transaction.type]}`}
        >
          {transaction.type}
        </span>
      </div>

      {showOwner && (
        <div
          role="cell"
          className="hidden truncate text-slate-600 dark:text-slate-300 md:block"
        >
          {transaction.user_name}
        </div>
      )}

      <div
        role="cell"
        className={`text-right font-semibold tabular-nums ${
          isIncome
            ? 'text-blue-700 dark:text-blue-300'
            : 'text-orange-700 dark:text-orange-300'
        }`}
      >
        {isIncome ? '+' : '−'}
        {formatCurrency(transaction.amount)}
      </div>

      <div role="cell" className="flex shrink-0 justify-end gap-1">
        <button
          type="button"
          onClick={() => onView(transaction)}
          className={iconButton}
          aria-label="View details"
        >
          <Eye className="h-4 w-4" />
        </button>

        {canModify && (
          <>
            <button
              type="button"
              onClick={() => onEdit(transaction)}
              className={iconButton}
              aria-label="Edit transaction"
            >
              <Pencil className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => onDelete(transaction)}
              className={`${iconButton} hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-500/10 dark:hover:text-red-400`}
              aria-label="Delete transaction"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </>
        )}
      </div>
    </div>
  );
});

/* ------------------------------------------------------------------
 * Virtual scrolling
 * ------------------------------------------------------------------ */

function VirtualList({ items, renderRow }) {
  const containerRef = useRef(null);
  const [scrollTop, setScrollTop] = useState(0);

  // Scroll to the top when the page or filters change.
  useEffect(() => {
    if (containerRef.current) {
      containerRef.current.scrollTop = 0;
    }

    setScrollTop(0);
  }, [items]);

  const totalHeight = items.length * ROW_HEIGHT;
  const viewportHeight = Math.min(LIST_MAX_HEIGHT, totalHeight);

  const startIndex = Math.max(
    0,
    Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN
  );

  const endIndex = Math.min(
    items.length,
    Math.ceil((scrollTop + viewportHeight) / ROW_HEIGHT) + OVERSCAN
  );

  return (
    <div
      ref={containerRef}
      role="rowgroup"
      onScroll={(event) =>
        setScrollTop(event.currentTarget.scrollTop)
      }
      className="overflow-y-auto"
      style={{ height: viewportHeight }}
    >
      <div
        style={{
          height: totalHeight,
          position: 'relative',
        }}
      >
        {items.slice(startIndex, endIndex).map((item, offset) =>
          renderRow(item, {
            position: 'absolute',
            top: (startIndex + offset) * ROW_HEIGHT,
            left: 0,
            right: 0,
            height: ROW_HEIGHT,
          })
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------
 * Transactions page
 * ------------------------------------------------------------------ */

export default function Transactions() {
  const { isAdmin, canModify } = useAuth();
  const { formatCurrency } = useTheme();

  // Data from API
  const [transactions, setTransactions] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [categories, setCategories] = useState([]);
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  // Search, filters and pagination
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(PAGE_SIZE_OPTIONS[0]);

  // Modals and messages
  const [modal, setModal] = useState(null);
  const [notice, setNotice] = useState('');

  // Load categories
  useEffect(() => {
    const controller = new AbortController();

    api
      .get('/categories', { signal: controller.signal })
      .then((response) => {
        setCategories(response.data.data.categories);
      })
      .catch(() => {});

    return () => controller.abort();
  }, []);

  // Admin only: load all users using server-side pagination.
  useEffect(() => {
    if (!isAdmin) return undefined;

    const controller = new AbortController();

    async function loadUsers() {
      try {
        const firstResponse = await api.get('/users', {
          params: { page: 1, limit: 100 },
          signal: controller.signal,
        });

        const firstData = firstResponse.data.data;
        const allUsers = [...firstData.users];
        const totalPages = firstData.pagination?.totalPages ?? 1;

        if (totalPages > 1) {
          const remainingPages = await Promise.all(
            Array.from({ length: totalPages - 1 }, (_, index) =>
              api.get('/users', {
                params: { page: index + 2, limit: 100 },
                signal: controller.signal,
              })
            )
          );

          remainingPages.forEach((response) => {
            allUsers.push(...response.data.data.users);
          });
        }

        if (!controller.signal.aborted) {
          setUsers(allUsers);
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          setUsers([]);
        }
      }
    }

    loadUsers();

    return () => controller.abort();
  }, [isAdmin]);

  // Debounced search
  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, SEARCH_DELAY_MS);

    return () => clearTimeout(timer);
  }, [searchInput]);

  // API query parameters
  const queryParams = useMemo(() => {
    const params = { page, limit };

    if (search) params.search = search;
    if (filters.type) params.type = filters.type;
    if (filters.categoryId) {
      params.category_id = filters.categoryId;
    }
    if (filters.startDate) {
      params.start_date = filters.startDate;
    }
    if (filters.endDate) {
      params.end_date = filters.endDate;
    }
    if (isAdmin && filters.userId) {
      params.user_id = filters.userId;
    }

    return params;
  }, [page, limit, search, filters, isAdmin]);

  // Fetch transactions
  useEffect(() => {
    const controller = new AbortController();

    setLoading(true);
    setError('');

    api
      .get('/transactions', {
        params: queryParams,
        signal: controller.signal,
      })
      .then((response) => {
        setTransactions(response.data.data.transactions);
        setPagination(response.data.data.pagination);
        setLoading(false);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;

        setError(
          getErrorMessage(err, 'Could not load transactions.')
        );

        setLoading(false);
      });

    return () => controller.abort();
  }, [queryParams, reloadKey]);

  // Hide success message after 3 seconds
  useEffect(() => {
    if (!notice) return undefined;

    const timer = setTimeout(() => setNotice(''), 3000);

    return () => clearTimeout(timer);
  }, [notice]);

  // Filter categories based on selected type
  const filterCategoryOptions = useMemo(
    () =>
      filters.type
        ? categories.filter((category) => category.type === filters.type)
        : categories,
    [categories, filters.type]
  );

  // Calculate totals for the current page
  const pageTotals = useMemo(
    () =>
      transactions.reduce(
        (totals, transaction) => {
          if (transaction.type === 'income') {
            totals.income += Number(transaction.amount);
          } else {
            totals.expense += Number(transaction.amount);
          }

          return totals;
        },
        { income: 0, expense: 0 }
      ),
    [transactions]
  );

  const hasActiveFilters = Boolean(
    search || Object.values(filters).some(Boolean)
  );

  // Responsive table columns
  const gridClass = isAdmin
    ? 'md:grid-cols-[110px_minmax(0,2fr)_minmax(0,1.2fr)_90px_minmax(0,1fr)_130px_112px]'
    : 'md:grid-cols-[110px_minmax(0,2fr)_minmax(0,1.2fr)_90px_130px_112px]';

  // Event handlers
  const handleFilterChange = useCallback((event) => {
    const { name, value } = event.target;

    setFilters((prev) => {
      const next = { ...prev, [name]: value };

      if (name === 'type') {
        next.categoryId = '';
      }

      return next;
    });

    setPage(1);
  }, []);

  const clearFilters = useCallback(() => {
    setFilters(EMPTY_FILTERS);
    setSearchInput('');
    setSearch('');
    setPage(1);
  }, []);

  const handleRetry = useCallback(
    () => setReloadKey((key) => key + 1),
    []
  );

  const closeModal = useCallback(() => setModal(null), []);

  const openCreate = useCallback(
    () => setModal({ mode: 'create' }),
    []
  );

  const openView = useCallback(
    (transaction) => setModal({ mode: 'view', transaction }),
    []
  );

  const openEdit = useCallback(
    (transaction) => setModal({ mode: 'edit', transaction }),
    []
  );

  const openDelete = useCallback(
    (transaction) => setModal({ mode: 'delete', transaction }),
    []
  );

  // Refresh after creating or editing
  const handleSaved = useCallback((message) => {
    setModal(null);
    setNotice(message);
    setReloadKey((key) => key + 1);
  }, []);

  // Refresh after deleting
  const handleDeleted = useCallback(
    (message) => {
      setModal(null);
      setNotice(message);

      if (transactions.length === 1 && page > 1) {
        setPage((currentPage) => currentPage - 1);
      } else {
        setReloadKey((key) => key + 1);
      }
    },
    [transactions.length, page]
  );

  // Render transaction rows
  const renderRow = useCallback(
    (transaction, style) => (
      <TransactionRow
        key={transaction.id}
        transaction={transaction}
        style={style}
        gridClass={gridClass}
        showOwner={isAdmin}
        canModify={canModify}
        formatCurrency={formatCurrency}
        onView={openView}
        onEdit={openEdit}
        onDelete={openDelete}
      />
    ),
    [
      gridClass,
      isAdmin,
      canModify,
      formatCurrency,
      openView,
      openEdit,
      openDelete,
    ]
  );

  const totalPages = pagination?.totalPages ?? 0;

  return (
    <div className="space-y-6">
      {/* Heading */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-base font-semibold text-slate-900 dark:text-white">
            {isAdmin ? 'Transactions of all users' : 'Your transactions'}
          </p>

          <p className="text-sm text-slate-500 dark:text-slate-400">
            {[
              pagination && `${pagination.total} in total`,
              !canModify && 'View only',
            ]
              .filter(Boolean)
              .join(' · ') || '\u00a0'}
          </p>
        </div>

        {canModify && (
          <button
            type="button"
            onClick={openCreate}
            className={primaryButton}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add transaction
          </button>
        )}
      </div>

      {/* Success message */}
      {notice && (
        <p
          className="flex items-center gap-2 rounded-xl border border-green-200 bg-green-50 px-4 py-2.5 text-sm font-medium text-green-700 dark:border-green-500/30 dark:bg-green-500/10 dark:text-green-300"
          role="status"
        >
          <CheckCircle2
            className="h-4 w-4 shrink-0"
            aria-hidden="true"
          />
          {notice}
        </p>
      )}

      {/* Search and filters */}
      <section
        className={`${cardClass} p-4 sm:p-5`}
        aria-label="Search and filters"
      >
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <div className="sm:col-span-2">
            <label htmlFor="search" className={labelClass}>
              Search description
            </label>

            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />

              <input
                id="search"
                type="search"
                value={searchInput}
                onChange={(event) =>
                  setSearchInput(event.target.value)
                }
                maxLength={100}
                placeholder="e.g. groceries"
                className={`${inputClass} pl-9`}
              />
            </div>
          </div>

          <div>
            <label htmlFor="filter-type" className={labelClass}>
              Type
            </label>

            <select
              id="filter-type"
              name="type"
              value={filters.type}
              onChange={handleFilterChange}
              className={inputClass}
            >
              <option value="">All types</option>
              <option value="income">Income</option>
              <option value="expense">Expense</option>
            </select>
          </div>

          <div>
            <label htmlFor="filter-category" className={labelClass}>
              Category
            </label>

            <select
              id="filter-category"
              name="categoryId"
              value={filters.categoryId}
              onChange={handleFilterChange}
              className={inputClass}
            >
              <option value="">All categories</option>

              {filterCategoryOptions.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                  {filters.type ? '' : ` (${category.type})`}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="filter-start" className={labelClass}>
              From
            </label>

            <input
              id="filter-start"
              name="startDate"
              type="date"
              value={filters.startDate}
              max={filters.endDate || undefined}
              onChange={handleFilterChange}
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="filter-end" className={labelClass}>
              To
            </label>

            <input
              id="filter-end"
              name="endDate"
              type="date"
              value={filters.endDate}
              min={filters.startDate || undefined}
              onChange={handleFilterChange}
              className={inputClass}
            />
          </div>

          {/* Admin-only user filter */}
          {isAdmin && (
            <div className="sm:col-span-2">
              <label htmlFor="filter-user" className={labelClass}>
                User
              </label>

              <select
                id="filter-user"
                name="userId"
                value={filters.userId}
                onChange={handleFilterChange}
                className={inputClass}
              >
                <option value="">All users</option>

                {users.map((user) => (
                  <option key={user.id} value={user.id}>
                    {user.name} ({user.email})
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* Page totals and filter actions */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-slate-500 dark:text-slate-400">
              On this page:
            </span>

            <span className="rounded-full bg-blue-50 px-2.5 py-1 font-medium tabular-nums text-blue-700 dark:bg-blue-500/15 dark:text-blue-300">
              Income {formatCurrency(pageTotals.income)}
            </span>

            <span className="rounded-full bg-orange-50 px-2.5 py-1 font-medium tabular-nums text-orange-700 dark:bg-orange-500/15 dark:text-orange-300">
              Expenses {formatCurrency(pageTotals.expense)}
            </span>
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={clearFilters}
              disabled={!hasActiveFilters}
              className={secondaryButton}
            >
              <FilterX className="h-4 w-4" aria-hidden="true" />
              Clear filters
            </button>

            <button
              type="button"
              onClick={handleRetry}
              disabled={loading}
              className={secondaryButton}
              aria-label="Refresh list"
            >
              <RefreshCw
                className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
            </button>
          </div>
        </div>
      </section>

      {/* Error message */}
      {error && (
        <div
          className="flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300"
          role="alert"
        >
          <AlertCircle
            className="mt-0.5 h-5 w-5 shrink-0"
            aria-hidden="true"
          />

          <p className="flex-1">{error}</p>

          <button
            type="button"
            onClick={handleRetry}
            className="font-semibold underline underline-offset-2"
          >
            Try again
          </button>
        </div>
      )}

      {/* Transaction list */}
      <section className={`${cardClass} overflow-hidden`}>
        <div
          role="table"
          aria-label="Transactions"
          aria-rowcount={transactions.length}
          className="relative"
        >
          {/* Table headers */}
          <div
            role="row"
            className={`hidden border-b border-slate-200 bg-slate-50/80 px-4 py-3 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-400 md:grid md:gap-4 ${gridClass}`}
          >
            <div role="columnheader">Date</div>
            <div role="columnheader">Description</div>
            <div role="columnheader">Category</div>
            <div role="columnheader">Type</div>

            {isAdmin && <div role="columnheader">User</div>}

            <div role="columnheader" className="text-right">
              Amount
            </div>

            <div role="columnheader" className="text-right">
              Actions
            </div>
          </div>

          {/* Loading state */}
          {loading && transactions.length === 0 ? (
            <div
              className="flex h-48 items-center justify-center"
              role="status"
            >
              <Loader2
                className="h-7 w-7 animate-spin text-indigo-600 dark:text-violet-400"
                aria-hidden="true"
              />
              <span className="sr-only">
                Loading transactions…
              </span>
            </div>
          ) : transactions.length === 0 ? (
            !error && (
              <div className="flex flex-col items-center justify-center gap-2 p-12 text-center">
                <span className="mb-1 rounded-2xl bg-indigo-50 p-3 text-indigo-600 dark:bg-violet-500/15 dark:text-violet-300">
                  <Inbox className="h-7 w-7" aria-hidden="true" />
                </span>

                <p className="font-medium text-slate-900 dark:text-white">
                  {hasActiveFilters
                    ? 'No transactions match your filters'
                    : 'No transactions yet'}
                </p>

                <p className="text-sm text-slate-500 dark:text-slate-400">
                  {hasActiveFilters
                    ? 'Try different filters or clear them.'
                    : canModify
                      ? 'Add your first income or expense to get started.'
                      : 'Transactions will appear here once they are added.'}
                </p>
              </div>
            )
          ) : (
            <div className={loading ? 'opacity-60' : ''}>
              <VirtualList
                items={transactions}
                renderRow={renderRow}
              />
            </div>
          )}
        </div>

        {/* Pagination */}
        {pagination && pagination.total > 0 && (
          <div className="flex flex-col gap-3 border-t border-slate-200 bg-slate-50/50 px-4 py-3 text-sm dark:border-slate-800 dark:bg-slate-900 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-slate-600 dark:text-slate-400">
              Page{' '}
              <span className="font-medium text-slate-900 dark:text-white">
                {pagination.page}
              </span>{' '}
              of{' '}
              <span className="font-medium text-slate-900 dark:text-white">
                {totalPages}
              </span>{' '}
              · {pagination.total} transactions
            </p>

            <div className="flex items-center gap-2">
              <label
                htmlFor="page-size"
                className="text-slate-600 dark:text-slate-400"
              >
                Per page
              </label>

              <select
                id="page-size"
                value={limit}
                onChange={(event) => {
                  setLimit(Number(event.target.value));
                  setPage(1);
                }}
                className="rounded-xl border border-slate-200 bg-white px-2 py-1.5 text-sm shadow-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/30 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                {PAGE_SIZE_OPTIONS.map((size) => (
                  <option key={size} value={size}>
                    {size}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => setPage((currentPage) => currentPage - 1)}
                disabled={!pagination.hasPrevPage || loading}
                className={secondaryButton}
                aria-label="Previous page"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={() => setPage((currentPage) => currentPage + 1)}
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

      {/* Create / edit modal */}
      {(modal?.mode === 'create' || modal?.mode === 'edit') &&
        canModify && (
          <Modal
            title={
              modal.mode === 'edit'
                ? 'Edit transaction'
                : 'Add transaction'
            }
            onClose={closeModal}
          >
            <TransactionForm
              transaction={modal.transaction}
              categories={categories}
              users={users}
              isAdmin={isAdmin}
              onClose={closeModal}
              onSaved={handleSaved}
            />
          </Modal>
        )}

      {/* Details modal */}
      {modal?.mode === 'view' && (
        <Modal
          title="Transaction details"
          onClose={closeModal}
        >
          <TransactionDetails
            transaction={modal.transaction}
            isAdmin={isAdmin}
            formatCurrency={formatCurrency}
          />
        </Modal>
      )}

      {/* Delete modal */}
      {modal?.mode === 'delete' && canModify && (
        <Modal
          title="Delete transaction"
          onClose={closeModal}
        >
          <DeleteConfirm
            transaction={modal.transaction}
            formatCurrency={formatCurrency}
            onClose={closeModal}
            onDeleted={handleDeleted}
          />
        </Modal>
      )}
    </div>
  );
}