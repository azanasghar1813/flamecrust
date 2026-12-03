import { useState, useEffect, useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Receipt, Plus, Search, Calendar, Trash2, Edit2, Download, Printer,
  X, Loader2, TrendingUp, Layers, Coins, Check
} from "lucide-react";
import { expenseApi, type ExpenseRecord } from "../api/expenseApi";
import { toast } from "../store/toastStore";
import { DateUtils } from "../utils/dateUtils";

const EXPENSE_CATEGORIES = [
  "Chicken & Meat",
  "Cheese & Dairy",
  "Kitchen Supplies / Grocery",
  "Packaging & Boxes",
  "Gas / Cylinder",
  "Electricity & Bills",
  "Staff / Wages",
  "Rider Fuel / Bike",
  "Equipment / New Item",
  "Maintenance & Repair",
  "Other"
];

type DateFilterMode = "Today" | "Yesterday" | "Week" | "Month" | "All" | "Custom";

const toLocalYmd = (isoOrDate: string | Date) => {
  if (!isoOrDate) return DateUtils.getBusinessDate();
  if (typeof isoOrDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(isoOrDate.trim())) {
    return isoOrDate.trim();
  }
  const d = new Date(isoOrDate);
  if (Number.isNaN(d.getTime())) return DateUtils.getBusinessDate();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
};

const formatDisplayDate = (val: string) => {
  const ymd = toLocalYmd(val);
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  return dt.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
};

const formatRs = (n: number) =>
  Number(n || 0).toLocaleString("en-PK", { maximumFractionDigits: 0 });

