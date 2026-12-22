import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertCircle,
  ArrowDownCircle,
  ArrowRight,
  ArrowUpCircle,
  CalendarDays,
  Eye,
  Receipt,
  RefreshCw,
  Wallet,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import api, { getErrorMessage } from '../../api/axios';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';

/* ------------------------------------------------------------------
 * Constants
 * ------------------------------------------------------------------ */

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const CURRENT_YEAR = new Date().getFullYear();
const YEAR_OPTIONS = Array.from({ length: 6 }, (_, index) => CURRENT_YEAR - index); // this year + 5 previous

// Chart colours: a colour-blind-checked palette, with separate steps for dark mode.
const CHART_COLORS = {
  light: {
    income: '#257de0',
    expense: '#f47230',
    grid: '#e2e8f0',
    axis: '#64748b',
    surface: '#ffffff',
    other: '#94a3b8',
    categories: ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2'],
  },
  dark: {
    income: '#338ced',
    expense: '#e76624',
    grid: '#1e293b',
    axis: '#94a3b8',
    surface: '#0f172a',
    other: '#64748b',
    categories: ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef'],
  },
};
const MAX_PIE_SLICES = 7; // biggest 7 categories; the rest are grouped as "Other"

const compactNumber = new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 });

// Shared card look: white card with a subtle border and shadow, navy in dark mode.
const cardClass =
  'rounded-2xl border border-slate-200/80 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900';

/* ------------------------------------------------------------------
 * Small presentational components (memo = re-render only when props change)
 * ------------------------------------------------------------------ */

// featured = the highlighted indigo/violet card (used for Net balance).
const StatCard = memo(function StatCard({ label, value, hint, icon: Icon, iconClass, featured = false }) {
  return (
    <div
      className={`rounded-2xl p-5 transition-shadow hover:shadow-md ${
        featured
          ? 'bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-md shadow-indigo-600/20'
          : 'border border-slate-200/80 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900'
      }`}
    >
      <div className="flex items-center justify-between">
        <p className={`text-sm font-medium ${featured ? 'text-indigo-100' : 'text-slate-500 dark:text-slate-400'}`}>{label}</p>
        <span className={`rounded-xl p-2.5 ${featured ? 'bg-white/15' : iconClass}`}>
          <Icon className="h-5 w-5" aria-hidden="true" />
        </span>
      </div>
      <p className={`mt-4 text-2xl font-bold tracking-tight tabular-nums sm:text-3xl ${featured ? '' : 'text-slate-900 dark:text-white'}`}>
        {value}
      </p>
      {hint && <p className={`mt-1 text-xs ${featured ? 'text-indigo-100' : 'text-slate-500 dark:text-slate-400'}`}>{hint}</p>}
    </div>
  );
});

