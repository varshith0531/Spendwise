# Spendwise

Spendwise is a full-stack personal finance dashboard built to make everyday spending easier to understand. The app uses React and TypeScript for the interface, an Express API for expense operations, and SQLite for local persistence.

## Features

- Monthly spending overview with a six-month trend and category breakdown
- Add and remove expenses with date, category, payment method, and notes
- Search transactions and filter by category
- Set a monthly spending target and see remaining or over-budget totals
- Export a month of transactions as CSV
- Local SQLite database with starter demo transactions
- Responsive layout for desktop and mobile

## Run locally

Requires Node.js 20.19 or newer.

1. Install dependencies with npm install.
2. Start the API and web app with npm run dev.
3. Open the local URL printed by Vite, usually http://127.0.0.1:5173.

For a production build, run npm run build, then npm start. The SQLite database is created at server/data/expense-tracker.sqlite on first launch. Set DATABASE_PATH to choose a different location.

## Deploy to Vercel

Spendwise uses Turso when TURSO_DATABASE_URL and TURSO_AUTH_TOKEN are set, and local SQLite otherwise. Connect a Turso database to the Vercel project so expense and budget changes persist across serverless function instances. Vercel deployments fail clearly when those Turso variables are missing.

The Vercel build configuration is in vercel.json; API requests are handled by the Express function in api/.

## Project structure

- client/src contains the React application and styles.
- server/index.cjs contains the Express API and SQLite schema.
- server/data is created at runtime; database files are ignored by Git.

## API

- GET /api/summary?month=YYYY-MM
- GET /api/expenses?month=YYYY-MM&q=&category=
- POST /api/expenses
- DELETE /api/expenses/:id
- PUT /api/settings/budget
- GET /api/export.csv?month=YYYY-MM
- GET /api/health

## Portfolio notes

The database stores money as integer paise to avoid floating-point rounding. The API validates expense input and uses parameterized SQL. CSV cells are quoted and guarded against spreadsheet formula injection. The initial records are fictional demo data and can be deleted.

Next portfolio iterations can add account sign-in, recurring expenses, budget categories, and deployment with managed database storage.
