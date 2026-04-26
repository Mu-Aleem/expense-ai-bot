// Tool implementations — the "real work" behind each tool the agent can call.
// Storage: two local JSON files (expenses.json, budgets.json) for simplicity.

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const EXPENSES_FILE = path.join(__dirname, "expenses.json");
const BUDGETS_FILE = path.join(__dirname, "budgets.json");

if (!fs.existsSync(EXPENSES_FILE)) fs.writeFileSync(EXPENSES_FILE, "[]");
if (!fs.existsSync(BUDGETS_FILE)) fs.writeFileSync(BUDGETS_FILE, "{}");

const DEFAULT_CURRENCY = (process.env.DEFAULT_CURRENCY || "PKR").toUpperCase();

// ---- Storage helpers ----
function readExpenses() {
  return JSON.parse(fs.readFileSync(EXPENSES_FILE, "utf8"));
}
function writeExpenses(data) {
  fs.writeFileSync(EXPENSES_FILE, JSON.stringify(data, null, 2));
}
function readBudgets() {
  return JSON.parse(fs.readFileSync(BUDGETS_FILE, "utf8"));
}
function writeBudgets(data) {
  fs.writeFileSync(BUDGETS_FILE, JSON.stringify(data, null, 2));
}

// ---- Date helpers ----
function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

function getPeriodRange(period) {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();
  const d = now.getDate();
  const pad = (n) => String(n).padStart(2, "0");

  switch (period) {
    case "today":
      return { from: `${y}-${pad(m + 1)}-${pad(d)}`, to: `${y}-${pad(m + 1)}-${pad(d)}` };
    case "this_week": {
      // ISO week: Monday start
      const dow = now.getDay() || 7; // Sun=0 → 7
      const monday = new Date(now);
      monday.setDate(d - dow + 1);
      return { from: monday.toISOString().slice(0, 10), to: null };
    }
    case "this_month":
      return { from: `${y}-${pad(m + 1)}-01`, to: null };
    case "this_year":
      return { from: `${y}-01-01`, to: null };
    case "all":
    default:
      return { from: null, to: null };
  }
}

function filterExpenses(expenses, { category, date_from, date_to, min_amount, max_amount, search } = {}) {
  return expenses.filter((e) => {
    if (category && e.category.toLowerCase() !== String(category).toLowerCase()) return false;
    if (date_from && e.date < date_from) return false;
    if (date_to && e.date > date_to) return false;
    if (min_amount != null && e.amount < Number(min_amount)) return false;
    if (max_amount != null && e.amount > Number(max_amount)) return false;
    if (search) {
      const k = String(search).toLowerCase();
      const inDesc = (e.description || "").toLowerCase().includes(k);
      const inCat = e.category.toLowerCase().includes(k);
      if (!inDesc && !inCat) return false;
    }
    return true;
  });
}

