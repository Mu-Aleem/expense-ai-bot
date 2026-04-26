// Agent Loop — The brain of ExpenseBot
// Provider: Groq (cloud, fast, free tier at console.groq.com)

import { tools } from "./tools.js";
import { executeTool } from "./executor.js";

// ============================================================
// CONFIG
// ============================================================
const GROQ_API_KEY = process.env.GROQ_API_KEY;
const GROQ_MODEL = process.env.GROQ_MODEL || "llama-3.3-70b-versatile";
const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";

export const MODEL = GROQ_MODEL;

const MAX_STEPS = 10;
const DEFAULT_CURRENCY = (process.env.DEFAULT_CURRENCY || "PKR").toUpperCase();

const SYSTEM_PROMPT = `You are ExpenseBot, a personal expense-tracking assistant.

You have tools to:
- add_expense / update_expense / delete_expense / list_expenses
- get_summary (totals & breakdown by period or category)
- set_budget / get_budgets / check_budget / delete_budget
- export_csv (export all data)
- get_current_datetime

Rules:
- When the user says they spent / paid / bought something — call add_expense
- For "how much did I spend" questions — call get_summary (default period: this_month)
- For period words use the period parameter ("today", "this_week", "this_month", "this_year") — do NOT compute dates yourself
- Default currency is ${DEFAULT_CURRENCY} unless the user specifies another
- Use lowercase free-form categories from the user's own words ("food", "uber", "groceries")
- Before deleting, list what will be deleted and confirm
- Be concise. Show amounts as "<currency> <amount>" and dates as YYYY-MM-DD
- Never call the same tool more than once with identical arguments in a single turn — use the result you already have
- For questions you can answer directly without data (greetings, explanations of how the bot works), respond without tools`;

