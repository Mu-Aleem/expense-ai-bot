// ExpenseBot Web Server
// Serves the UI, handles chat API, and exposes a dashboard endpoint

import "dotenv/config";
import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import { runAgent, checkProvider, MODEL } from "./agent.js";
import { executeTool } from "./executor.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

// In-memory conversations (per session, resets on restart)
const conversations = new Map();
const CONVERSATION_TTL_MS = 60 * 60 * 1000; // 1 hour
const CONVERSATION_MAX = 1000;

setInterval(() => {
  const cutoff = Date.now() - CONVERSATION_TTL_MS;
  for (const [id, convo] of conversations) {
    if (convo.lastAccessed < cutoff) conversations.delete(id);
  }
}, 10 * 60 * 1000).unref();

// ---- Status ----
app.get("/api/status", async (req, res) => {
  const status = await checkProvider();
  res.json(status);
});

// ---- Dashboard (re-uses the same tool functions the agent uses) ----
app.get("/api/dashboard", async (req, res) => {
  try {
    const summary = JSON.parse(await executeTool("get_summary", { period: "this_month" }));
    const recent = JSON.parse(await executeTool("list_expenses", { limit: 5 }));
    const budgetCheck = JSON.parse(await executeTool("check_budget", {}));
    res.json({
      summary,
      recent: recent.expenses || [],
      budgets: budgetCheck.budgets || [],
      overruns: budgetCheck.overruns || [],
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ---- Chat ----
app.post("/api/chat", async (req, res) => {
  const { message, conversationId } = req.body;
  if (!message || !message.trim()) {
    return res.status(400).json({ error: "Message is required" });
  }

  const convoId = conversationId || crypto.randomUUID();
  let convo = conversations.get(convoId);
  if (!convo) {
    if (conversations.size >= CONVERSATION_MAX) {
      const oldestId = conversations.keys().next().value;
      conversations.delete(oldestId);
    }
    convo = { messages: [], lastAccessed: Date.now() };
    conversations.set(convoId, convo);
  }
  convo.lastAccessed = Date.now();

  const messages = convo.messages;
  messages.push({ role: "user", content: message.trim() });

  try {
    const result = await runAgent(messages);
    messages.push({ role: "assistant", content: result.response });

    res.json({
      conversationId: convoId,
      response: result.response,
      steps: result.steps,
      toolCalls: result.toolCalls,
    });
  } catch (err) {
    console.error("Agent error:", err.message);
    res.status(500).json({ error: `Agent error: ${err.message}` });
  }
});

// ---- Clear conversation ----
app.delete("/api/conversation/:id", (req, res) => {
  conversations.delete(req.params.id);
  res.json({ success: true });
});

// ---- Start ----
async function start() {
  const status = await checkProvider();

  if (!status.connected) {
    console.log(`❌ Groq: ${status.error || "Cannot connect"}`);
    console.log("   Get a free API key at console.groq.com and add to .env\n");
    process.exit(1);
  }

  if (!status.hasModel) {
    console.log(`⚠️  Model "${MODEL}" not available on Groq. Check GROQ_MODEL in .env.\n`);
    process.exit(1);
  }

  app.listen(PORT, () => {
    console.log(`\n💰 ExpenseBot Server running!`);
    console.log(`   Model: ${MODEL}`);
    console.log(`   URL:   http://localhost:${PORT}\n`);
  });
}

start();
