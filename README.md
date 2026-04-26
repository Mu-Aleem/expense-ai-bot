# ExpenseBot — AI Agent

A tool-using AI agent for personal expense tracking. Talk to it naturally — it logs expenses, tracks budgets, and answers questions about your spending.

Two entry points:
- **CLI** ([index.js](index.js)) — chat in the terminal
- **Web** ([server.js](server.js) + [public/index.html](public/index.html)) — chat + live dashboard

Both share the same agent loop ([agent.js](agent.js)), tool schemas ([tools.js](tools.js)), and tool implementations ([executor.js](executor.js)).

## Features

12 tools the agent can call:

**Expense management**
- `add_expense` — log a new expense (amount, category, description, date, currency)
- `list_expenses` — list with filters (category, date range, amount, search)
- `update_expense` — edit any field by id
- `delete_expense` — remove by id

**Insight & analysis**
- `get_summary` — totals & breakdown for `today` / `this_week` / `this_month` / `this_year` / `all`
- `get_current_datetime` — for date reasoning

**Budgets**
- `set_budget` — monthly limit per category, or `overall` for total
- `get_budgets` — list all
- `check_budget` — compare this month's spend vs. budget, flag overruns
- `delete_budget` — remove

**Export**
- `export_csv` — dump all expenses to CSV

LLM provider: **Groq** (cloud, fast, free tier — get a key at [console.groq.com](https://console.groq.com)).

## Setup

1. Install dependencies:
   ```
   npm install
   ```

2. Copy the env template and add your Groq key:
   ```
   cp .env.example .env
   ```

## Run

CLI mode:
```
npm start
```

Web mode:
```
npm run dev
```
Then open http://localhost:3000.

## Example conversations

**Single tool:**
```
You: I spent 500 on groceries today
Bot: Added PKR 500 for groceries.
```

**Multi-step (agent loop):**
```
You: How much did I spend this month, and am I over any budget?
  → get_summary({ period: "this_month" })
  → check_budget({})
Bot: This month you've spent PKR 12,400 across 18 transactions.
     You're 24% over your food budget (PKR 12,400 / 10,000).
```

**Complex chain:**
```
You: Show last week's expenses, delete the duplicate uber charge for 200,
     then tell me my transport total this month.
  → list_expenses({ date_from: "2026-04-18", date_to: "2026-04-24" })
  → delete_expense({ id: "..." })
  → get_summary({ period: "this_month", category: "transport" })
Bot: Done. Removed the duplicate. Transport this month: PKR 3,800.
```

## Environment variables

See [.env.example](.env.example):

| Variable | Required | Purpose |
|---|---|---|
| `GROQ_API_KEY` | yes | Groq API key |
| `GROQ_MODEL` | no | Defaults to `llama-3.3-70b-versatile` |
| `DEFAULT_CURRENCY` | no | Defaults to `PKR` |
| `PORT` | no | Web server port, defaults to `3000` |

## Data storage

- [expenses.json](expenses.json) — array of expense entries (auto-created)
- [budgets.json](budgets.json) — map of category → budget (auto-created)
- Both are gitignored

## Requirements

Node.js ≥ 19 (uses the global `crypto.randomUUID`).

## Project layout

```
agent.js        agent loop (Groq API)
tools.js        tool schemas (OpenAI-compatible format)
executor.js     tool implementations + JSON storage helpers
index.js        CLI entry
server.js       Express web server with /api/dashboard
public/         static frontend (chat + live dashboard)
expenses.json   persistent expense store (auto-created)
budgets.json    persistent budget store (auto-created)
```
# expense-ai-bot
