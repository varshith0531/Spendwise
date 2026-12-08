const express = require("express");
const helmet = require("helmet");
const fs = require("node:fs");
const path = require("node:path");

const app = express();
const port = Number(process.env.PORT || 3001);
const host = process.env.HOST || "127.0.0.1";
const dataDirectory = path.join(__dirname, "data");
const databasePath = process.env.DATABASE_PATH || path.join(dataDirectory, "expense-tracker.sqlite");
const usesTurso = Boolean(process.env.TURSO_DATABASE_URL && process.env.TURSO_AUTH_TOKEN);
const schemaStatements = [
  "CREATE TABLE IF NOT EXISTS expenses (" +
    "id INTEGER PRIMARY KEY AUTOINCREMENT, " +
    "title TEXT NOT NULL, " +
    "amount_cents INTEGER NOT NULL CHECK (amount_cents > 0), " +
    "category TEXT NOT NULL, " +
    "payment_method TEXT NOT NULL, " +
    "notes TEXT NOT NULL DEFAULT '', " +
    "occurred_at TEXT NOT NULL, " +
    "created_at TEXT NOT NULL" +
  ")",
  "CREATE INDEX IF NOT EXISTS expenses_occurred_at_idx ON expenses (occurred_at)",
  "CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)",
];
let sqliteDatabase = null;
let tursoDatabase = null;

const categories = [
  { name: "Food & dining", color: "#f1a47c" },
  { name: "Transport", color: "#79a8e5" },
  { name: "Shopping", color: "#ae91df" },
  { name: "Bills", color: "#6ec5b3" },
  { name: "Health", color: "#e87e95" },
  { name: "Entertainment", color: "#e6bd62" },
  { name: "Travel", color: "#5fc1cf" },
  { name: "Other", color: "#9aa5b8" },
];

const paymentMethods = ["UPI", "Card", "Cash", "Bank transfer"];
const validCategoryNames = new Set(categories.map((category) => category.name));

function localDateString(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return year + "-" + month + "-" + day;
}

function currentMonthKey() {
  return localDateString(new Date()).slice(0, 7);
}

function shiftMonth(monthKey, amount) {
  const parts = monthKey.split("-").map(Number);
  const date = new Date(parts[0], parts[1] - 1 + amount, 1);
  return localDateString(date).slice(0, 7);
}

function parseMonth(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}$/.test(value)) return null;
  const monthNumber = Number(value.slice(5, 7));
  return monthNumber >= 1 && monthNumber <= 12 ? value : null;
}

function isValidDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value + "T00:00:00.000Z");
  return !Number.isNaN(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value;
}

function normalizeRow(row) {
  return Object.fromEntries(Object.entries(row).map(([key, value]) => [key, typeof value === "bigint" ? Number(value) : value]));
}

async function queryRows(sql, values = []) {
  if (usesTurso) {
    const result = await tursoDatabase.execute({ sql, args: values });
    return result.rows.map(normalizeRow);
  }
  return sqliteDatabase.prepare(sql).all(...values);
}

async function queryRow(sql, values = []) {
  if (usesTurso) {
    const result = await tursoDatabase.execute({ sql, args: values });
    return result.rows[0] ? normalizeRow(result.rows[0]) : undefined;
  }
  return sqliteDatabase.prepare(sql).get(...values);
}

async function runQuery(sql, values = []) {
  if (usesTurso) {
    const result = await tursoDatabase.execute({ sql, args: values });
    return {
      changes: Number(result.rowsAffected || 0),
      lastInsertRowid: Number(result.lastInsertRowid || 0),
    };
  }
  return sqliteDatabase.prepare(sql).run(...values);
}

async function initializeDatabase() {
  if (process.env.VERCEL && !usesTurso) {
    throw new Error("Set TURSO_DATABASE_URL and TURSO_AUTH_TOKEN before deploying Spendwise to Vercel.");
  }

  if (usesTurso) {
    const { createClient } = await import("@libsql/client/web");
    tursoDatabase = createClient({
      url: process.env.TURSO_DATABASE_URL,
      authToken: process.env.TURSO_AUTH_TOKEN,
    });
    for (const statement of schemaStatements) await tursoDatabase.execute(statement);
  } else {
    const Database = require("better-sqlite3");
    fs.mkdirSync(path.dirname(databasePath), { recursive: true });
    sqliteDatabase = new Database(databasePath);
    sqliteDatabase.pragma("journal_mode = WAL");
    sqliteDatabase.exec(schemaStatements.join(";"));
  }

  await seedDatabase();
}

