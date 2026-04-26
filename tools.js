// Tool definitions — OpenAI-compatible format (used by Groq)
// The model reads name + description to decide which tool to call

export const tools = [
  {
    type: "function",
    function: {
      name: "add_expense",
      description:
        "Add a new expense entry. Use this whenever the user mentions spending, paying for, or buying something.",
      parameters: {
        type: "object",
        properties: {
          amount: {
            type: "number",
            description: "The amount spent — must be a positive number",
          },
          category: {
            type: "string",
            description:
              'Free-form category like "food", "transport", "bills", "groceries". Use the user\'s own words. Lowercase.',
          },
          description: {
            type: "string",
            description: "Optional short note about what was bought",
          },
          date: {
            type: "string",
            description: "Optional ISO date YYYY-MM-DD. Defaults to today.",
          },
          currency: {
            type: "string",
            description: "Optional 3-letter currency code like PKR, USD, EUR",
          },
        },
        required: ["amount", "category"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "list_expenses",
      description:
        "List the user's expenses with optional filters. Use to find or display expenses.",
      parameters: {
        type: "object",
        properties: {
          category: { type: "string", description: "Filter by category" },
          date_from: {
            type: "string",
            description: "Start date YYYY-MM-DD (inclusive)",
          },
          date_to: {
            type: "string",
            description: "End date YYYY-MM-DD (inclusive)",
          },
          min_amount: { type: "number" },
          max_amount: { type: "number" },
          search: {
            type: "string",
            description: "Keyword to search in description or category",
          },
          limit: {
            type: "number",
            description: "Max results to return (default 20)",
          },
        },
        required: [],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "update_expense",
      description:
        "Update an existing expense by its id. Only the fields you pass are changed.",
      parameters: {
        type: "object",
        properties: {
          id: { type: "string", description: "Expense id (uuid)" },
          amount: { type: "number" },
          category: { type: "string" },
          description: { type: "string" },
          date: { type: "string", description: "ISO date YYYY-MM-DD" },
          currency: { type: "string" },
        },
        required: ["id"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "delete_expense",
      description:
        "Delete an expense by its id. Confirm with the user first by listing what will be deleted.",
      parameters: {
        type: "object",
        properties: {
          id: { type: "string", description: "Expense id to delete" },
        },
        required: ["id"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_summary",
      description:
        "Get spending statistics — total amount, count, and breakdown by category. Use for any 'how much did I spend' question.",
      parameters: {
        type: "object",
        properties: {
          period: {
            type: "string",
            enum: ["today", "this_week", "this_month", "this_year", "all"],
            description: "Time period (default this_month)",
          },
          category: {
            type: "string",
            description: "Optional: limit summary to one category",
          },
        },
        required: [],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "set_budget",
      description:
        "Set a monthly budget for a category, or use category 'overall' for a total spending limit.",
      parameters: {
        type: "object",
        properties: {
          category: {
            type: "string",
            description: "Category name, or 'overall' for total budget",
          },
          monthly_limit: {
            type: "number",
            description: "Monthly limit (positive number)",
          },
          currency: {
            type: "string",
            description: "Optional currency code (default PKR)",
          },
        },
        required: ["category", "monthly_limit"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_budgets",
      description: "List all configured budgets.",
      parameters: { type: "object", properties: {}, required: [] },
    },
  },
  {
    type: "function",
    function: {
      name: "check_budget",
      description:
        "Compare this month's spending to budgets. Reports usage % and any overruns. Pass a category to check one, or omit to check all.",
      parameters: {
        type: "object",
        properties: {
          category: {
            type: "string",
            description: "Optional: check one category. Omit for all.",
          },
        },
        required: [],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "delete_budget",
      description: "Remove a budget for a category.",
      parameters: {
        type: "object",
        properties: { category: { type: "string" } },
        required: ["category"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "export_csv",
      description:
        "Export all expenses to a CSV file in the project folder. Use when the user asks to export, download, or save their data.",
      parameters: {
        type: "object",
        properties: {
          filename: {
            type: "string",
            description:
              "Optional filename (default: expenses-YYYY-MM-DD.csv)",
          },
        },
        required: [],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_current_datetime",
      description:
        "Get the current date and time. Use when you need to know today's date for reasoning.",
      parameters: { type: "object", properties: {}, required: [] },
    },
  },
];
