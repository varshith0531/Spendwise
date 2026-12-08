import {
  Activity,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  Car,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  CreditCard,
  Download,
  Film,
  House,
  Plus,
  Search,
  ShieldCheck,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  TrendingUp,
  Utensils,
  Wallet,
  X,
} from "lucide-react";
import type { FormEvent } from "react";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

type Category = { name: string; color: string };
type Expense = {
  id: number;
  title: string;
  amountCents: number;
  category: string;
  paymentMethod: string;
  notes: string;
  date: string;
};
type Summary = {
  month: string;
  spentCents: number;
  previousSpentCents: number;
  budgetCents: number;
  remainingCents: number;
  overBudgetCents: number;
  transactionCount: number;
  categoryBreakdown: Array<{ category: string; amountCents: number; color: string }>;
  trend: Array<{ month: string; spentCents: number }>;
};
type CategoryResponse = { categories: Category[]; paymentMethods: string[] };
type Page = "overview" | "transactions";

const currency = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});

function formatMoney(amountCents: number) {
  return currency.format(amountCents / 100);
}

function todayString() {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return now.getFullYear() + "-" + month + "-" + day;
}

function monthString(date = new Date()) {
  return date.getFullYear() + "-" + String(date.getMonth() + 1).padStart(2, "0");
}

function formatMonth(month: string) {
  const date = new Date(month + "-01T00:00:00");
  return new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric" }).format(date);
}

function shortMonth(month: string) {
  const date = new Date(month + "-01T00:00:00");
  return new Intl.DateTimeFormat("en-IN", { month: "short" }).format(date);
}

function formatDate(date: string) {
  const parsed = new Date(date + "T00:00:00");
  return new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short" }).format(parsed);
}