async function seedDatabase() {
  const count = Number((await queryRow("SELECT COUNT(*) AS count FROM expenses")).count);
  if (count > 0) return;

  const today = new Date();
  const dateAgo = (days) => {
    const date = new Date(today);
    date.setDate(date.getDate() - days);
    return localDateString(date);
  };
  const rows = [
    ["Weekly groceries", 684000, "Food & dining", "UPI", "Fresh produce and pantry staples", dateAgo(0)],
    ["Coffee with Maya", 62000, "Food & dining", "Card", "Catch-up at the corner cafe", dateAgo(1)],
    ["Metro recharge", 150000, "Transport", "UPI", "Monthly commute pass", dateAgo(2)],
    ["Wireless earbuds", 459900, "Shopping", "Card", "Replacement pair", dateAgo(3)],
    ["Electricity bill", 273000, "Bills", "Bank transfer", "November statement", dateAgo(5)],
    ["Yoga class", 85000, "Health", "UPI", "Drop-in session", dateAgo(7)],
    ["Movie night", 110000, "Entertainment", "Card", "Two tickets and snacks", dateAgo(10)],
    ["Dinner with friends", 248000, "Food & dining", "Card", "Shared table at Olive", dateAgo(14)],
    ["Weekend train", 186000, "Travel", "UPI", "Round trip to Mysuru", dateAgo(24)],
    ["Bookshop", 128000, "Shopping", "Cash", "A book for the commute", dateAgo(35)],
  ];

  const insert =
    "INSERT INTO expenses (title, amount_cents, category, payment_method, notes, occurred_at, created_at) " +
    "VALUES (?, ?, ?, ?, ?, ?, ?)";
  for (const row of rows) await runQuery(insert, [...row, new Date().toISOString()]);
  await runQuery("INSERT OR IGNORE INTO settings (key, value) VALUES ('monthly_budget_cents', '3000000')");
}

const databaseReady = initializeDatabase();

app.disable("x-powered-by");
app.use(helmet());
app.use(express.json({ limit: "32kb" }));
app.use(async (_request, _response, next) => {
  try {
    await databaseReady;
    next();
  } catch (error) {
    next(error);
  }
});

app.get("/api/health", (_request, response) => {
  response.json({ status: "ok" });
});

app.get("/api/categories", (_request, response) => {
  response.json({ categories, paymentMethods });
});

app.get("/api/summary", async (request, response) => {
  const month = parseMonth(request.query.month) || currentMonthKey();
  const spent = Number((await queryRow("SELECT COALESCE(SUM(amount_cents), 0) AS total FROM expenses WHERE substr(occurred_at, 1, 7) = ?", [month])).total);
  const previousMonth = shiftMonth(month, -1);
  const previousSpent = Number((await queryRow("SELECT COALESCE(SUM(amount_cents), 0) AS total FROM expenses WHERE substr(occurred_at, 1, 7) = ?", [previousMonth])).total);
  const transactionCount = Number((await queryRow("SELECT COUNT(*) AS count FROM expenses WHERE substr(occurred_at, 1, 7) = ?", [month])).count);
  const categoryBreakdown = (await queryRows(
    "SELECT category, SUM(amount_cents) AS amountCents FROM expenses " +
      "WHERE substr(occurred_at, 1, 7) = ? GROUP BY category ORDER BY amountCents DESC",
    [month]
  ))
    .map((row) => ({
      category: row.category,
      amountCents: row.amountCents,
      color: categories.find((category) => category.name === row.category)?.color || "#9aa5b8",
    }));
  const trend = await Promise.all(
    Array.from({ length: 6 }, (_value, index) => shiftMonth(month, index - 5)).map(async (monthKey) => ({
      month: monthKey,
      spentCents: Number((await queryRow("SELECT COALESCE(SUM(amount_cents), 0) AS total FROM expenses WHERE substr(occurred_at, 1, 7) = ?", [monthKey])).total),
    }))
  );
  const budget = await queryRow("SELECT value FROM settings WHERE key = 'monthly_budget_cents'");
  const budgetCents = Number(budget?.value || 3000000);

  response.json({
    month,
    spentCents: spent,
    previousSpentCents: previousSpent,
    budgetCents,
    remainingCents: Math.max(0, budgetCents - spent),
    overBudgetCents: Math.max(0, spent - budgetCents),
    transactionCount,
    categoryBreakdown,
    trend,
  });
});

app.get("/api/expenses", async (request, response) => {
  const month = parseMonth(request.query.month) || currentMonthKey();
  const query = typeof request.query.q === "string" ? request.query.q.trim().slice(0, 80) : "";
  const category = typeof request.query.category === "string" ? request.query.category : "";
  const conditions = ["substr(occurred_at, 1, 7) = ?"];
  const values = [month];

  if (category && category !== "all" && validCategoryNames.has(category)) {
    conditions.push("category = ?");
    values.push(category);
  }
  if (query) {
    conditions.push("(title LIKE ? OR notes LIKE ?)");
    values.push("%" + query + "%", "%" + query + "%");
  }

  const rows = await queryRows(
    "SELECT id, title, amount_cents AS amountCents, category, payment_method AS paymentMethod, " +
      "notes, occurred_at AS date FROM expenses WHERE " +
      conditions.join(" AND ") +
      " ORDER BY occurred_at DESC, id DESC LIMIT 250",
    values
  );
  response.json({ expenses: rows });
});

