import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowDownCircle,
  ArrowUpCircle,
  Inbox,
  Loader2,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import api, { getErrorMessage } from '../../api/axios';
import { useAuth } from '../../context/AuthContext';

/* ------------------------------------------------------------------
 * Constants and shared styles
 * ------------------------------------------------------------------ */

const MAX_NAME_LENGTH = 50; // matches VARCHAR(50) in the database

const inputClass =
  'block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white';
const labelClass = 'mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400';
const primaryButton =
  'inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 dark:focus-visible:ring-offset-slate-900';
const secondaryButton =
  'inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700';
const iconButton =
  'rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white';

const SECTIONS = [
  {
    type: 'income',
    title: 'Income categories',
    icon: ArrowUpCircle,
    iconClass: 'bg-blue-50 text-blue-600 dark:bg-blue-500/15 dark:text-blue-300',
  },
  {
    type: 'expense',
    title: 'Expense categories',
    icon: ArrowDownCircle,
    iconClass: 'bg-orange-50 text-orange-600 dark:bg-orange-500/15 dark:text-orange-300',
  },
];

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
 * Add / rename form
 * ------------------------------------------------------------------ */

function CategoryForm({ category, defaultType, onClose, onSaved }) {
  const isEdit = Boolean(category);
  const [name, setName] = useState(category?.name ?? '');
  const [type, setType] = useState(category?.type ?? defaultType ?? 'expense');
  const [nameError, setNameError] = useState('');
  const [apiError, setApiError] = useState('');
  const [saving, setSaving] = useState(false);

  const handleNameChange = useCallback((event) => {
    setName(event.target.value);
    setNameError('');
  }, []);

  const handleSubmit = useCallback(
    async (event) => {
      event.preventDefault();
      const trimmed = name.trim();
      if (!trimmed) {
        setNameError('Category name is required');
        return;
      }
      if (trimmed.length > MAX_NAME_LENGTH) {
        setNameError(`At most ${MAX_NAME_LENGTH} characters`);
        return;
      }
      if (isEdit && trimmed === category.name) {
        onClose(); // nothing changed
        return;
      }

      setSaving(true);
      setApiError('');
      try {
        if (isEdit) {
          // PUT /categories/:id → only the name can change.
          await api.put(`/categories/${category.id}`, { name: trimmed });
          onSaved(`Category renamed to "${trimmed}"`);
        } else {
          // POST /categories → { name, type }
          await api.post('/categories', { name: trimmed, type });
          onSaved(`Category "${trimmed}" added`);
        }
      } catch (error) {
        setApiError(getErrorMessage(error, 'Could not save the category.'));
        setSaving(false);
      }
    },
    [name, type, isEdit, category, onClose, onSaved]
  );

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      {apiError && (
        <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-900/30 dark:text-red-300" role="alert">{apiError}</p>
      )}

      <div>
        <label htmlFor="category-name" className={labelClass}>Name</label>
        <input
          id="category-name"
          type="text"
          value={name}
          onChange={handleNameChange}
          maxLength={MAX_NAME_LENGTH}
          autoFocus
          aria-invalid={Boolean(nameError)}
          aria-describedby={nameError ? 'category-name-error' : undefined}
          className={inputClass}
          placeholder="e.g. Subscriptions"
        />
        {nameError && <p id="category-name-error" className="mt-1 text-xs text-red-600 dark:text-red-400">{nameError}</p>}
      </div>

      {isEdit ? (
        // The backend keeps the type fixed: existing transactions are linked to it.
        <div>
          <p className={labelClass}>Type</p>
          <p className="flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-2 text-sm capitalize text-slate-700 dark:bg-slate-800 dark:text-slate-300">
            <Lock className="h-4 w-4 text-slate-400" aria-hidden="true" />
            {category.type}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            The type can&apos;t be changed because existing transactions use this category. To switch type, add a new
            category instead.
          </p>
        </div>
      ) : (
        <fieldset>
          <legend className={labelClass}>Type</legend>
          <div className="grid grid-cols-2 gap-2">
            {['expense', 'income'].map((option) => (
              <label
                key={option}
                className={`flex cursor-pointer items-center justify-center rounded-lg border px-3 py-2 text-sm font-medium capitalize ${
                  type === option
                    ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300'
                    : 'border-slate-300 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                <input
                  type="radio"
                  name="category-type"
                  value={option}
                  checked={type === option}
                  onChange={(event) => setType(event.target.value)}
                  className="sr-only"
                />
                {option}
              </label>
            ))}
          </div>
        </fieldset>
      )}

      <div className="flex justify-end gap-2 pt-2">
        <button type="button" onClick={onClose} className={secondaryButton}>Cancel</button>
        <button type="submit" disabled={saving} className={primaryButton}>
          {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
          {isEdit ? 'Save name' : 'Add category'}
        </button>
      </div>
    </form>
  );
}

/* ------------------------------------------------------------------
 * Delete confirmation
 * ------------------------------------------------------------------ */

function DeleteConfirm({ category, onClose, onDeleted }) {
  const [deleting, setDeleting] = useState(false);
  const [apiError, setApiError] = useState('');

  const handleDelete = useCallback(async () => {
    setDeleting(true);
    setApiError('');
    try {
      await api.delete(`/categories/${category.id}`);
      onDeleted(`Category "${category.name}" deleted`);
    } catch (error) {
      // e.g. 409: "This category is used by 3 transaction(s). Move those transactions..."
      setApiError(getErrorMessage(error, 'Could not delete the category.'));
      setDeleting(false);
    }
  }, [category, onDeleted]);

  return (
    <div className="space-y-4">
      {apiError && (
        <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-900/30 dark:text-red-300" role="alert">{apiError}</p>
      )}
      <p className="text-sm text-slate-600 dark:text-slate-300">
        Delete the <span className="font-semibold">{category.type}</span> category{' '}
        <span className="font-semibold">&quot;{category.name}&quot;</span>? Categories that are used by transactions
        can&apos;t be deleted.
      </p>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onClose} className={secondaryButton}>Cancel</button>
        <button
          type="button"
          onClick={handleDelete}
          disabled={deleting}
          className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500 disabled:opacity-60"
        >
          {deleting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
          Delete
        </button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------
 * One category section (Income or Expense)
 * ------------------------------------------------------------------ */

const CategorySection = memo(function CategorySection({ section, categories, isAdmin, searching, onAdd, onEdit, onDelete }) {
  const Icon = section.icon;
  return (
    <section className="rounded-xl bg-white shadow-sm ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800">
      <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
        <div className="flex items-center gap-3">
          <span className={`rounded-lg p-2 ${section.iconClass}`}>
            <Icon className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">{section.title}</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">{categories.length} shown</p>
          </div>
        </div>
        {isAdmin && (
          <button type="button" onClick={() => onAdd(section.type)} className={secondaryButton} aria-label={`Add ${section.type} category`}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">Add</span>
          </button>
        )}
      </div>

      {categories.length === 0 ? (
        <div className="flex flex-col items-center gap-2 p-8 text-center text-sm text-slate-500 dark:text-slate-400">
          <Inbox className="h-6 w-6 text-slate-400" aria-hidden="true" />
          {searching ? 'No categories match your search.' : `No ${section.type} categories yet.`}
        </div>
      ) : (
        <ul className="divide-y divide-slate-100 dark:divide-slate-800">
          {categories.map((category) => (
            <li key={category.id} className="flex items-center justify-between gap-3 px-5 py-3">
              <span className="truncate text-sm font-medium text-slate-900 dark:text-white">{category.name}</span>
              {isAdmin && (
                <div className="flex shrink-0 gap-1">
                  <button type="button" onClick={() => onEdit(category)} className={iconButton} aria-label={`Rename ${category.name}`}>
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDelete(category)}
                    className={`${iconButton} hover:text-red-600 dark:hover:text-red-400`}
                    aria-label={`Delete ${category.name}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
});

/* ------------------------------------------------------------------
 * Categories page
 * ------------------------------------------------------------------ */

export default function Categories() {
  const { isAdmin } = useAuth();

  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [search, setSearch] = useState('');
  const [modal, setModal] = useState(null); // { mode: 'create'|'edit'|'delete', category?, type? }
  const [notice, setNotice] = useState('');

  // GET /categories → { data: { categories: [{ id, name, type }] } }
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    api
      .get('/categories', { signal: controller.signal })
      .then((response) => {
        setCategories(response.data.data.categories);
        setLoading(false);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setError(getErrorMessage(err, 'Could not load categories.'));
        setLoading(false);
      });
    return () => controller.abort();
  }, [reloadKey]);

  // Hide the success message after 3 seconds.
  useEffect(() => {
    if (!notice) return undefined;
    const timer = setTimeout(() => setNotice(''), 3000);
    return () => clearTimeout(timer);
  }, [notice]);

  // useMemo: split into income/expense and apply the search, only when data or search changes.
  const grouped = useMemo(() => {
    const term = search.trim().toLowerCase();
    const visible = term ? categories.filter((c) => c.name.toLowerCase().includes(term)) : categories;
    return {
      income: visible.filter((c) => c.type === 'income'),
      expense: visible.filter((c) => c.type === 'expense'),
    };
  }, [categories, search]);

  // useCallback: stable handlers for the memoized sections and modals.
  const handleRetry = useCallback(() => setReloadKey((key) => key + 1), []);
  const closeModal = useCallback(() => setModal(null), []);
  const openAdd = useCallback((type) => setModal({ mode: 'create', type }), []);
  const openEdit = useCallback((category) => setModal({ mode: 'edit', category }), []);
  const openDelete = useCallback((category) => setModal({ mode: 'delete', category }), []);

  const handleChanged = useCallback((message) => {
    setModal(null);
    setNotice(message);
    setReloadKey((key) => key + 1); // the backend cleared its cache, so this reload is fresh
  }, []);

  return (
    <div className="space-y-6">
      {/* ---- Heading ---- */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-slate-500 dark:text-slate-400">
          {isAdmin
            ? 'Manage the categories everyone uses for their transactions.'
            : 'Categories available for your transactions. Only admins can change them.'}
        </p>
        {isAdmin && (
          <button type="button" onClick={() => openAdd('expense')} className={primaryButton}>
            <Plus className="h-4 w-4" aria-hidden="true" /> Add category
          </button>
        )}
      </div>

      {notice && (
        <p className="rounded-lg bg-green-50 px-4 py-2 text-sm text-green-700 dark:bg-green-900/30 dark:text-green-300" role="status">{notice}</p>
      )}

      {/* ---- Search + refresh ---- */}
      <div className="flex gap-2">
        <div className="relative flex-1 sm:max-w-xs">
          <label htmlFor="category-search" className="sr-only">Search categories</label>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input
            id="category-search"
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search categories"
            className={`${inputClass} pl-9`}
          />
        </div>
        <button type="button" onClick={handleRetry} disabled={loading} className={secondaryButton} aria-label="Refresh categories">
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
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

      {/* ---- Sections ---- */}
      {loading && categories.length === 0 ? (
        <div className="grid animate-pulse gap-6 lg:grid-cols-2" role="status" aria-label="Loading categories">
          <div className="h-72 rounded-xl bg-slate-200 dark:bg-slate-800" />
          <div className="h-72 rounded-xl bg-slate-200 dark:bg-slate-800" />
        </div>
      ) : (
        !error || categories.length > 0 ? (
          <div className={`grid gap-6 lg:grid-cols-2 ${loading ? 'opacity-60' : ''}`}>
            {SECTIONS.map((section) => (
              <CategorySection
                key={section.type}
                section={section}
                categories={grouped[section.type]}
                isAdmin={isAdmin}
                searching={Boolean(search.trim())}
                onAdd={openAdd}
                onEdit={openEdit}
                onDelete={openDelete}
              />
            ))}
          </div>
        ) : null
      )}

      {/* ---- Modals (admin only) ---- */}
      {isAdmin && (modal?.mode === 'create' || modal?.mode === 'edit') && (
        <Modal title={modal.mode === 'edit' ? 'Rename category' : 'Add category'} onClose={closeModal}>
          <CategoryForm category={modal.category} defaultType={modal.type} onClose={closeModal} onSaved={handleChanged} />
        </Modal>
      )}

      {isAdmin && modal?.mode === 'delete' && (
        <Modal title="Delete category" onClose={closeModal}>
          <DeleteConfirm category={modal.category} onClose={closeModal} onDeleted={handleChanged} />
        </Modal>
      )}
    </div>
  );
}