async function requestJson<T>(url: string, options?: RequestInit): Promise<T> {
  const headers = new Headers(options?.headers);
  if (options?.body) headers.set("Content-Type", "application/json");
  const response = await fetch(url, { ...options, headers });
  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    throw new Error(payload?.error || "We could not complete that request.");
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

function CategoryIcon({ category, size = 18 }: { category: string; size?: number }) {
  const props = { size, strokeWidth: 1.9 };
  switch (category) {
    case "Food & dining":
      return <Utensils {...props} />;
    case "Transport":
      return <Car {...props} />;
    case "Shopping":
      return <ShoppingBag {...props} />;
    case "Bills":
      return <House {...props} />;
    case "Health":
      return <Activity {...props} />;
    case "Entertainment":
      return <Film {...props} />;
    default:
      return <CircleHelp {...props} />;
  }
}

function App() {
  const [month, setMonth] = useState(monthString());
  const [page, setPage] = useState<Page>("overview");
  const [summary, setSummary] = useState<Summary | null>(null);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [paymentMethods, setPaymentMethods] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [modal, setModal] = useState<"expense" | "budget" | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    const params = new URLSearchParams({ month, q: page === "transactions" ? search : "", category: page === "transactions" ? categoryFilter : "all" });
    try {
      const [nextSummary, expensePayload, categoryPayload] = await Promise.all([
        requestJson<Summary>("/api/summary?month=" + encodeURIComponent(month)),
        requestJson<{ expenses: Expense[] }>("/api/expenses?" + params.toString()),
        requestJson<CategoryResponse>("/api/categories"),
      ]);
      setSummary(nextSummary);
      setExpenses(expensePayload.expenses);
      setCategories(categoryPayload.categories);
      setPaymentMethods(categoryPayload.paymentMethods);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to load your expenses.");
    } finally {
      setLoading(false);
    }
  }, [month, search, categoryFilter, page]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const trendData = useMemo(
    () => (summary?.trend || []).map((item) => ({ label: shortMonth(item.month), amount: item.spentCents / 100 })),
    [summary]
  );

  const budgetPercent = summary?.budgetCents
    ? Math.min(100, (summary.spentCents / summary.budgetCents) * 100)
    : 0;
  const priorPercent =
    summary?.previousSpentCents && summary.previousSpentCents > 0
      ? ((summary.spentCents - summary.previousSpentCents) / summary.previousSpentCents) * 100
      : null;
  const categoryTotal = summary?.categoryBreakdown.reduce((total, item) => total + item.amountCents, 0) || 0;

  function shiftMonthBy(amount: number) {
    const [year, monthNumber] = month.split("-").map(Number);
    setMonth(monthString(new Date(year, monthNumber - 1 + amount, 1)));
  }

  async function removeExpense(expense: Expense) {
    if (!window.confirm("Delete “" + expense.title + "” from your expenses?")) return;
    try {
      await requestJson<void>("/api/expenses/" + expense.id, { method: "DELETE" });
      await refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to delete this expense.");
    }
  }

  async function saveExpense(payload: {
    title: string;
    amount: number;
    category: string;
    date: string;
    paymentMethod: string;
    notes: string;
  }) {
    await requestJson("/api/expenses", { method: "POST", body: JSON.stringify(payload) });
    setModal(null);
    await refresh();
  }

  async function saveBudget(amount: number) {
    await requestJson("/api/settings/budget", { method: "PUT", body: JSON.stringify({ amount }) });
    setModal(null);
    await refresh();
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="/" onClick={(event) => event.preventDefault()} aria-label="Spendwise home">
          <span className="brand-mark"><Wallet size={19} strokeWidth={2.2} /></span>
          <span className="brand-name">Spend<span>wise</span></span>
        </a>

        <div className="workspace-switcher">
          <div className="workspace-avatar">P</div>
          <div className="workspace-copy"><strong>Personal space</strong><span>My finances</span></div>
          <ChevronDown size={15} className="muted" />
        </div>

        <nav className="side-nav" aria-label="Main navigation">
          <p className="nav-label">WORKSPACE</p>
          <button className={"nav-item " + (page === "overview" ? "active" : "")} onClick={() => setPage("overview")}>
            <span className="nav-icon"><Activity size={18} /></span><span>Overview</span>
            {page === "overview" && <span className="nav-active-dot" />}
          </button>
          <button className={"nav-item " + (page === "transactions" ? "active" : "")} onClick={() => setPage("transactions")}>
            <span className="nav-icon"><CreditCard size={18} /></span><span>Transactions</span>
          </button>
          <p className="nav-label nav-label-spaced">TOOLS</p>
          <button className="nav-item" onClick={() => setModal("budget")}>
            <span className="nav-icon"><SlidersHorizontal size={18} /></span><span>Monthly budget</span>
          </button>
          <a className="nav-item export-nav" href={"/api/export.csv?month=" + encodeURIComponent(month)}>
            <span className="nav-icon"><Download size={18} /></span><span>Export data</span>
          </a>
        </nav>

        <div className="sidebar-spacer" />
        <div className="privacy-card">
          <span className="privacy-icon"><ShieldCheck size={17} /></span>
          <div><strong>Your data stays local</strong><p>Stored securely on this device.</p></div>
        </div>
        <div className="sidebar-footer"><span className="footer-dot" /><span>Personal finance, made clear</span></div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div className="breadcrumbs"><span>Workspace</span><ChevronRight size={14} /><strong>{page === "overview" ? "Overview" : "Transactions"}</strong></div>
          <div className="topbar-actions">
            <button className="icon-button search-shortcut" aria-label="Focus search" onClick={() => {
              setPage("transactions");
              window.setTimeout(() => document.getElementById("expense-search")?.focus(), 0);
            }}><Search size={17} /></button>
            <div className="topbar-divider" />
            <div className="user-avatar">SW</div>
            <div className="user-details"><strong>My account</strong><span>Personal plan</span></div>
            <ChevronDown size={15} className="muted" />
          </div>
        </header>

        <div className="page-wrap">
          <div className="page-heading">
            <div>
              <div className="eyebrow"><Sparkles size={14} /> YOUR MONEY, IN FOCUS</div>
              <h1>{page === "overview" ? "Monthly overview" : "Transactions"}</h1>
              <p>{page === "overview" ? "A little clarity goes a long way." : "Every purchase, all in one place."}</p>
            </div>
            <div className="heading-actions">
              <div className="month-picker">
                <button className="month-arrow" aria-label="Previous month" onClick={() => shiftMonthBy(-1)}><ChevronLeft size={17} /></button>
                <CalendarDays size={16} className="month-icon" />
                <input aria-label="Select month" type="month" value={month} onChange={(event) => setMonth(event.target.value)} />
                <button className="month-arrow" aria-label="Next month" onClick={() => shiftMonthBy(1)}><ChevronRight size={17} /></button>
              </div>
              <button className="button button-primary" onClick={() => setModal("expense")}><Plus size={17} /> Add expense</button>
            </div>
          </div>

          {error && <div className="error-banner" role="alert">{error}<button onClick={() => setError("")} aria-label="Dismiss error"><X size={16} /></button></div>}

          <section className="metric-grid" aria-label="Monthly totals">
            <article className="metric-card metric-featured">
              <div className="metric-topline"><span className="metric-label">Total spent</span><span className="metric-icon icon-lilac"><Wallet size={17} /></span></div>
              <div className="metric-value">{formatMoney(summary?.spentCents || 0)}</div>
              <div className="metric-foot">
                {priorPercent === null ? <span className="metric-neutral">No spend last month to compare</span> : (
                  <span className={"change-pill " + (priorPercent <= 0 ? "positive" : "negative")}>
                    {priorPercent <= 0 ? <ArrowDownRight size={14} /> : <ArrowUpRight size={14} />}
                    {Math.abs(priorPercent).toFixed(0)}%
                  </span>
                )}
                <span className="metric-note">vs. previous month</span>
              </div>
            </article>

            <article className="metric-card">
              <div className="metric-topline"><span className="metric-label">{(summary?.overBudgetCents || 0) > 0 ? "Over budget" : "Left to spend"}</span><span className="metric-icon icon-mint"><TrendingUp size={17} /></span></div>
              <div className="metric-value">{formatMoney((summary?.overBudgetCents || 0) > 0 ? summary!.overBudgetCents : summary?.remainingCents || 0)}</div>
              <div className="metric-foot"><span className="metric-note">of {formatMoney(summary?.budgetCents || 0)} monthly budget</span></div>
            </article>

            <article className="metric-card">
              <div className="metric-topline"><span className="metric-label">Transactions</span><span className="metric-icon icon-peach"><CreditCard size={17} /></span></div>
              <div className="metric-value">{summary?.transactionCount ?? 0}</div>
              <div className="metric-foot"><span className="metric-note">in {formatMonth(month)}</span></div>
            </article>

            <article className="metric-card metric-insight">
              <div className="insight-stars"><Sparkles size={17} /></div>
              <div className="insight-title">A mindful month</div>
              <p>{(summary?.overBudgetCents || 0) > 0
                ? "You are past your monthly target. A quick review can help you rebalance."
                : "You are tracking your spending. Keep it up, one day at a time."}</p>
              <button onClick={() => setPage("transactions")}>Review spending <ArrowRight size={14} /></button>
            </article>
          </section>

          {page === "overview" ? (
            <>
              <section className="chart-grid">
                <article className="panel trend-panel">
                  <div className="panel-heading">
                    <div><h2>Spending trend</h2><p>Your monthly outflow over the last six months</p></div>
                    <span className="period-chip"><span className="period-dot" /> Last 6 months</span>
                  </div>
                  <div className="trend-chart">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={trendData} margin={{ top: 12, right: 8, left: 0, bottom: 0 }}>
                        <defs><linearGradient id="spendFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#159b74" stopOpacity={0.22} /><stop offset="95%" stopColor="#159b74" stopOpacity={0.015} /></linearGradient></defs>
                        <CartesianGrid stroke="#edf0f6" vertical={false} />
                        <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fill: "#9aa3b5", fontSize: 12 }} dy={9} />
                        <YAxis axisLine={false} tickLine={false} tick={{ fill: "#9aa3b5", fontSize: 11 }} tickFormatter={(value) => "₹" + Math.round(Number(value) / 1000) + "k"} width={45} />
                        <Tooltip cursor={{ stroke: "#91cdb8", strokeDasharray: "4 4" }} formatter={(value) => [formatMoney(Number(value) * 100), "Spent"]} labelFormatter={(label) => String(label)} contentStyle={{ border: "1px solid #e8eaf1", borderRadius: 12, boxShadow: "0 10px 30px rgba(32, 42, 72, .1)" }} />
                        <Area type="monotone" dataKey="amount" stroke="#159b74" strokeWidth={2.5} fill="url(#spendFill)" activeDot={{ r: 5, fill: "#159b74", stroke: "#fff", strokeWidth: 3 }} />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="chart-caption"><span className="caption-line" /> Actual spending <span className="caption-total">{formatMoney(summary?.spentCents || 0)} this month</span></div>
                </article>

                <article className="panel budget-panel">
                  <div className="panel-heading"><div><h2>Monthly budget</h2><p>Your spending plan for {formatMonth(month)}</p></div><button className="text-button" onClick={() => setModal("budget")}>Edit</button></div>
                  <div className="budget-total-row">
                    <div><span className="subtle-label">Spent so far</span><strong>{formatMoney(summary?.spentCents || 0)}</strong></div>
                    <div className="budget-total-right"><span className="subtle-label">Monthly limit</span><strong>{formatMoney(summary?.budgetCents || 0)}</strong></div>
                  </div>
                  <div className="budget-progress-track"><span style={{ width: budgetPercent + "%" }} className={budgetPercent >= 100 ? "over" : ""} /></div>
                  <div className="budget-progress-labels"><span>{Math.round(budgetPercent)}% used</span><span>{formatMoney((summary?.overBudgetCents || 0) > 0 ? summary!.overBudgetCents : summary?.remainingCents || 0)} {(summary?.overBudgetCents || 0) > 0 ? "over" : "left"}</span></div>
                  <div className="budget-divider" />
                  <div className="budget-footer">
                    <div className="budget-badge"><TrendingUp size={15} /></div>
                    <div><strong>{(summary?.overBudgetCents || 0) > 0 ? "A chance to reset" : "You're on track"}</strong><span>{(summary?.overBudgetCents || 0) > 0 ? "Review this month's activity" : "Keep an eye on your pace"}</span></div>
                    <ArrowRight size={16} className="muted" />
                  </div>
                </article>
              </section>

              <section className="lower-grid">
                <article className="panel activity-panel">
                  <div className="panel-heading activity-heading"><div><h2>Recent transactions</h2><p>A quick look at where it went</p></div><button className="text-button" onClick={() => setPage("transactions")}>View all <ArrowRight size={14} /></button></div>
                  <div className="transaction-table-wrap"><TransactionTable expenses={expenses.slice(0, 5)} onDelete={removeExpense} empty={loading ? "Loading transactions…" : "No expenses recorded for this month yet."} /></div>
                  {expenses.length > 0 && <div className="table-footer"><span>Showing {Math.min(5, expenses.length)} of {expenses.length} transactions</span><button onClick={() => setPage("transactions")}>See all transactions <ArrowRight size={14} /></button></div>}
                </article>

                <article className="panel category-panel">
                  <div className="panel-heading"><div><h2>Spending by category</h2><p>See what makes up your month</p></div><button className="icon-button small" aria-label="Spending category details"><ChevronDown size={16} /></button></div>
                  {summary?.categoryBreakdown.length ? (
                    <>
                      <div className="category-chart">
                        <ResponsiveContainer width="100%" height="100%">
                          <PieChart>
                            <Pie data={summary.categoryBreakdown} dataKey="amountCents" nameKey="category" innerRadius={55} outerRadius={77} paddingAngle={3} stroke="none">
                              {summary.categoryBreakdown.map((item) => <Cell key={item.category} fill={item.color} />)}
                            </Pie>
                            <Tooltip formatter={(value) => [formatMoney(Number(value)), "Spent"]} contentStyle={{ border: "1px solid #e8eaf1", borderRadius: 12, boxShadow: "0 10px 30px rgba(32, 42, 72, .1)" }} />
                          </PieChart>
                        </ResponsiveContainer>
                        <div className="donut-center"><span>Total</span><strong>{formatMoney(categoryTotal)}</strong></div>
                      </div>
                      <div className="category-legend">
                        {summary.categoryBreakdown.slice(0, 4).map((item) => {
                          const share = categoryTotal ? Math.round((item.amountCents / categoryTotal) * 100) : 0;
                          return <div className="legend-row" key={item.category}>
                            <span className="legend-color" style={{ backgroundColor: item.color }} />
                            <span className="legend-name">{item.category}</span><span className="legend-share">{share}%</span>
                            <strong>{formatMoney(item.amountCents)}</strong>
                          </div>;
                        })}
                      </div>
                    </>
                  ) : <div className="empty-chart"><span className="empty-chart-icon"><Wallet size={20} /></span><strong>No spending to chart yet</strong><span>Add your first expense to see the breakdown.</span></div>}
                </article>
              </section>
            </>
          ) : (
            <section className="panel all-transactions-panel">
              <div className="transaction-toolbar">
                <div><h2>All transactions</h2><p>{expenses.length} results for {formatMonth(month)}</p></div>
                <div className="filters">
                  <label className="search-field">
                    <Search size={16} />
                    <input id="expense-search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search expenses" />
                    {search && <button onClick={() => setSearch("")} aria-label="Clear search"><X size={15} /></button>}
                  </label>
                  <label className="filter-select"><SlidersHorizontal size={15} /><select aria-label="Filter by category" value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)}><option value="all">All categories</option>{categories.map((category) => <option key={category.name} value={category.name}>{category.name}</option>)}</select><ChevronDown size={14} /></label>
                </div>
              </div>
              <div className="transaction-table-wrap"><TransactionTable expenses={expenses} onDelete={removeExpense} empty={loading ? "Loading transactions…" : "No matching expenses. Try another filter."} /></div>
              <div className="table-footer"><span>{loading ? "Refreshing…" : "Showing " + expenses.length + " transactions"}</span><a href={"/api/export.csv?month=" + encodeURIComponent(month)}><Download size={14} /> Download CSV</a></div>
            </section>
          )}

          {loading && <div className="loading-note"><span className="loading-dot" /> Syncing your latest numbers</div>}
          <footer className="page-footer"><span>Made for calmer money decisions.</span><span>Spendwise <span className="footer-separator">•</span> Local demo data included</span></footer>
        </div>
      </main>

      {modal === "expense" && <ExpenseModal categories={categories} paymentMethods={paymentMethods} onClose={() => setModal(null)} onSave={saveExpense} />}
      {modal === "budget" && <BudgetModal currentBudgetCents={summary?.budgetCents || 0} onClose={() => setModal(null)} onSave={saveBudget} />}
    </div>
  );
}