app.post("/api/expenses", async (request, response) => {
  const body = request.body || {};
  const title = typeof body.title === "string" ? body.title.trim().slice(0, 80) : "";
  const amount = Number(body.amount);
  const category = typeof body.category === "string" ? body.category : "";
  const date = typeof body.date === "string" ? body.date : "";
  const paymentMethod = typeof body.paymentMethod === "string" ? body.paymentMethod : "";
  const notes = typeof body.notes === "string" ? body.notes.trim().slice(0, 240) : "";

  if (!title) return response.status(400).json({ error: "Add a short description for this expense." });
  if (!Number.isFinite(amount) || amount <= 0 || amount > 10000000) {
    return response.status(400).json({ error: "Enter an amount greater than zero." });
  }
  if (!validCategoryNames.has(category)) {
    return response.status(400).json({ error: "Choose a valid expense category." });
  }
  if (!isValidDate(date)) return response.status(400).json({ error: "Choose a valid expense date." });
  if (!paymentMethods.includes(paymentMethod)) {
    return response.status(400).json({ error: "Choose a valid payment method." });
  }

  const result = await runQuery(
    "INSERT INTO expenses (title, amount_cents, category, payment_method, notes, occurred_at, created_at) " +
      "VALUES (?, ?, ?, ?, ?, ?, ?)",
    [title, Math.round(amount * 100), category, paymentMethod, notes, date, new Date().toISOString()]
  );

  response.status(201).json({
    expense: await queryRow(
      "SELECT id, title, amount_cents AS amountCents, category, payment_method AS paymentMethod, " +
        "notes, occurred_at AS date FROM expenses WHERE id = ?",
      [result.lastInsertRowid]
    ),
  });
});

app.delete("/api/expenses/:id", async (request, response) => {
  const id = Number(request.params.id);
  if (!Number.isSafeInteger(id) || id <= 0) return response.status(400).json({ error: "Invalid expense id." });
  const result = await runQuery("DELETE FROM expenses WHERE id = ?", [id]);
  if (result.changes === 0) return response.status(404).json({ error: "Expense not found." });
  response.status(204).end();
});

app.put("/api/settings/budget", async (request, response) => {
  const amount = Number(request.body?.amount);
  if (!Number.isFinite(amount) || amount < 0 || amount > 10000000) {
    return response.status(400).json({ error: "Enter a valid monthly budget." });
  }
  const budgetCents = Math.round(amount * 100);
  await runQuery(
    "INSERT INTO settings (key, value) VALUES ('monthly_budget_cents', ?) " +
      "ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    [String(budgetCents)]
  );
  response.json({ budgetCents });
});

function csvCell(value) {
  let text = String(value ?? "");
  if (/^[=+\-@]/.test(text)) text = "'" + text;
  return '"' + text.replace(/"/g, '""') + '"';
}

app.get("/api/export.csv", async (request, response) => {
  const month = parseMonth(request.query.month) || currentMonthKey();
  const rows = await queryRows(
    "SELECT title, amount_cents, category, payment_method, notes, occurred_at FROM expenses " +
      "WHERE substr(occurred_at, 1, 7) = ? ORDER BY occurred_at DESC, id DESC",
    [month]
  );
  const lines = [
    ["Description", "Amount (INR)", "Category", "Payment method", "Notes", "Date"].map(csvCell).join(","),
    ...rows.map((row) =>
      [
        row.title,
        (row.amount_cents / 100).toFixed(2),
        row.category,
        row.payment_method,
        row.notes,
        row.occurred_at,
      ]
        .map(csvCell)
        .join(",")
    ),
  ];
  response.setHeader("Content-Type", "text/csv; charset=utf-8");
  response.setHeader("Content-Disposition", "attachment; filename=spendwise-" + month + ".csv");
  response.send("\uFEFF" + lines.join("\r\n"));
});

const clientBuild = path.join(__dirname, "..", "dist");
if (fs.existsSync(clientBuild)) {
  app.use(express.static(clientBuild));
  app.get(/.*/, (_request, response) => response.sendFile(path.join(clientBuild, "index.html")));
}

app.use((error, _request, response, _next) => {
  console.error(error);
  response.status(500).json({ error: "Something went wrong. Please try again." });
});

module.exports = app;

if (require.main === module) {
  app.listen(port, host, () => {
    console.log("Spendwise API is running at http://" + host + ":" + port);
  });
}