export default function Expenses() {
  const [expenses, setExpenses] = useState<ExpenseRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Filters
  const [dateMode, setDateMode] = useState<DateFilterMode>("Today");
  const [customFrom, setCustomFrom] = useState(() => DateUtils.getBusinessDate());
  const [customTo, setCustomTo] = useState(() => DateUtils.getBusinessDate());
  const [selectedCategory, setSelectedCategory] = useState<string>("All");
  const [searchQuery, setSearchQuery] = useState("");

  // Add / Edit Modal
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<ExpenseRecord | null>(null);
  const [formCategory, setFormCategory] = useState<string>(EXPENSE_CATEGORIES[0]);
  const [customCategory, setCustomCategory] = useState<string>("");
  const [formAmount, setFormAmount] = useState<string>("");
  const [formDate, setFormDate] = useState<string>(() => DateUtils.getBusinessDate());
  const [formDescription, setFormDescription] = useState<string>("");
  const [isSaving, setIsSaving] = useState(false);

  const fetchExpenses = async () => {
    try {
      setIsLoading(true);
      const list = await expenseApi.getAll();
      setExpenses(list);
    } catch {
      toast.error("Error", "Failed to load expenses");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void fetchExpenses();
  }, []);

  const todayYmd = DateUtils.getBusinessDate();
  const yesterdayYmd = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    return toLocalYmd(d);
  }, []);
  const weekStartYmd = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() - 6);
    return toLocalYmd(d);
  }, []);
  const monthPrefix = todayYmd.slice(0, 7);

  // Global KPIs (independent of filters)
  const globalStats = useMemo(() => {
    let todayTotal = 0;
    let todayCount = 0;
    let monthTotal = 0;
    let monthCount = 0;

    for (const exp of expenses) {
      const ymd = toLocalYmd(exp.expense_date || exp.created_at || "");
      const amt = Number(exp.amount) || 0;
      if (ymd === todayYmd) {
        todayTotal += amt;
        todayCount++;
      }
      if (ymd.startsWith(monthPrefix)) {
        monthTotal += amt;
        monthCount++;
      }
    }
    return { todayTotal, todayCount, monthTotal, monthCount };
  }, [expenses, todayYmd, monthPrefix]);

  // All unique categories from presets + existing DB rows
  const allCategories = useMemo(() => {
    const set = new Set<string>(EXPENSE_CATEGORIES);
    expenses.forEach(e => {
      if (e.category?.trim()) set.add(e.category.trim());
    });
    return Array.from(set);
  }, [expenses]);

  // Filtered list
  const filteredExpenses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return expenses.filter(exp => {
      const ymd = toLocalYmd(exp.expense_date || exp.created_at || "");
      if (dateMode === "Today" && ymd !== todayYmd) return false;
      if (dateMode === "Yesterday" && ymd !== yesterdayYmd) return false;
      if (dateMode === "Week" && (ymd < weekStartYmd || ymd > todayYmd)) return false;
      if (dateMode === "Month" && !ymd.startsWith(monthPrefix)) return false;
      if (dateMode === "Custom" && ((customFrom && ymd < customFrom) || (customTo && ymd > customTo))) return false;

      if (selectedCategory !== "All" && exp.category !== selectedCategory) return false;

      if (q) {
        const hay = `${exp.category} ${exp.description || ""} ${exp.recorded_by_name || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [expenses, dateMode, todayYmd, yesterdayYmd, weekStartYmd, monthPrefix, customFrom, customTo, selectedCategory, searchQuery]);

  const filteredTotal = useMemo(
    () => filteredExpenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0),
    [filteredExpenses]
  );

  // Category Breakdown for filtered period
  const categoryBreakdown = useMemo(() => {
    const map = new Map<string, { category: string; total: number; count: number }>();
    for (const exp of filteredExpenses) {
      const cat = exp.category || "Other";
      const cur = map.get(cat) || { category: cat, total: 0, count: 0 };
      cur.total += Number(exp.amount) || 0;
      cur.count += 1;
      map.set(cat, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.total - a.total);
  }, [filteredExpenses]);

  const topCategory = categoryBreakdown[0] || null;

  const openAddModal = () => {
    setEditingExpense(null);
    setFormCategory(EXPENSE_CATEGORIES[0]);
    setCustomCategory("");
    setFormAmount("");
    setFormDate(DateUtils.getBusinessDate());
    setFormDescription("");
    setIsModalOpen(true);
  };

  const openEditModal = (exp: ExpenseRecord) => {
    setEditingExpense(exp);
    const inPresets = EXPENSE_CATEGORIES.includes(exp.category);
    if (inPresets) {
      setFormCategory(exp.category);
      setCustomCategory("");
    } else {
      setFormCategory("__CUSTOM__");
      setCustomCategory(exp.category);
    }
    setFormAmount(String(exp.amount || ""));
    setFormDate(toLocalYmd(exp.expense_date || exp.created_at || ""));
    setFormDescription(exp.description || "");
    setIsModalOpen(true);
  };

  const handleSaveExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    const finalCategory = (formCategory === "__CUSTOM__" ? customCategory : formCategory).trim();
    const amountVal = parseFloat(formAmount);

    if (!finalCategory) {
      toast.error("Validation", "Please select or enter an expense category.");
      return;
    }
    if (!Number.isFinite(amountVal) || amountVal <= 0) {
      toast.error("Validation", "Please enter a valid amount greater than 0.");
      return;
    }

    try {
      setIsSaving(true);
      const payload = {
        category: finalCategory,
        amount: amountVal,
        description: formDescription.trim() || null,
        expense_date: formDate || DateUtils.getBusinessDate()
      };

      if (editingExpense) {
        await expenseApi.update(editingExpense.id, payload);
        toast.success("Updated", `Expense updated (Rs. ${formatRs(amountVal)})`);
      } else {
        await expenseApi.create(payload);
        toast.success("Expense Added", `${finalCategory} — Rs. ${formatRs(amountVal)}`);
      }
      setIsModalOpen(false);
      await fetchExpenses();
    } catch (err: any) {
      toast.error("Error", err?.response?.data?.error || "Failed to save expense");
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteExpense = async (exp: ExpenseRecord) => {
    if (!window.confirm(`Delete "${exp.category} — Rs. ${formatRs(exp.amount)}"?`)) return;
    try {
      await expenseApi.delete(exp.id);
      toast.success("Deleted", "Expense entry removed");
      await fetchExpenses();
    } catch {
      toast.error("Error", "Failed to delete expense");
    }
  };

  const handleExportCsv = () => {
    const headers = ["Date", "Category", "Description", "Recorded By", "Amount (Rs.)"];
    const rows = filteredExpenses.map(e => [
      toLocalYmd(e.expense_date || e.created_at || ""),
      `"${String(e.category || "").replace(/"/g, '""')}"`,
      `"${String(e.description || "").replace(/"/g, '""')}"`,
      `"${String(e.recorded_by_name || "Staff").replace(/"/g, '""')}"`,
      Number(e.amount || 0).toFixed(0)
    ]);
    rows.push(["TOTAL", "", "", "", filteredTotal.toFixed(0)]);
    const csv = [headers.join(","), ...rows.map(r => r.join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Flame_Crust_Expenses_${dateMode}_${todayYmd}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handlePrintSheet = () => {
    const rowsHtml = filteredExpenses.map(e => `
      <tr>
        <td>${formatDisplayDate(e.expense_date || e.created_at || "")}</td>
        <td><b>${e.category}</b></td>
        <td>${e.description || "—"}</td>
        <td>${e.recorded_by_name || "Staff"}</td>
        <td style="text-align:right;font-weight:700;">Rs. ${formatRs(e.amount)}</td>
      </tr>
    `).join("");

    const breakdownHtml = categoryBreakdown.map(c => `
      <div style="display:flex;justify-content:space-between;padding:4px 0;border-bottom:1px dashed #ddd;">
        <span>${c.category} (${c.count})</span>
        <b>Rs. ${formatRs(c.total)}</b>
      </div>
    `).join("");

    const html = `<!DOCTYPE html>
<html>
<head>
  <title>Flame Crust - Expense Sheet</title>
  <style>
    body { font-family: Arial, sans-serif; padding: 24px; color: #111; }
    h1 { margin: 0 0 4px; font-size: 22px; }
    .sub { color: #555; font-size: 12px; margin-bottom: 18px; }
    table { width: 100%; border-collapse: collapse; margin-top: 12px; font-size: 12px; }
    th, td { border: 1px solid #ccc; padding: 8px; text-align: left; }
    th { background: #f4f4f5; text-transform: uppercase; font-size: 11px; }
    .total-row td { background: #fff7ed; font-weight: 900; font-size: 14px; }
    .summary { margin-top: 20px; max-width: 340px; font-size: 12px; }
  </style>
</head>
<body>
  <h1>Flame Crust — Expense Sheet</h1>
  <div class="sub">Period: <b>${dateMode}</b> | Category: <b>${selectedCategory}</b> | Entries: <b>${filteredExpenses.length}</b> | Printed: ${new Date().toLocaleString()}</div>
  <table>
    <thead>
      <tr>
        <th>Date</th>
        <th>Category</th>
        <th>Description / Details</th>
        <th>Recorded By</th>
        <th style="text-align:right;">Amount</th>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml || '<tr><td colspan="5" style="text-align:center;">No expenses in selected range</td></tr>'}
      <tr class="total-row">
        <td colspan="4" style="text-align:right;">TOTAL EXPENSES</td>
        <td style="text-align:right;">Rs. ${formatRs(filteredTotal)}</td>
      </tr>
    </tbody>
  </table>
  ${categoryBreakdown.length > 0 ? `<div class="summary"><h3 style="margin-bottom:6px;">Category Breakdown</h3>${breakdownHtml}</div>` : ""}
  <script>window.onload = function(){ window.print(); }</script>
</body>
</html>`;

    const win = window.open("", "_blank", "width=900,height=700");
    if (!win) {
      toast.error("Popup Blocked", "Please allow popups to print the expense sheet.");
      return;
    }
    win.document.write(html);
    win.document.close();
  };

  return (
    <div className="space-y-6 max-w-[1600px] mx-auto text-foreground pb-12">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 p-6 bg-card border border-border rounded-3xl shadow-sm">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-orange-500/15 text-orange-500 flex items-center justify-center shrink-0">
            <Receipt className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-2xl font-black tracking-tight">Expense Sheet</h1>
            <p className="text-xs font-semibold text-muted-foreground mt-0.5">
              Daily purchases, supplies &amp; branch expenses — completely separate from POS sales &amp; reports
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredExpenses.length === 0}
            className="px-4 py-2.5 rounded-xl bg-secondary hover:bg-secondary/80 border border-border text-xs font-black flex items-center gap-2 transition-colors disabled:opacity-40"
          >
            <Download className="w-4 h-4" /> Export CSV
          </button>
          <button
            type="button"
            onClick={handlePrintSheet}
            disabled={filteredExpenses.length === 0}
            className="px-4 py-2.5 rounded-xl bg-secondary hover:bg-secondary/80 border border-border text-xs font-black flex items-center gap-2 transition-colors disabled:opacity-40"
          >
            <Printer className="w-4 h-4" /> Print Sheet
          </button>
          <button
            type="button"
            onClick={openAddModal}
            className="px-5 py-2.5 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-black uppercase tracking-wider shadow-lg shadow-orange-500/20 flex items-center gap-2 transition-all active:scale-95"
          >
            <Plus className="w-4 h-4" /> Add Expense
          </button>
        </div>
      </div>

      {/* Top KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 bg-card border border-border rounded-3xl shadow-sm flex items-start justify-between">
          <div>
            <span className="text-[10px] font-black uppercase tracking-wider text-muted-foreground">Today&apos;s Expenses</span>
            <h3 className="text-2xl font-black text-foreground mt-2">Rs. {formatRs(globalStats.todayTotal)}</h3>
            <p className="text-[11px] font-bold text-muted-foreground mt-1">{globalStats.todayCount} entries today</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-orange-500/15 text-orange-500 flex items-center justify-center">
            <Coins className="w-5 h-5" />
          </div>
        </div>

        <div className="p-5 bg-card border border-border rounded-3xl shadow-sm flex items-start justify-between">
          <div>
            <span className="text-[10px] font-black uppercase tracking-wider text-muted-foreground">This Month</span>
            <h3 className="text-2xl font-black text-foreground mt-2">Rs. {formatRs(globalStats.monthTotal)}</h3>
            <p className="text-[11px] font-bold text-muted-foreground mt-1">{globalStats.monthCount} entries this month</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-blue-500/15 text-blue-500 flex items-center justify-center">
            <Calendar className="w-5 h-5" />
          </div>
        </div>

        <div className="p-5 bg-card border border-border rounded-3xl shadow-sm flex items-start justify-between">
          <div>
            <span className="text-[10px] font-black uppercase tracking-wider text-muted-foreground">Selected Period Total</span>
            <h3 className="text-2xl font-black text-primary mt-2">Rs. {formatRs(filteredTotal)}</h3>
            <p className="text-[11px] font-bold text-muted-foreground mt-1">{filteredExpenses.length} matching entries</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center">
            <TrendingUp className="w-5 h-5" />
          </div>
        </div>

        <div className="p-5 bg-card border border-border rounded-3xl shadow-sm flex items-start justify-between">
          <div className="min-w-0 pr-2">
            <span className="text-[10px] font-black uppercase tracking-wider text-muted-foreground">Top Category</span>
            <h3 className="text-lg font-black text-foreground mt-2 truncate">
              {topCategory ? topCategory.category : "—"}
            </h3>
            <p className="text-[11px] font-bold text-muted-foreground mt-1">
              {topCategory ? `Rs. ${formatRs(topCategory.total)} (${topCategory.count}x)` : "No data in filter"}
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-purple-500/15 text-purple-500 flex items-center justify-center shrink-0">
            <Layers className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="p-4 bg-card border border-border rounded-3xl shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(["Today", "Yesterday", "Week", "Month", "All", "Custom"] as DateFilterMode[]).map(mode => (
            <button
              key={mode}
              type="button"
              onClick={() => setDateMode(mode)}
              className={`px-3.5 py-2 rounded-xl text-xs font-black transition-all ${
                dateMode === mode
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "bg-secondary/70 text-muted-foreground hover:text-foreground hover:bg-secondary"
              }`}
            >
              {mode === "Week" ? "Last 7 Days" : mode === "Month" ? "This Month" : mode}
            </button>
          ))}
          {dateMode === "Custom" && (
            <div className="flex items-center gap-2 ml-1">
              <input
                type="date"
                value={customFrom}
                onChange={e => setCustomFrom(e.target.value)}
                className="h-9 px-2.5 rounded-xl bg-secondary border border-border text-xs font-bold"
              />
              <span className="text-xs font-bold text-muted-foreground">to</span>
              <input
                type="date"
                value={customTo}
                onChange={e => setCustomTo(e.target.value)}
                className="h-9 px-2.5 rounded-xl bg-secondary border border-border text-xs font-bold"
              />
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={selectedCategory}
            onChange={e => setSelectedCategory(e.target.value)}
            className="h-10 px-3 rounded-xl bg-secondary border border-border text-xs font-bold outline-none focus:border-primary"
          >
            <option value="All">All Categories</option>
            {allCategories.map(cat => (
              <option key={cat} value={cat}>{cat}</option>
            ))}
          </select>

          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <input
              type="text"
              placeholder="Search item, note, category..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="w-full h-10 pl-9 pr-4 rounded-xl bg-secondary border border-border text-xs font-semibold outline-none focus:border-primary"
            />
          </div>
        </div>
      </div>

      {/* Main Content: Sheet Table + Category Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Expense Sheet Table */}
        <div className="lg:col-span-8 bg-card border border-border rounded-3xl shadow-sm overflow-hidden">
          <div className="p-5 border-b border-border flex items-center justify-between">
            <div>
              <h2 className="text-sm font-black uppercase tracking-wider">Expense Entries</h2>
              <p className="text-[11px] font-semibold text-muted-foreground mt-0.5">
                Showing {filteredExpenses.length} record{filteredExpenses.length === 1 ? "" : "s"}
              </p>
            </div>
            <div className="text-right">
              <span className="text-[10px] font-black uppercase text-muted-foreground block">Sheet Total</span>
              <span className="text-lg font-black text-orange-500">Rs. {formatRs(filteredTotal)}</span>
            </div>
          </div>

          {isLoading ? (
            <div className="p-16 flex items-center justify-center">
              <Loader2 className="w-8 h-8 animate-spin text-primary" />
            </div>
          ) : filteredExpenses.length === 0 ? (
            <div className="p-14 text-center space-y-3">
              <Receipt className="w-10 h-10 text-muted-foreground/40 mx-auto" />
              <p className="text-sm font-bold text-muted-foreground">No expenses recorded for this period.</p>
              <button
                type="button"
                onClick={openAddModal}
                className="px-4 py-2 rounded-xl bg-orange-500/15 text-orange-500 text-xs font-black hover:bg-orange-500 hover:text-white transition-colors"
              >
                + Add First Expense
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-secondary/50 text-[10px] uppercase font-black text-muted-foreground border-b border-border">
                  <tr>
                    <th className="py-3.5 px-4">Date</th>
                    <th className="py-3.5 px-4">Category</th>
                    <th className="py-3.5 px-4">Description / Item Details</th>
                    <th className="py-3.5 px-4">Added By</th>
                    <th className="py-3.5 px-4 text-right">Amount</th>
                    <th className="py-3.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {filteredExpenses.map(exp => (
                    <tr key={exp.id} className="hover:bg-secondary/30 transition-colors group">
                      <td className="py-3.5 px-4 font-bold whitespace-nowrap text-muted-foreground">
                        {formatDisplayDate(exp.expense_date || exp.created_at || "")}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span className="px-2.5 py-1 rounded-lg bg-orange-500/10 text-orange-600 dark:text-orange-400 border border-orange-500/20 font-black text-[11px]">
                          {exp.category}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 font-semibold text-foreground max-w-xs">
                        {exp.description || <span className="text-muted-foreground italic">No note</span>}
                      </td>
                      <td className="py-3.5 px-4 font-bold text-muted-foreground whitespace-nowrap">
                        {exp.recorded_by_name || "Staff"}
                      </td>
                      <td className="py-3.5 px-4 text-right font-black text-sm text-foreground whitespace-nowrap">
                        Rs. {formatRs(exp.amount)}
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditModal(exp)}
                            className="p-1.5 rounded-lg bg-secondary hover:bg-primary/15 hover:text-primary transition-colors"
                            title="Edit Expense"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteExpense(exp)}
                            className="p-1.5 rounded-lg bg-destructive/10 text-destructive hover:bg-destructive hover:text-white transition-colors"
                            title="Delete Expense"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="bg-secondary/60 border-t-2 border-border">
                  <tr>
                    <td colSpan={4} className="py-3.5 px-4 text-right text-xs font-black uppercase tracking-wider">
                      Total ({filteredExpenses.length} items)
                    </td>
                    <td className="py-3.5 px-4 text-right text-base font-black text-orange-500 whitespace-nowrap">
                      Rs. {formatRs(filteredTotal)}
                    </td>
                    <td />
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </div>

        {/* Category Breakdown Panel */}
        <div className="lg:col-span-4 bg-card border border-border rounded-3xl shadow-sm p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-black uppercase tracking-wider">Category Breakdown</h2>
              <p className="text-[11px] font-semibold text-muted-foreground mt-0.5">Where money was spent</p>
            </div>
            <span className="text-xs font-black text-muted-foreground">{categoryBreakdown.length} cats</span>
          </div>

          {categoryBreakdown.length === 0 ? (
            <p className="text-xs font-semibold text-muted-foreground py-8 text-center">
              Add expenses to see category-wise breakdown.
            </p>
          ) : (
            <div className="space-y-3">
              {categoryBreakdown.map(item => {
                const pct = filteredTotal > 0 ? Math.round((item.total / filteredTotal) * 100) : 0;
                return (
                  <button
                    key={item.category}
                    type="button"
                    onClick={() => setSelectedCategory(selectedCategory === item.category ? "All" : item.category)}
                    className={`w-full text-left p-3 rounded-2xl border transition-all ${
                      selectedCategory === item.category
                        ? "bg-orange-500/10 border-orange-500"
                        : "bg-secondary/40 border-border/60 hover:border-border"
                    }`}
                  >
                    <div className="flex justify-between items-center text-xs font-black mb-1.5">
                      <span className="truncate pr-2">{item.category}</span>
                      <span className="shrink-0">Rs. {formatRs(item.total)}</span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-secondary overflow-hidden">
                      <div
                        className="h-full rounded-full bg-orange-500 transition-all"
                        style={{ width: `${Math.max(4, pct)}%` }}
                      />
                    </div>
                    <div className="flex justify-between text-[10px] font-bold text-muted-foreground mt-1">
                      <span>{item.count} {item.count === 1 ? "entry" : "entries"}</span>
                      <span>{pct}%</span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Add / Edit Expense Modal */}
      <AnimatePresence>
        {isModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 12 }}
              className="w-full max-w-lg bg-card border border-border rounded-3xl shadow-2xl overflow-hidden"
            >
              <div className="p-5 bg-secondary/40 border-b border-border flex items-center justify-between">
                <div>
                  <h2 className="text-lg font-black">{editingExpense ? "Edit Expense" : "Add New Expense"}</h2>
                  <p className="text-xs font-medium text-muted-foreground">
                    Record supplies, bills, or new item purchases
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="p-2 rounded-full hover:bg-secondary transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleSaveExpense} className="p-6 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-black uppercase tracking-wider text-muted-foreground">Category *</label>
                    <select
                      value={formCategory}
                      onChange={e => setFormCategory(e.target.value)}
                      className="w-full h-11 px-3 rounded-xl bg-secondary border border-border text-xs font-bold outline-none focus:border-orange-500"
                    >
                      {EXPENSE_CATEGORIES.map(cat => (
                        <option key={cat} value={cat}>{cat}</option>
                      ))}
                      <option value="__CUSTOM__">+ Custom Category...</option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-black uppercase tracking-wider text-muted-foreground">Date *</label>
                    <input
                      type="date"
                      required
                      value={formDate}
                      onChange={e => setFormDate(e.target.value)}
                      className="w-full h-11 px-3 rounded-xl bg-secondary border border-border text-xs font-bold outline-none focus:border-orange-500"
                    />
                  </div>
                </div>

                {formCategory === "__CUSTOM__" && (
                  <div className="space-y-1.5">
                    <label className="text-xs font-black uppercase tracking-wider text-muted-foreground">Custom Category Name *</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Generator Diesel"
                      value={customCategory}
                      onChange={e => setCustomCategory(e.target.value)}
                      className="w-full h-11 px-3 rounded-xl bg-secondary border border-border text-sm font-bold outline-none focus:border-orange-500"
                    />
                  </div>
                )}

                <div className="space-y-1.5">
                  <label className="text-xs font-black uppercase tracking-wider text-muted-foreground">Amount (Rs.) *</label>
                  <div className="relative">
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-black text-muted-foreground">Rs.</span>
                    <input
                      type="number"
                      min="1"
                      step="1"
                      required
                      autoFocus
                      placeholder="0"
                      value={formAmount}
                      onChange={e => setFormAmount(e.target.value)}
                      className="w-full h-12 pl-11 pr-4 rounded-xl bg-secondary border border-border text-lg font-black outline-none focus:border-orange-500"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-black uppercase tracking-wider text-muted-foreground">Description / Item Details</label>
                  <textarea
                    rows={3}
                    placeholder="e.g. 20 kg Chicken mangwaya, 200 Pizza boxes, Gas cylinder refill..."
                    value={formDescription}
                    onChange={e => setFormDescription(e.target.value)}
                    className="w-full p-3 rounded-xl bg-secondary border border-border text-sm font-semibold outline-none focus:border-orange-500 resize-none"
                  />
                </div>

                <div className="flex justify-end gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setIsModalOpen(false)}
                    className="px-5 py-2.5 rounded-xl font-bold text-sm text-muted-foreground hover:bg-secondary transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSaving}
                    className="px-6 py-2.5 rounded-xl bg-orange-500 hover:bg-orange-600 text-white font-black text-sm flex items-center gap-2 shadow-lg shadow-orange-500/20 disabled:opacity-60"
                  >
                    {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                    {editingExpense ? "Update Expense" : "Save Expense"}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