function TransactionTable({
  expenses,
  onDelete,
  empty,
}: {
  expenses: Expense[];
  onDelete: (expense: Expense) => void;
  empty: string;
}) {
  if (expenses.length === 0) return <div className="empty-table"><span className="empty-table-icon"><CreditCard size={20} /></span><strong>Nothing here yet</strong><span>{empty}</span></div>;

  return (
    <table className="transaction-table">
      <thead><tr><th>DESCRIPTION</th><th>CATEGORY</th><th>PAYMENT</th><th>DATE</th><th className="amount-cell">AMOUNT</th><th aria-label="Actions" /></tr></thead>
      <tbody>
        {expenses.map((expense) => (
          <tr key={expense.id}>
            <td><div className="transaction-description">
              <span className={"category-icon icon-" + (expense.category === "Food & dining" ? "peach" : expense.category === "Transport" ? "blue" : expense.category === "Shopping" ? "lilac" : expense.category === "Bills" ? "mint" : "gray")}><CategoryIcon category={expense.category} size={16} /></span>
              <span><strong>{expense.title}</strong><small>{expense.notes || "No additional details"}</small></span>
            </div></td>
            <td><span className="category-pill">{expense.category}</span></td>
            <td><span className="payment-label">{expense.paymentMethod}</span></td>
            <td><span className="date-label">{formatDate(expense.date)}</span></td>
            <td className="amount-cell"><strong className="expense-amount">−{formatMoney(expense.amountCents)}</strong></td>
            <td className="action-cell"><button className="row-action" aria-label={"Delete " + expense.title} title="Delete expense" onClick={() => onDelete(expense)}><Trash2 size={15} /></button></td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function ExpenseModal({
  categories,
  paymentMethods,
  onClose,
  onSave,
}: {
  categories: Category[];
  paymentMethods: string[];
  onClose: () => void;
  onSave: (payload: { title: string; amount: number; category: string; date: string; paymentMethod: string; notes: string }) => Promise<void>;
}) {
  const [title, setTitle] = useState("");
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState(categories[0]?.name || "Food & dining");
  const [date, setDate] = useState(todayString());
  const [paymentMethod, setPaymentMethod] = useState(paymentMethods[0] || "UPI");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      await onSave({ title, amount: Number(amount), category, date, paymentMethod, notes });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not save this expense.");
      setSaving(false);
    }
  }

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="expense-modal-title">
        <div className="modal-head"><div><span className="modal-kicker">NEW TRANSACTION</span><h2 id="expense-modal-title">Add an expense</h2><p>Keep track of the little things and the big ones.</p></div><button className="icon-button" onClick={onClose} aria-label="Close"><X size={18} /></button></div>
        <form onSubmit={submit} className="modal-form">
          {error && <div className="form-error" role="alert">{error}</div>}
          <label className="form-label">Description<input autoFocus required maxLength={80} value={title} onChange={(event) => setTitle(event.target.value)} placeholder="e.g. Lunch with friends" /></label>
          <div className="form-row">
            <label className="form-label">Amount <span className="label-hint">INR</span><div className="amount-input"><span>₹</span><input required type="number" min="0.01" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="0.00" /></div></label>
            <label className="form-label">Date<input required type="date" value={date} onChange={(event) => setDate(event.target.value)} /></label>
          </div>
          <div className="form-row">
            <label className="form-label">Category<select value={category} onChange={(event) => setCategory(event.target.value)}>{categories.map((item) => <option value={item.name} key={item.name}>{item.name}</option>)}</select></label>
            <label className="form-label">Payment method<select value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value)}>{paymentMethods.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>
          </div>
          <label className="form-label">Notes <span className="label-hint">Optional</span><textarea maxLength={240} value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Add a little context…" rows={3} /></label>
          <div className="modal-actions"><button type="button" className="button button-secondary" onClick={onClose}>Cancel</button><button className="button button-primary" disabled={saving}>{saving ? "Saving…" : <><Plus size={16} /> Save expense</>}</button></div>
        </form>
      </section>
    </div>
  );
}

function BudgetModal({
  currentBudgetCents,
  onClose,
  onSave,
}: {
  currentBudgetCents: number;
  onClose: () => void;
  onSave: (amount: number) => Promise<void>;
}) {
  const [amount, setAmount] = useState((currentBudgetCents / 100).toFixed(0));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      await onSave(Number(amount));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not update your budget.");
      setSaving(false);
    }
  }

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="modal-card modal-card-small" role="dialog" aria-modal="true" aria-labelledby="budget-modal-title">
        <div className="modal-head"><div><span className="modal-kicker">YOUR MONTHLY PLAN</span><h2 id="budget-modal-title">Set a budget</h2><p>Choose a spending target that feels right.</p></div><button className="icon-button" onClick={onClose} aria-label="Close"><X size={18} /></button></div>
        <form onSubmit={submit} className="modal-form">
          {error && <div className="form-error" role="alert">{error}</div>}
          <label className="form-label">Monthly budget <span className="label-hint">INR</span><div className="amount-input"><span>₹</span><input required type="number" min="0" step="100" value={amount} onChange={(event) => setAmount(event.target.value)} /></div></label>
          <div className="budget-tip"><Sparkles size={16} /><span>You can adjust this any time as your plans change.</span></div>
          <div className="modal-actions"><button type="button" className="button button-secondary" onClick={onClose}>Cancel</button><button className="button button-primary" disabled={saving}>{saving ? "Saving…" : "Save budget"}</button></div>
        </form>
      </section>
    </div>
  );
}

export default App;