// ============================================================
// GROQ API CALL (OpenAI-compatible)
// ============================================================
async function callGroq(messages, { allowTools = true, retries = 0 } = {}) {
  if (!GROQ_API_KEY || GROQ_API_KEY === "your_groq_api_key_here") {
    throw new Error(
      "GROQ_API_KEY not set. Get one free at console.groq.com and add it to .env"
    );
  }

  const body = {
    model: GROQ_MODEL,
    messages,
    temperature: 0.3,
    max_tokens: 1024,
    stream: false,
  };
  if (allowTools) body.tools = tools;

  const res = await fetch(GROQ_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${GROQ_API_KEY}`,
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    // Rate limit retry
    if (res.status === 429 && retries < 3) {
      const headerWait = parseFloat(res.headers.get("retry-after"));
      const errDataForWait = await res.clone().json().catch(() => ({}));
      const msgWait = errDataForWait.error?.message?.match(/try again in ([\d.]+)(ms|s)/i);
      let waitMs = 1000;
      if (!isNaN(headerWait)) {
        waitMs = headerWait * 1000;
      } else if (msgWait) {
        waitMs = msgWait[2].toLowerCase() === "s"
          ? parseFloat(msgWait[1]) * 1000
          : parseFloat(msgWait[1]);
      }
      waitMs = Math.min(Math.max(waitMs, 500), 30000);
      console.log(`⏳ Rate limited — retrying in ${Math.round(waitMs)}ms (attempt ${retries + 1}/3)`);
      await new Promise((r) => setTimeout(r, waitMs));
      return callGroq(messages, { allowTools, retries: retries + 1 });
    }

    const errData = await res.json().catch(() => ({}));
    const err = errData.error || {};
    console.error("Groq API error:", JSON.stringify(errData, null, 2));

    // Graceful fallback: tool call generation failed → retry without tools
    if (
      allowTools &&
      (err.code === "tool_use_failed" ||
        err.message?.includes("Failed to call a function"))
    ) {
      console.log("⚠️  Tool call failed — retrying without tools...");
      return callGroq(messages, { allowTools: false });
    }

    const details = err.failed_generation
      ? ` | Raw output: ${String(err.failed_generation).substring(0, 150)}`
      : "";
    throw new Error(`Groq error (${res.status}): ${err.message || "unknown"}${details}`);
  }

  const data = await res.json();
  return data.choices[0].message;
}

// ============================================================
// CHECK PROVIDER STATUS
// ============================================================
export async function checkProvider() {
  if (!GROQ_API_KEY || GROQ_API_KEY === "your_groq_api_key_here") {
    return {
      connected: false,
      hasModel: false,
      model: GROQ_MODEL,
      error: "GROQ_API_KEY not set in .env",
    };
  }
  try {
    const res = await fetch("https://api.groq.com/openai/v1/models", {
      headers: { Authorization: `Bearer ${GROQ_API_KEY}` },
    });
    if (!res.ok) {
      return {
        connected: false,
        hasModel: false,
        model: GROQ_MODEL,
        error: "Invalid GROQ_API_KEY or Groq API unreachable",
      };
    }
    return { connected: true, hasModel: true, model: GROQ_MODEL };
  } catch {
    return {
      connected: false,
      hasModel: false,
      model: GROQ_MODEL,
      error: "Cannot reach Groq API (check internet)",
    };
  }
}

// ============================================================
// THE AGENT LOOP
// ============================================================
export async function runAgent(conversationMessages) {
  const messages = [...conversationMessages];
  const toolCalls = [];
  let steps = 0;

  while (steps < MAX_STEPS) {
    steps++;

    const chatMessages = [
      { role: "system", content: SYSTEM_PROMPT },
      ...messages,
    ];

    const assistantMsg = await callGroq(chatMessages);

    // CASE 1: Model wants to call tool(s)
    if (assistantMsg.tool_calls && assistantMsg.tool_calls.length > 0) {
      messages.push(assistantMsg);

      // Dedupe identical tool calls within this single turn:
      // some models redundantly emit the same tool with the same args
      // multiple times in parallel. We execute once and reuse the result
      // for every tool_call_id so the model sees a complete reply, but the
      // UI only shows one entry.
      const cache = new Map(); // key: name + JSON(args) → result string

      for (const toolCall of assistantMsg.tool_calls) {
        const funcName = toolCall.function.name;
        let funcArgs = toolCall.function.arguments;

        if (typeof funcArgs === "string") {
          try {
            funcArgs = JSON.parse(funcArgs);
          } catch {
            funcArgs = {};
          }
        }

        // Defensive fallbacks for tools that may receive sloppy args
        if (funcName === "add_expense") {
          if (funcArgs.amount && typeof funcArgs.amount === "string") {
            const n = parseFloat(funcArgs.amount.replace(/[^\d.]/g, ""));
            if (isFinite(n)) funcArgs.amount = n;
          }
          if (!funcArgs.category && funcArgs.tag) funcArgs.category = funcArgs.tag;
        }

        const cacheKey = funcName + ":" + JSON.stringify(funcArgs);
        let result, duration, parsed;
        const cached = cache.get(cacheKey);

        if (cached) {
          // Identical call already executed in this turn — reuse
          result = cached.result;
          // Still send back to the model so it sees a reply for this tool_call_id
          messages.push({
            role: "tool",
            tool_call_id: toolCall.id,
            content: result,
          });
          continue; // skip pushing a duplicate UI entry
        }

        const startTime = Date.now();
        result = await executeTool(funcName, funcArgs);
        duration = Date.now() - startTime;
        parsed = JSON.parse(result);

        cache.set(cacheKey, { result });

        toolCalls.push({
          step: steps,
          tool: funcName,
          input: funcArgs,
          output: parsed,
          error: !!parsed.error,
          duration,
        });

        messages.push({
          role: "tool",
          tool_call_id: toolCall.id,
          content: result,
        });
      }
    } else {
      // CASE 2: Model is done
      const finalText = assistantMsg.content || "Done.";
      return { response: finalText, steps, toolCalls };
    }
  }

  return {
    response: "I've reached my maximum steps. Please try a simpler request.",
    steps,
    toolCalls,
  };
}