const ChartCard = memo(function ChartCard({ title, description, children, className = '' }) {
  return (
    <section className={`${cardClass} p-5 sm:p-6 ${className}`}>
      <h2 className="text-base font-semibold text-slate-900 dark:text-white">{title}</h2>
      {description && <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">{description}</p>}
      <div className="mt-5">{children}</div>
    </section>
  );
});

function EmptyChart({ message }) {
  return (
    <div className="flex h-72 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50/60 text-sm text-slate-500 dark:border-slate-700 dark:bg-slate-800/30 dark:text-slate-400">
      <Receipt className="h-6 w-6 text-slate-400" aria-hidden="true" />
      {message}
    </div>
  );
}

// Accessible table version of the monthly charts.
function MonthlyTable({ rows, formatCurrency }) {
  return (
    <details className="mt-4 text-sm">
      <summary className="cursor-pointer font-medium text-indigo-600 hover:text-indigo-700 dark:text-violet-300 dark:hover:text-violet-200">
        View as table
      </summary>
      <div className="mt-3 overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
        <table className="w-full text-left">
          <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">
            <tr>
              <th className="px-3 py-2 font-medium">Month</th>
              <th className="px-3 py-2 text-right font-medium">Income</th>
              <th className="px-3 py-2 text-right font-medium">Expenses</th>
              <th className="px-3 py-2 text-right font-medium">Net</th>
            </tr>
          </thead>
          <tbody className="text-slate-700 dark:text-slate-300">
            {rows.map((row) => (
              <tr key={row.name} className="border-t border-slate-100 dark:border-slate-800">
                <td className="px-3 py-2">{row.name}</td>
                <td className="px-3 py-2 text-right tabular-nums">{formatCurrency(row.income)}</td>
                <td className="px-3 py-2 text-right tabular-nums">{formatCurrency(row.expense)}</td>
                <td className="px-3 py-2 text-right tabular-nums">{formatCurrency(row.net)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

function DashboardSkeleton() {
  return (
    <div className="animate-pulse space-y-6" role="status" aria-label="Loading dashboard">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((key) => (
          <div key={key} className="h-36 rounded-2xl bg-slate-200 dark:bg-slate-800" />
        ))}
      </div>
      <div className="h-28 rounded-2xl bg-slate-200 dark:bg-slate-800" />
      <div className="grid gap-6 xl:grid-cols-2">
        <div className="h-96 rounded-2xl bg-slate-200 dark:bg-slate-800" />
        <div className="h-96 rounded-2xl bg-slate-200 dark:bg-slate-800" />
      </div>
    </div>
  );
}

const labelClass = 'mb-1.5 block text-xs font-medium text-slate-500 dark:text-slate-400';
const selectClass =
  'w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 shadow-sm hover:border-slate-300 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-slate-600 dark:focus:border-violet-400 dark:focus:ring-violet-400/30';

/* ------------------------------------------------------------------
 * Dashboard page
 * ------------------------------------------------------------------ */

export default function Dashboard() {
  const { isAdmin, isReadOnly } = useAuth();
  const { isDark, formatCurrency } = useTheme();
  const colors = isDark ? CHART_COLORS.dark : CHART_COLORS.light;

  // ---- Filters ----
  const [year, setYear] = useState(CURRENT_YEAR);
  const [month, setMonth] = useState(''); // '' = whole year
  const [selectedUserId, setSelectedUserId] = useState(''); // admin only; '' = all users

  // ---- Data ----
  const [users, setUsers] = useState([]); // admin user selector
  const [data, setData] = useState({ summary: null, months: [], categories: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [recentTransactions, setRecentTransactions] = useState([]);
  const [recentLoading, setRecentLoading] = useState(true);
  const [recentError, setRecentError] = useState('');

  // Admin only: load users for the "View" selector (first 100 users).
  useEffect(() => {
    if (!isAdmin) return undefined;
    const controller = new AbortController();
    api
      .get('/users', { params: { limit: 100 }, signal: controller.signal })
      .then((response) => setUsers(response.data.data.users))
      .catch(() => {}); // if it fails, the selector simply offers "All users"
    return () => controller.abort();
  }, [isAdmin]);

  // Load the latest five transactions for the dashboard. The backend applies
  // the user's role scope, so non-admin users only receive their own records.
  useEffect(() => {
    const controller = new AbortController();
    setRecentLoading(true);
    setRecentError('');

    api
      .get('/transactions', {
        params: { page: 1, limit: 5 },
        signal: controller.signal,
      })
      .then((response) => {
        const result = response.data?.data;
        const transactions = result?.transactions ?? result?.items ?? [];
        setRecentTransactions(Array.isArray(transactions) ? transactions : []);
        setRecentLoading(false);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setRecentError(getErrorMessage(err, 'Could not load recent transactions.'));
        setRecentLoading(false);
      });

    return () => controller.abort();
  }, [reloadKey]);

  // Load the three analytics endpoints together whenever a filter changes.
  useEffect(() => {
    const controller = new AbortController();

    // Only admins may send user_id. For other roles the backend uses
    // the logged-in user anyway (and ignores any user_id).
    const baseParams = { year };
    if (isAdmin && selectedUserId) baseParams.user_id = selectedUserId;
    const periodParams = month ? { ...baseParams, month } : baseParams;

    setLoading(true);
    setError('');

    Promise.all([
      api.get('/analytics/summary', { params: periodParams, signal: controller.signal }),
      api.get('/analytics/monthly-trends', { params: baseParams, signal: controller.signal }),
      api.get('/analytics/category-breakdown', { params: periodParams, signal: controller.signal }),
    ])
      .then(([summaryRes, trendsRes, breakdownRes]) => {
        setData({
          summary: summaryRes.data.data.summary,
          months: trendsRes.data.data.months,
          categories: breakdownRes.data.data.categories,
        });
        setLoading(false);
      })
      .catch((err) => {
        if (controller.signal.aborted) return; // filters changed or page left: ignore
        setError(getErrorMessage(err, 'Could not load dashboard data.'));
        setLoading(false);
      });

    // Cancels in-flight requests if filters change quickly or the page is left.
    return () => controller.abort();
  }, [year, month, selectedUserId, isAdmin, reloadKey]);

  const handleRetry = useCallback(() => setReloadKey((key) => key + 1), []);

  /* ---- useMemo: derived values, recalculated only when their data changes ---- */

  // The backend sends exact amounts as strings; convert once for display/maths.
  const summary = useMemo(() => {
    if (!data.summary) return null;
    const income = Number(data.summary.total_income);
    const expenses = Number(data.summary.total_expenses);
    return {
      income,
      expenses,
      net: Number(data.summary.net_balance),
      count: data.summary.transaction_count,
      savingsRate: income > 0 ? ((income - expenses) / income) * 100 : null,
    };
  }, [data.summary]);

  const monthlyChartData = useMemo(
    () =>
      data.months.map((row) => ({
        name: row.month_name,
        income: Number(row.income),
        expense: Number(row.expense),
        net: Number(row.net),
      })),
    [data.months]
  );

  // Yearly spending overview, calculated from the 12 monthly totals.
  const yearly = useMemo(() => {
    const totalIncome = monthlyChartData.reduce((sum, row) => sum + row.income, 0);
    const totalExpense = monthlyChartData.reduce((sum, row) => sum + row.expense, 0);
    const activeMonths = monthlyChartData.filter((row) => row.income > 0 || row.expense > 0);
    const highest = monthlyChartData.reduce(
      (best, row) => (row.expense > (best?.expense ?? 0) ? row : best),
      null
    );
    return {
      totalIncome,
      totalExpense,
      averageMonthlyExpense: activeMonths.length ? totalExpense / activeMonths.length : 0,
      highestMonth: highest,
      hasData: activeMonths.length > 0,
    };
  }, [monthlyChartData]);

  // Pie chart: biggest categories plus "Other".
  const pieData = useMemo(() => {
    const rows = data.categories.map((row) => ({
      name: row.category_name,
      value: Number(row.total),
      percentage: Number(row.percentage),
    }));
    const top = rows.slice(0, MAX_PIE_SLICES); // backend already sorts largest first
    const rest = rows.slice(MAX_PIE_SLICES);
    if (rest.length > 0) {
      top.push({
        name: 'Other',
        value: rest.reduce((sum, row) => sum + row.value, 0),
        percentage: rest.reduce((sum, row) => sum + row.percentage, 0),
        isOther: true,
      });
    }
    return top;
  }, [data.categories]);

  const scopeLabel = isAdmin
    ? selectedUserId
      ? `Viewing ${users.find((u) => u.id === selectedUserId)?.name ?? 'selected user'}`
      : 'All users combined'
    : 'Your personal finances';
  const periodLabel = month ? `${MONTH_NAMES[month - 1]} ${year}` : `${year}`;

  // Chart tooltip look (matches the cards; colours follow the theme).
  const tooltipStyle = {
    backgroundColor: colors.surface,
    border: `1px solid ${colors.grid}`,
    borderRadius: 12,
    boxShadow: '0 8px 24px -8px rgba(15, 23, 42, 0.25)',
    color: isDark ? '#f1f5f9' : '#0f172a',
    fontSize: 13,
  };
  const legendStyle = { fontSize: 12, paddingTop: 12 };
  const formatTooltip = (value) => formatCurrency(value);

  return (
    <div className="space-y-6">
      {/* ---- Heading and filters ---- */}
      <section className={`${cardClass} p-4 sm:p-5`}>
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="flex items-start gap-3">
            <span className="hidden rounded-xl bg-indigo-50 p-2.5 text-indigo-600 sm:inline-flex dark:bg-violet-500/15 dark:text-violet-300">
              <CalendarDays className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <p className="text-base font-semibold text-slate-900 dark:text-white">{periodLabel}</p>
              <p className="text-sm text-slate-500 dark:text-slate-400">{scopeLabel}</p>
              {isReadOnly && (
                <p className="mt-2 inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800 ring-1 ring-inset ring-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-500/30">
                  <Eye className="h-3.5 w-3.5" aria-hidden="true" /> View-only access
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 items-end gap-3 sm:flex sm:flex-wrap">
            <div className="sm:w-28">
              <label htmlFor="year" className={labelClass}>Year</label>
              <select id="year" value={year} onChange={(e) => setYear(Number(e.target.value))} className={selectClass}>
                {YEAR_OPTIONS.map((option) => (
                  <option key={option} value={option}>{option}</option>
                ))}
              </select>
            </div>

            <div className="sm:w-40">
              <label htmlFor="month" className={labelClass}>Month</label>
              <select
                id="month"
                value={month}
                onChange={(e) => setMonth(e.target.value === '' ? '' : Number(e.target.value))}
                className={selectClass}
              >
                <option value="">Whole year</option>
                {MONTH_NAMES.map((name, index) => (
                  <option key={name} value={index + 1}>{name}</option>
                ))}
              </select>
            </div>

            {isAdmin && (
              <div className="col-span-2 sm:col-span-1 sm:w-56">
                <label htmlFor="userFilter" className={labelClass}>View</label>
                <select
                  id="userFilter"
                  value={selectedUserId}
                  onChange={(e) => setSelectedUserId(e.target.value)}
                  className={selectClass}
                >
                  <option value="">All users</option>
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>{u.name} ({u.email})</option>
                  ))}
                </select>
              </div>
            )}

            <button
              type="button"
              onClick={handleRetry}
              disabled={loading}
              className="col-span-2 inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 disabled:opacity-60 sm:col-span-1 dark:bg-violet-600 dark:hover:bg-violet-500 dark:focus-visible:ring-offset-slate-900"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
              Refresh
            </button>
          </div>
        </div>
      </section>

      {/* ---- Error ---- */}
      {error && (
        <div className="flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300" role="alert">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <p className="flex-1">{error}</p>
          <button type="button" onClick={handleRetry} className="font-semibold underline underline-offset-2">Try again</button>
        </div>
      )}

      {loading && !summary ? (
        <DashboardSkeleton />
      ) : summary ? (
        <>
          {/* ---- Summary cards (selected period) ---- */}
          <div className={`grid gap-4 sm:grid-cols-2 xl:grid-cols-4 ${loading ? 'opacity-60' : ''}`}>
            <StatCard
              label="Net balance"
              value={formatCurrency(summary.net)}
              hint={summary.savingsRate === null ? 'No income in this period' : `Savings rate ${summary.savingsRate.toFixed(1)}%`}
              icon={Wallet}
              featured
            />
            <StatCard
              label="Total income"
              value={formatCurrency(summary.income)}
              hint={periodLabel}
              icon={ArrowUpCircle}
              iconClass="bg-blue-50 text-blue-600 dark:bg-blue-500/15 dark:text-blue-300"
            />
            <StatCard
              label="Total expenses"
              value={formatCurrency(summary.expenses)}
              hint={periodLabel}
              icon={ArrowDownCircle}
              iconClass="bg-orange-50 text-orange-600 dark:bg-orange-500/15 dark:text-orange-300"
            />
            <StatCard
              label="Transactions"
              value={summary.count}
              hint={periodLabel}
              icon={Receipt}
              iconClass="bg-violet-50 text-violet-600 dark:bg-violet-500/15 dark:text-violet-300"
            />
          </div>

          {summary.count === 0 && (
            <p className="rounded-2xl border border-dashed border-slate-300 p-4 text-center text-sm text-slate-500 dark:border-slate-700 dark:text-slate-400">
              No transactions in {periodLabel}. Add transactions or pick another period.
            </p>
          )}

          {/* ---- Yearly spending overview ---- */}
          <section className={`${cardClass} p-5 sm:p-6`}>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">{year} at a glance</h2>
            <dl className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {[
                ['Yearly income', formatCurrency(yearly.totalIncome)],
                ['Yearly spending', formatCurrency(yearly.totalExpense)],
                ['Average monthly spending', formatCurrency(yearly.averageMonthlyExpense)],
                [
                  'Highest spending month',
                  yearly.highestMonth ? `${yearly.highestMonth.name} · ${formatCurrency(yearly.highestMonth.expense)}` : '—',
                ],
              ].map(([label, value]) => (
                <div key={label} className="rounded-xl bg-slate-50 p-4 dark:bg-slate-800/50">
                  <dt className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">{label}</dt>
                  <dd className="mt-1.5 text-lg font-semibold text-slate-900 dark:text-white">{value}</dd>
                </div>
              ))}
            </dl>
          </section>

          {/* ---- Charts ---- */}
          <div className="grid gap-6 xl:grid-cols-2">
            {/* Line chart: monthly trends */}
            <ChartCard title="Monthly trends" description={`Income and expenses per month, ${year}`}>
              {yearly.hasData ? (
                <>
                  <div className="h-72">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={monthlyChartData} margin={{ top: 5, right: 10, left: 0, bottom: 0 }}>
                        <CartesianGrid stroke={colors.grid} strokeDasharray="4 4" vertical={false} />
                        <XAxis dataKey="name" tick={{ fill: colors.axis, fontSize: 12 }} axisLine={false} tickLine={false} />
                        <YAxis tickFormatter={(v) => compactNumber.format(v)} tick={{ fill: colors.axis, fontSize: 12 }} axisLine={false} tickLine={false} width={48} />
                        <Tooltip formatter={formatTooltip} contentStyle={tooltipStyle} cursor={{ stroke: colors.grid, strokeWidth: 1 }} />
                        <Legend iconType="circle" iconSize={8} wrapperStyle={legendStyle} />
                        <Line type="monotone" dataKey="income" name="Income" stroke={colors.income} strokeWidth={2} dot={false} activeDot={{ r: 5, strokeWidth: 2, stroke: colors.surface }} />
                        <Line type="monotone" dataKey="expense" name="Expenses" stroke={colors.expense} strokeWidth={2} dot={false} activeDot={{ r: 5, strokeWidth: 2, stroke: colors.surface }} />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                  <MonthlyTable rows={monthlyChartData} formatCurrency={formatCurrency} />
                </>
              ) : (
                <EmptyChart message={`No transactions in ${year}`} />
              )}
            </ChartCard>

            {/* Pie chart: category breakdown */}
            <ChartCard title="Spending by category" description={`Expenses, ${periodLabel}`}>
              {pieData.length > 0 ? (
                <div className="grid items-center gap-6 sm:grid-cols-2">
                  {/* Donut with the period's total expenses in the middle */}
                  <div className="relative h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie data={pieData} dataKey="value" nameKey="name" innerRadius="62%" outerRadius="90%" stroke={colors.surface} strokeWidth={2}>
                          {pieData.map((entry, index) => (
                            <Cell key={entry.name} fill={entry.isOther ? colors.other : colors.categories[index]} />
                          ))}
                        </Pie>
                        <Tooltip formatter={formatTooltip} contentStyle={tooltipStyle} />
                      </PieChart>
                    </ResponsiveContainer>
                    <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                      <span className="text-xs text-slate-500 dark:text-slate-400">Total spent</span>
                      <span className="text-lg font-bold tabular-nums text-slate-900 dark:text-white">
                        {formatCurrency(summary.expenses)}
                      </span>
                    </div>
                  </div>
                  {/* Legend + exact values (also the accessible text version) */}
                  <ul className="space-y-1 text-sm">
                    {pieData.map((entry, index) => (
                      <li key={entry.name} className="flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-slate-50 dark:hover:bg-slate-800/50">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: entry.isOther ? colors.other : colors.categories[index] }}
                          aria-hidden="true"
                        />
                        <span className="flex-1 truncate text-slate-700 dark:text-slate-300">{entry.name}</span>
                        <span className="font-medium tabular-nums text-slate-900 dark:text-white">{formatCurrency(entry.value)}</span>
                        <span className="w-14 text-right tabular-nums text-slate-500 dark:text-slate-400">{entry.percentage.toFixed(1)}%</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : (
                <EmptyChart message={`No expenses in ${periodLabel}`} />
              )}
            </ChartCard>

            {/* Bar chart: income vs expense */}
            <ChartCard title="Income vs expenses" description={`Monthly comparison, ${year}`} className="xl:col-span-2">
              {yearly.hasData ? (
                <>
                  <div className="h-80">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={monthlyChartData} margin={{ top: 5, right: 10, left: 0, bottom: 0 }} barGap={2}>
                        <CartesianGrid stroke={colors.grid} strokeDasharray="4 4" vertical={false} />
                        <XAxis dataKey="name" tick={{ fill: colors.axis, fontSize: 12 }} axisLine={false} tickLine={false} />
                        <YAxis tickFormatter={(v) => compactNumber.format(v)} tick={{ fill: colors.axis, fontSize: 12 }} axisLine={false} tickLine={false} width={48} />
                        <Tooltip formatter={formatTooltip} contentStyle={tooltipStyle} cursor={{ fill: isDark ? 'rgba(148,163,184,0.1)' : 'rgba(100,116,139,0.08)' }} />
                        <Legend iconType="circle" iconSize={8} wrapperStyle={legendStyle} />
                        <Bar dataKey="income" name="Income" fill={colors.income} radius={[4, 4, 0, 0]} maxBarSize={28} />
                        <Bar dataKey="expense" name="Expenses" fill={colors.expense} radius={[4, 4, 0, 0]} maxBarSize={28} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                  <MonthlyTable rows={monthlyChartData} formatCurrency={formatCurrency} />
                </>
              ) : (
                <EmptyChart message={`No transactions in ${year}`} />
              )}
            </ChartCard>
          </div>
        </>
      ) : null}

      {/* ---- Recent transactions ---- */}
      <section className={`${cardClass} p-5 sm:p-6`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">Recent transactions</h2>
            <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">Your latest five transactions</p>
          </div>
          <Link
            to="/transactions"
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-sm font-semibold text-indigo-600 hover:bg-indigo-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:text-violet-300 dark:hover:bg-violet-500/10"
          >
            View all
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>

        {recentLoading ? (
          <div className="mt-4 space-y-3 animate-pulse" role="status" aria-label="Loading recent transactions">
            {[0, 1, 2].map((item) => (
              <div key={item} className="h-14 rounded-xl bg-slate-100 dark:bg-slate-800" />
            ))}
          </div>
        ) : recentError ? (
          <p className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-300" role="alert">
            {recentError}
          </p>
        ) : recentTransactions.length === 0 ? (
          <p className="mt-4 rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500 dark:border-slate-700 dark:text-slate-400">
            No transactions yet. Your recent transactions will appear here.
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[520px] text-left text-sm">
              <thead className="text-xs uppercase tracking-wide text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="py-2 pr-4 font-medium">Description</th>
                  <th className="py-2 pr-4 font-medium">Category</th>
                  <th className="py-2 pr-4 font-medium">Date</th>
                  <th className="py-2 text-right font-medium">Amount</th>
                </tr>
              </thead>
              <tbody className="text-slate-700 dark:text-slate-300">
                {recentTransactions.map((transaction) => {
                  const isIncome = transaction.type === 'income';
                  const amount = Number(transaction.amount ?? 0);
                  const dateValue = transaction.date ?? transaction.transaction_date;
                  const dateLabel = dateValue
                    ? new Date(dateValue).toLocaleDateString()
                    : '—';
                  const TypeIcon = isIncome ? ArrowUpCircle : ArrowDownCircle;

                  return (
                    <tr
                      key={transaction.id}
                      className="border-t border-slate-100 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/40"
                    >
                      <td className="py-3 pr-4">
                        <div className="flex items-center gap-3">
                          <span
                            className={`shrink-0 rounded-xl p-2 ${
                              isIncome
                                ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400'
                                : 'bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-400'
                            }`}
                          >
                            <TypeIcon className="h-4 w-4" aria-hidden="true" />
                            <span className="sr-only">{isIncome ? 'Income' : 'Expense'}</span>
                          </span>
                          <span className="max-w-52 truncate font-medium text-slate-900 dark:text-white">
                            {transaction.description || '—'}
                          </span>
                        </div>
                      </td>
                      <td className="py-3 pr-4">
                        <span className="inline-block rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                          {transaction.category_name || transaction.category || 'Uncategorized'}
                        </span>
                      </td>
                      <td className="py-3 pr-4 whitespace-nowrap text-slate-500 dark:text-slate-400">{dateLabel}</td>
                      <td className={`py-3 text-right font-semibold tabular-nums whitespace-nowrap ${isIncome ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                        {isIncome ? '+' : '−'}{formatCurrency(amount)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