// ---- Tool implementations ----
const toolFunctions = {
  // --- ADD EXPENSE ---
  add_expense: async ({ amount, category, description, date, currency }) => {
    const num = Number(amount);
    if (!isFinite(num) || num <= 0) {
      return { error: `Amount must be a positive number (got "${amount}")` };
    }
    if (!category || typeof category !== "string") {
      return { error: "Category is required" };
    }
    if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return { error: `Date must be YYYY-MM-DD format (got "${date}")` };
    }

    const expenses = readExpenses();
    const expense = {
      id: crypto.randomUUID(),
      amount: num,
      currency: (currency || DEFAULT_CURRENCY).toUpperCase(),
      category: String(category).toLowerCase().trim(),
      description: description || null,
      date: date || todayISO(),
      created_at: new Date().toISOString(),
    };
    expenses.push(expense);
    writeExpenses(expenses);
    return {
      success: true,
      message: `Added ${expense.currency} ${expense.amount} for ${expense.category}`,
      expense,
    };
  },

  // --- LIST EXPENSES ---
  list_expenses: async (input = {}) => {
    const expenses = readExpenses();
    const filtered = filterExpenses(expenses, input).sort(
      (a, b) =>
        b.date.localeCompare(a.date) || b.created_at.localeCompare(a.created_at)
    );
    const limit = Math.max(1, Math.min(Number(input.limit) || 20, 100));
    return { count: filtered.length, returned: Math.min(filtered.length, limit), expenses: filtered.slice(0, limit) };
  },

  // --- UPDATE EXPENSE ---
  update_expense: async ({ id, ...updates }) => {
    if (!id) return { error: "Expense id is required" };
    const expenses = readExpenses();
    const idx = expenses.findIndex((e) => e.id === id);
    if (idx < 0) return { error: `Expense ${id} not found` };

    const updated = { ...expenses[idx] };

    if (updates.amount !== undefined) {
      const num = Number(updates.amount);
      if (!isFinite(num) || num <= 0) return { error: "Amount must be a positive number" };
      updated.amount = num;
    }
    if (updates.category !== undefined) {
      updated.category = String(updates.category).toLowerCase().trim();
    }
    if (updates.description !== undefined) {
      updated.description = updates.description;
    }
    if (updates.date !== undefined) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(updates.date)) {
        return { error: `Date must be YYYY-MM-DD format` };
      }
      updated.date = updates.date;
    }
    if (updates.currency !== undefined) {
      updated.currency = String(updates.currency).toUpperCase();
    }

    expenses[idx] = updated;
    writeExpenses(expenses);
    return { success: true, expense: updated };
  },

  // --- DELETE EXPENSE ---
  delete_expense: async ({ id }) => {
    if (!id) return { error: "Expense id is required" };
    const expenses = readExpenses();
    const idx = expenses.findIndex((e) => e.id === id);
    if (idx < 0) return { error: `Expense ${id} not found` };
    const [removed] = expenses.splice(idx, 1);
    writeExpenses(expenses);
    return {
      success: true,
      message: `Deleted ${removed.currency} ${removed.amount} for ${removed.category}`,
      deleted: removed,
    };
  },

  // --- GET SUMMARY ---
  get_summary: async ({ period = "this_month", category } = {}) => {
    const expenses = readExpenses();
    const range = getPeriodRange(period);
    const filtered = filterExpenses(expenses, {
      category,
      date_from: range.from,
      date_to: range.to,
    });

    const total = filtered.reduce((sum, e) => sum + e.amount, 0);

    const byCategory = {};
    const byCurrency = {};
    for (const e of filtered) {
      byCategory[e.category] = (byCategory[e.category] || 0) + e.amount;
      byCurrency[e.currency] = (byCurrency[e.currency] || 0) + e.amount;
    }

    return {
      period,
      ...(category ? { category } : {}),
      total: Number(total.toFixed(2)),
      count: filtered.length,
      by_category: Object.entries(byCategory)
        .sort((a, b) => b[1] - a[1])
        .map(([cat, amt]) => ({ category: cat, amount: Number(amt.toFixed(2)) })),
      by_currency: Object.fromEntries(
        Object.entries(byCurrency).map(([c, a]) => [c, Number(a.toFixed(2))])
      ),
    };
  },

  // --- SET BUDGET ---
  set_budget: async ({ category, monthly_limit, currency }) => {
    if (!category) return { error: "Category is required" };
    const num = Number(monthly_limit);
    if (!isFinite(num) || num <= 0) {
      return { error: "monthly_limit must be a positive number" };
    }

    const budgets = readBudgets();
    const cat = String(category).toLowerCase().trim();
    budgets[cat] = {
      monthly_limit: num,
      currency: (currency || DEFAULT_CURRENCY).toUpperCase(),
      updated_at: new Date().toISOString(),
    };
    writeBudgets(budgets);
    return {
      success: true,
      message: `Set monthly budget for ${cat}: ${budgets[cat].currency} ${num}`,
      budget: { category: cat, ...budgets[cat] },
    };
  },

  // --- GET BUDGETS ---
  get_budgets: async () => {
    const budgets = readBudgets();
    const list = Object.entries(budgets).map(([category, b]) => ({ category, ...b }));
    return { count: list.length, budgets: list };
  },

  // --- CHECK BUDGET ---
  check_budget: async ({ category } = {}) => {
    const budgets = readBudgets();
    const expenses = readExpenses();
    const range = getPeriodRange("this_month");

    function spentFor(cat) {
      const items = filterExpenses(expenses, {
        category: cat === "overall" ? undefined : cat,
        date_from: range.from,
      });
      return items.reduce((s, e) => s + e.amount, 0);
    }

    function buildRow(cat, b) {
      const spent = spentFor(cat);
      const remaining = b.monthly_limit - spent;
      return {
        category: cat,
        currency: b.currency,
        budget: b.monthly_limit,
        spent: Number(spent.toFixed(2)),
        remaining: Number(remaining.toFixed(2)),
        percent_used: Math.round((spent / b.monthly_limit) * 100),
        over_budget: spent > b.monthly_limit,
      };
    }

    if (category) {
      const cat = String(category).toLowerCase().trim();
      const b = budgets[cat];
      if (!b) return { error: `No budget set for "${cat}"` };
      return buildRow(cat, b);
    }

    const results = Object.entries(budgets).map(([cat, b]) => buildRow(cat, b));
    return {
      period: "this_month",
      count: results.length,
      budgets: results,
      overruns: results.filter((r) => r.over_budget),
    };
  },

  // --- DELETE BUDGET ---
  delete_budget: async ({ category }) => {
    if (!category) return { error: "Category is required" };
    const budgets = readBudgets();
    const cat = String(category).toLowerCase().trim();
    if (!budgets[cat]) return { error: `No budget set for "${cat}"` };
    delete budgets[cat];
    writeBudgets(budgets);
    return { success: true, message: `Removed budget for ${cat}` };
  },

  // --- EXPORT CSV ---
  export_csv: async ({ filename } = {}) => {
    const expenses = readExpenses();
    if (expenses.length === 0) return { error: "No expenses to export" };

    const safeName =
      (filename && String(filename).replace(/[^a-z0-9._-]/gi, "_")) ||
      `expenses-${todayISO()}.csv`;
    const filepath = path.join(__dirname, safeName);

    const headers = ["id", "date", "amount", "currency", "category", "description"];
    const escape = (v) => {
      const s = String(v ?? "");
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const csv = [
      headers.join(","),
      ...expenses.map((e) => headers.map((h) => escape(e[h])).join(",")),
    ].join("\n");

    fs.writeFileSync(filepath, csv);
    return {
      success: true,
      filename: safeName,
      path: filepath,
      count: expenses.length,
    };
  },

  // --- CURRENT DATETIME ---
  get_current_datetime: async () => {
    const now = new Date();
    return {
      date: now.toLocaleDateString("en-US", {
        weekday: "long",
        year: "numeric",
        month: "long",
        day: "numeric",
      }),
      time: now.toLocaleTimeString("en-US"),
      iso_date: todayISO(),
      iso: now.toISOString(),
    };
  },
};

// ---- Public executor ----
export async function executeTool(name, input) {
  const fn = toolFunctions[name];
  if (!fn) return JSON.stringify({ error: `Unknown tool: ${name}` });
  try {
    const result = await fn(input || {});
    return JSON.stringify(result);
  } catch (err) {
    return JSON.stringify({ error: `Tool "${name}" failed: ${err.message}` });
  }
}
