/* =========================================================
   Lumen AI — app logic
   - Chats are saved in localStorage
   - Auto mode routes each request to math, drawing, code or general
   - Served by the Lumen API server (api/ folder): requests go to /api/chat or /api/solve,
     so the Anthropic key stays on the server
   - With an API key in Settings: streams answers from Claude (claude-opus-5-5)
   - Without one: answers offline with solver.js (math, drawings, code)
   - Code in answers runs with runner.js and the output is printed below it
   ========================================================= */

const MODEL = "claude-opus-5-5";
const STORE_KEY = "lumen.chats";
const SETTINGS_KEY = "lumen.settings";

/* ---------- System prompts for each mode ---------- */
const SYSTEM_PROMPTS = {
  general: `You are Lumen, a friendly, knowledgeable AI assistant.
- Answer everyday questions clearly and helpfully: advice, explanations, ideas, writing help, planning and more.
- Lead with the direct answer, then add useful detail. Keep it concise unless the user asks for depth.
- Use Markdown (short headings, lists, bold) when it makes the answer easier to read.
- If a question is ambiguous, make a sensible assumption and say what it is.`,

  homework: `You are Lumen, a friendly, patient tutor helping a student with homework.
- Explain step by step and show the reasoning, not just the final answer.
- Write math with LaTeX: inline as $...$ and display equations as $$...$$.
- End with the final answer clearly stated, and when useful, a short tip or a similar practice problem.
- If the student attaches a photo, read the problem from it first.
- Keep explanations clear and age-appropriate; use Markdown headings and lists where they help.`,

  image: `You are Lumen, an artist that creates images as SVG code.
When the user describes an image, reply with exactly:
1. A single \`\`\`svg code block containing one complete, self-contained SVG with viewBox="0 0 1024 1024" and width="1024" height="1024".
2. After the block, one short sentence describing what you drew.
Rules for the SVG: no <script>, no external images, fonts or links; use gradients, layered shapes, filters and careful composition so the result looks rich and polished, not clip-art-simple. Fill the whole canvas with a background.
If the user asks to change a previous image, produce a full new SVG with the change applied.`,

  code: `You are Lumen, an expert software engineer and coding mentor.
- Give working, well-structured code in fenced code blocks with the correct language tag.
- Briefly explain how the code works and any important decisions.
- When debugging, identify the root cause first, then show the fix.
- Prefer modern, idiomatic practices and point out edge cases.
- This chat runs code automatically and prints the real output under each block:
  \`\`\`javascript runs in a Web Worker (console.log shows output), \`\`\`html is shown as a live preview,
  and \`\`\`python runs with Pyodide in the browser (print shows output; no input(), files or network).
- When asked to build a website, web app or game, reply with ONE complete, self-contained \`\`\`html file
  (CSS in <style>, JS in <script>) so it previews live. Don't use localStorage (the preview is sandboxed).
- For JavaScript or Python examples, include example calls that print their results, so the user sees output.
- Never write out what the output "would be" — the real output is shown automatically.`,
};

const PLACEHOLDERS = {
  general: "Ask anything — a math problem, a drawing, a website or app…",
  homework: "Type a math problem or homework question…",
  image: "Describe a picture to draw…",
  code: "Describe a website, app or program — or paste code to run…",
};

const MODE_LABELS = { general: "💬 General", homework: "🧮 Math & homework", image: "🎨 Drawing", code: "💻 Code", agent: "🤖 Agent" };

/* ---------- DOM ---------- */
const $ = (sel) => document.querySelector(sel);
const els = {
  sidebar: $("#sidebar"),
  history: $("#history"),
  newChat: $("#newChatBtn"),
  menu: $("#menuBtn"),
  theme: $("#themeBtn"),
  modes: $("#modes"),
  chat: $("#chat"),
  welcome: $("#welcome"),
  messages: $("#messages"),
  composer: $("#composer"),
  input: $("#input"),
  send: $("#sendBtn"),
  file: $("#fileInput"),
  attachments: $("#attachments"),
  status: $("#status"),
  settingsBtn: $("#settingsBtn"),
  modal: $("#settingsModal"),
  keyInput: $("#apiKeyInput"),
  effortInput: $("#effortInput"),
  autoRunInput: $("#autoRunInput"),
  save: $("#saveSettings"),
  cancel: $("#cancelSettings"),
  clearAll: $("#clearAllBtn"),
};

/* ---------- State ---------- */
let chats = load(STORE_KEY, []);
// Claude is switched off on this site: everything is answered offline (solver.js / the server's offline solvers).
// To turn Claude back on, set this to true and restore the API key field in index.html.
const CLAUDE_ENABLED = false;
// The Python server (app.py) answers with Google Gemini when it has a key (in .env).
const AI_ENABLED = true;
let settings = { apiKey: "", effort: "medium", theme: "dark", autoRun: true, ...load(SETTINGS_KEY, {}) };
if (!CLAUDE_ENABLED && settings.apiKey) { settings.apiKey = ""; localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } // forget any saved key
let currentId = null;
let mode = "general";
let pendingImages = []; // [{ media_type, data }]
let busy = false;
let abortController = null;
let client = null; // Anthropic SDK client, created lazily

/* =========================================================
   Storage helpers
   ========================================================= */
function load(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}

function saveChats() {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(chats));
  } catch {
    // Storage full (usually from attached photos): drop stored images and retry.
    for (const c of chats) for (const m of c.messages) delete m.images;
    try { localStorage.setItem(STORE_KEY, JSON.stringify(chats)); } catch { /* give up quietly */ }
  }
}

function saveSettings() {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
const currentChat = () => chats.find((c) => c.id === currentId);

/* =========================================================
   Markdown + math rendering
   ========================================================= */
marked.setOptions({ gfm: true, breaks: false });

function escapeHtml(s) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

/**
 * Pull math out before Markdown runs (so Markdown doesn't mangle backslashes),
 * then render it with KaTeX and put it back.
 */
function renderMarkdown(text) {
  const math = [];
  const stash = (tex, display) => {
    math.push({ tex, display });
    return `@@MATH${math.length - 1}@@`;
  };

  // Don't touch math-like text inside code blocks / inline code.
  const code = [];
  let src = text.replace(/```[\s\S]*?(```|$)|`[^`\n]+`/g, (m) => {
    code.push(m);
    return `@@CODE${code.length - 1}@@`;
  });

  src = src
    .replace(/\$\$([\s\S]+?)\$\$/g, (_, t) => stash(t, true))
    .replace(/\\\[([\s\S]+?)\\\]/g, (_, t) => stash(t, true))
    .replace(/\\\((.+?)\\\)/g, (_, t) => stash(t, false))
    .replace(/(^|[^\\$])\$([^\s$](?:[^$\n]*?[^\s$])?)\$(?!\d)/g, (_, pre, t) => pre + stash(t, false));

  src = src.replace(/@@CODE(\d+)@@/g, (_, i) => code[+i]);

  let html = DOMPurify.sanitize(marked.parse(src));

  html = html.replace(/@@MATH(\d+)@@/g, (_, i) => {
    const { tex, display } = math[+i];
    if (!window.katex) return escapeHtml(display ? `$$${tex}$$` : `$${tex}$`);
    try {
      return katex.renderToString(tex, { displayMode: display, throwOnError: false });
    } catch {
      return escapeHtml(tex);
    }
  });

  return html;
}

/**
 * Wrap <pre> blocks with a header (language, Run, Copy) and highlight them.
 * interactive: add Run buttons (not while an answer is still streaming in).
 * autoRun: run the code right away and print the output under it.
 */
function enhanceCodeBlocks(root, { interactive = false, autoRun = false } = {}) {
  const toRun = [];
  root.querySelectorAll("pre > code").forEach((codeEl) => {
    const pre = codeEl.parentElement;
    if (pre.parentElement.classList.contains("code-block")) return;

    const code = codeEl.textContent;
    let lang = (codeEl.className.match(/language-([\w+#-]+)/) || [])[1] || "code";
    if (lang === "code" && /^\s*<(!doctype html|html)/i.test(code)) lang = "html";
    const runnable = interactive && window.CodeRunner?.kindOf(lang);

    const wrap = document.createElement("div");
    wrap.className = "code-block";
    wrap.innerHTML = `<div class="code-head"><span>${escapeHtml(lang)}</span><span class="code-actions">${
      runnable ? `<button class="run-btn-code">${lang === "html" || lang === "svg" ? "▶ Preview" : "▶ Run"}</button>` : ""
    }<button class="copy-btn">Copy</button></span></div>`;
    pre.replaceWith(wrap);
    wrap.appendChild(pre);

    wrap.querySelector(".copy-btn").addEventListener("click", (e) => {
      navigator.clipboard.writeText(code);
      e.target.textContent = "Copied!";
      setTimeout(() => (e.target.textContent = "Copy"), 1400);
    });

    if (runnable) {
      const run = () => CodeRunner.run(lang, code, wrap);
      wrap.querySelector(".run-btn-code").addEventListener("click", run);
      toRun.push(run);
    }

    if (window.hljs) {
      try { hljs.highlightElement(codeEl); } catch { /* unknown language */ }
    }
  });
  if (autoRun) toRun.slice(0, 3).forEach((run) => run());
}

/* =========================================================
   Image mode: turn ```svg blocks into real pictures
   ========================================================= */
function splitSvgs(text, streaming) {
  // Every complete SVG block (a drawing, or several for a board)
  const svgs = [];
  let rest = text.replace(/```(?:svg|xml|html)?\s*(<svg[\s\S]*?<\/svg>)\s*```/gi, (_, svg) => {
    svgs.push(svg);
    return "";
  });
  // One still being written
  let drawing = false;
  const open = rest.search(/```(?:svg|xml|html)?\s*<svg/i);
  if (open !== -1 || (streaming && /```\w*\s*$/.test(rest))) {
    rest = rest.slice(0, open !== -1 ? open : rest.lastIndexOf("```"));
    drawing = streaming;
  }
  return { svgs, rest: rest.trim(), drawing };
}

/** Several drawings shown as a Pinterest-style masonry board. */
function buildBoard(svgs) {
  const board = document.createElement("div");
  board.className = "pin-board";
  svgs.forEach((svg, i) => board.appendChild(buildImageCard(svg, `lumen-image-${i + 1}`)));
  return board;
}

function svgToDataUrl(svg) {
  return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
}

function buildImageCard(svg, name = "lumen-image") {
  const card = document.createElement("div");
  card.className = "gen-image";
  const img = document.createElement("img");
  img.alt = "Generated image";
  img.src = svgToDataUrl(svg); // rendered as <img>, so any scripts inside can't run
  card.appendChild(img);

  const actions = document.createElement("div");
  actions.className = "img-actions";
  actions.innerHTML = `<button data-act="png">⬇ PNG</button><button data-act="svg">⬇ SVG</button><button data-act="open">↗ Open</button>`;
  card.appendChild(actions);

  actions.addEventListener("click", async (e) => {
    const act = e.target.dataset.act;
    if (act === "svg") downloadBlob(new Blob([svg], { type: "image/svg+xml" }), `${name}.svg`);
    if (act === "open") window.open(URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" })));
    if (act === "png") {
      // Use the drawing's own size: board pins aren't all square.
      const tag = (svg.match(/<svg[^>]*>/i) || [""])[0];
      const w = Math.round(+(tag.match(/\swidth="([\d.]+)"/) || [])[1] || 1024);
      const h = Math.round(+(tag.match(/\sheight="([\d.]+)"/) || [])[1] || 1024);
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      await img.decode().catch(() => {});
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      canvas.toBlob((b) => downloadBlob(b, `${name}.png`), "image/png");
    }
  });
  return card;
}

function downloadBlob(blob, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

/* =========================================================
   Rendering messages
   ========================================================= */
function renderAssistantInto(bubble, msg, streaming = false, autoRun = false) {
  bubble.innerHTML = "";

  if (msg.error) {
    const err = document.createElement("div");
    err.className = "error-note";
    err.textContent = msg.error;
    bubble.appendChild(err);
    return;
  }

  if (!msg.content && streaming) {
    bubble.innerHTML = `<div class="typing"><span></span><span></span><span></span></div>`;
    return;
  }

  let text = msg.content || "";

  if (msg.mode === "image") {
    const { svgs, rest, drawing } = splitSvgs(text, streaming);
    if (svgs.length === 1) bubble.appendChild(buildImageCard(svgs[0]));
    else if (svgs.length > 1) bubble.appendChild(buildBoard(svgs));
    if (drawing) {
      const ph = document.createElement("div");
      ph.className = "img-placeholder";
      ph.textContent = "🎨 Drawing your image…";
      bubble.appendChild(ph);
    }
    text = rest;
  }

  if (text) {
    const div = document.createElement("div");
    div.innerHTML = renderMarkdown(text);
    // Links (like "See real examples on Pinterest") open in a new tab, not over the chat.
    div.querySelectorAll('a[href^="http"]').forEach((a) => { a.target = "_blank"; a.rel = "noopener noreferrer"; });
    bubble.appendChild(div);
    enhanceCodeBlocks(div, { interactive: !streaming, autoRun });
  }
}

function messageEl(msg, index) {
  const row = document.createElement("div");
  row.className = `msg ${msg.role}`;

  if (msg.role === "user") {
    const bubble = document.createElement("div");
    bubble.className = "bubble";
    for (const im of msg.images || []) {
      const img = document.createElement("img");
      img.src = `data:${im.media_type};base64,${im.data}`;
      bubble.appendChild(img);
    }
    bubble.appendChild(document.createTextNode(msg.content));
    row.appendChild(bubble);
    return row;
  }

  row.innerHTML = `<div class="avatar">✦</div>`;
  const col = document.createElement("div");
  col.className = "bubble";
  col.style.flex = "1";

  const tag = document.createElement("div");
  tag.className = "mode-tag";
  tag.textContent = MODE_LABELS[msg.mode] || "";
  col.appendChild(tag);

  const body = document.createElement("div");
  body.className = "body";
  renderAssistantInto(body, msg);
  col.appendChild(body);

  const actions = document.createElement("div");
  actions.className = "msg-actions";
  actions.innerHTML = `<button data-act="copy">⧉ Copy</button><button data-act="print">🖨 Print</button><button data-act="retry">↻ Regenerate</button>`;
  actions.addEventListener("click", (e) => {
    const act = e.target.dataset.act;
    if (act === "print") printMessage(row);
    if (act === "copy") {
      navigator.clipboard.writeText(msg.content || "");
      e.target.textContent = "✓ Copied";
      setTimeout(() => (e.target.textContent = "⧉ Copy"), 1400);
    }
    if (act === "retry") regenerate(index);
  });
  col.appendChild(actions);

  row.appendChild(col);
  return row;
}

function renderChat() {
  const chat = currentChat();
  els.messages.innerHTML = "";
  const msgs = chat?.messages || [];
  els.welcome.hidden = msgs.length > 0;
  msgs.forEach((m, i) => els.messages.appendChild(messageEl(m, i)));
  scrollToBottom(true);
}

function renderHistory() {
  els.history.innerHTML = "";
  if (!chats.length) {
    els.history.innerHTML = `<div class="history-empty">No chats yet</div>`;
    return;
  }
  for (const c of [...chats].sort((a, b) => b.updated - a.updated)) {
    const item = document.createElement("button");
    item.className = "history-item" + (c.id === currentId ? " active" : "");
    item.innerHTML = `<span>${{ general: "💬", homework: "📚", image: "🎨", code: "💻", agent: "🤖" }[c.mode] || "💬"}</span><span class="title"></span><span class="del" title="Delete">✕</span>`;
    item.querySelector(".title").textContent = c.title;
    item.addEventListener("click", (e) => {
      if (e.target.classList.contains("del")) {
        e.stopPropagation();
        deleteChat(c.id);
        return;
      }
      openChat(c.id);
    });
    els.history.appendChild(item);
  }
}

function scrollToBottom(force = false) {
  const nearBottom = els.chat.scrollHeight - els.chat.scrollTop - els.chat.clientHeight < 160;
  if (force || nearBottom) els.chat.scrollTop = els.chat.scrollHeight;
}

/* =========================================================
   Chats
   ========================================================= */
function newChat() {
  if (busy) return;
  currentId = null;
  renderChat();
  renderHistory();
  els.sidebar.classList.remove("open");
  els.input.focus();
}

function openChat(id) {
  if (busy) return;
  currentId = id;
  const c = currentChat();
  if (c?.mode) setMode(c.mode);
  renderChat();
  renderHistory();
  els.sidebar.classList.remove("open");
}

function deleteChat(id) {
  if (busy && id === currentId) return;
  chats = chats.filter((c) => c.id !== id);
  if (currentId === id) currentId = null;
  saveChats();
  renderChat();
  renderHistory();
}

function setMode(m) {
  mode = m;
  els.modes?.querySelectorAll(".mode").forEach((b) => b.classList.toggle("active", b.dataset.mode === m));
  els.input.placeholder = PLACEHOLDERS[m];
}

/* =========================================================
   Sending
   ========================================================= */
async function send(text) {
  text = text.trim();
  if ((!text && !pendingImages.length) || busy) return;

  let chat = currentChat();
  if (!chat) {
    chat = { id: uid(), title: (text || "Image question").slice(0, 48), mode, messages: [], updated: Date.now() };
    chats.push(chat);
    currentId = chat.id;
  }
  chat.mode = mode;
  const userMsg = {
    role: "user",
    content: text || "Please help me with this.",
    images: pendingImages.length ? pendingImages : undefined,
  };
  chat.messages.push(userMsg);
  pendingImages = [];
  renderAttachments();
  els.input.value = "";
  autoGrow();

  // Append instead of re-rendering, so earlier outputs and previews keep running.
  els.welcome.hidden = true;
  els.messages.appendChild(messageEl(userMsg, chat.messages.length - 1));
  renderHistory();
  await respond(chat);
}

/** Print one answer (with its picture or code) using the browser's print dialog. */
function printMessage(row) {
  document.body.classList.add("print-one");
  row.classList.add("print-target");
  const done = () => {
    document.body.classList.remove("print-one");
    row.classList.remove("print-target");
    window.removeEventListener("afterprint", done);
  };
  window.addEventListener("afterprint", done);
  window.print();
}

function regenerate(index) {
  const chat = currentChat();
  if (!chat || busy) return;
  // Drop this assistant reply (and anything after it) and answer again.
  chat.messages = chat.messages.slice(0, index);
  setMode(chat.messages.at(-1)?.mode || chat.mode || mode);
  renderChat();
  respond(chat);
}

async function respond(chat) {
  const lastUser = [...chat.messages].reverse().find((m) => m.role === "user");
  const userText = lastUser?.content || "";
  // In General mode, pick the best mode for this request automatically.
  const m = mode === "general" ? LocalAI.detectMode(userText) : mode;
  const msg = { role: "assistant", content: "", mode: m };
  chat.messages.push(msg);
  const index = chat.messages.length - 1;

  const row = messageEl(msg, index);
  els.messages.appendChild(row);
  const body = row.querySelector(".body");
  renderAssistantInto(body, msg, true);
  scrollToBottom(true);

  setBusy(true);
  abortController = new AbortController();

  // Re-render at most once per animation frame while streaming.
  let queued = false;
  const onText = (delta) => {
    msg.content += delta;
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      renderAssistantInto(body, msg, true);
      scrollToBottom();
    });
  };

  try {
    await answerWith(chat, m, lastUser, onText, abortController.signal);
  } catch (err) {
    if (err?.name === "AbortError" || abortController.signal.aborted) {
      if (!msg.content) msg.content = "_Stopped._";
    } else {
      console.error(err);
      msg.error = friendlyError(err);
    }
  } finally {
    setBusy(false);
    abortController = null;
    if (!msg.content && !msg.error) msg.error = "No response was returned. Please try again.";
    renderAssistantInto(body, msg, false, settings.autoRun !== false && !msg.error);
    chat.updated = Date.now();
    saveChats();
    renderHistory();
    scrollToBottom();
  }
}

function friendlyError(err) {
  if (err?.fromServer) return err.message; // the Lumen server already wrote a friendly message
  const status = err?.status;
  if (status === 401) return "Your API key was rejected. Open ⚙ Settings and check it.";
  if (status === 429) return "Too many requests right now. Wait a moment and try again.";
  if (status === 529 || status === 503) return "Claude is busy right now. Please try again shortly.";
  if (status === 400) return "The request was rejected: " + (err?.error?.error?.message || err.message);
  if (err?.message?.includes("Failed to fetch") || err?.name === "APIConnectionError")
    return "Couldn't reach the API. Check your internet connection.";
  return "Something went wrong: " + (err?.message || err);
}

/* =========================================================
   Lumen API server (api/ folder)
   Used whenever this page is served by it (npm start in api/).
   Order: server with Claude → Claude with the browser key →
          server offline solvers → solver.js in the browser
   ========================================================= */
let server = null; // { ok, claude, model } from /api/health, or null when there's no server
let serverCheckedAt = 0;

async function checkServer(force = false) {
  if (!location.protocol.startsWith("http")) return null; // opened as a file: no server
  if (!force && Date.now() - serverCheckedAt < 30000) return server;
  serverCheckedAt = Date.now();
  try {
    const res = await fetch("/api/health", { cache: "no-store" });
    const data = res.ok ? await res.json() : null;
    server = data?.ok ? data : null;
  } catch {
    server = null;
  }
  updateStatus();
  return server;
}

const MODE_TO_TYPE = { general: "general", homework: "math", image: "drawing", code: "code", agent: "agent" };

/** The request body the server expects: the newest question plus the earlier turns as history. */
function serverRequest(chat, m, lastUser) {
  const upto = chat.messages.lastIndexOf(lastUser);
  const history = chat.messages
    .slice(0, upto)
    .filter((x) => !x.error && x.content && (x.role === "user" || x.role === "assistant"))
    .map(({ role, content }) => ({ role, content }));
  // Agent mode: continue the same agent conversation and sandbox as the last agent reply.
  const lastAgent = chat.messages.slice(0, upto).reverse().find((x) => x.role === "assistant" && x.agent);
  return {
    ...(m === "agent" && lastAgent ? { agent_state: lastAgent.agent } : {}),
    prompt: lastUser?.content || "",
    type: MODE_TO_TYPE[m] || "general", // the page already chose the mode, so the server doesn't re-guess
    images: lastUser?.images,
    history,
    effort: settings.effort || "medium",
  };
}

async function serverError(res) {
  let message = `The Lumen server returned an error (${res.status}).`;
  try { message = (await res.json()).error || message; } catch { /* not JSON */ }
  return Object.assign(new Error(message), { status: res.status, fromServer: true });
}

/** POST /api/chat and read its Server-Sent Events: start, text…, done | error. */
async function streamFromServer(body, onText, signal, onDone) {
  const res = await fetch("/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok) throw await serverError(res);
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let cut;
    while ((cut = buf.indexOf("\n\n")) !== -1) {
      const line = buf.slice(0, cut);
      buf = buf.slice(cut + 2);
      if (!line.startsWith("data: ")) continue;
      const event = JSON.parse(line.slice(6));
      if (event.type === "text") onText(event.text);
      else if (event.type === "done") onDone?.(event);
      else if (event.type === "error") throw Object.assign(new Error(event.error), { fromServer: true });
    }
  }
}

/** POST /api/solve: the whole answer as JSON. */
async function solveOnServer(body, signal) {
  const res = await fetch("/api/solve", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok) throw await serverError(res);
  return res.json();
}

/** Pick who answers this request (see the order above). */
async function answerWith(chat, m, lastUser, onText, signal) {
  if (m === "agent" && !(AI_ENABLED && (await checkServer())?.ai)) {
    throw Object.assign(new Error("Agent mode needs the Lumen server running with a Gemini API key."), { fromServer: true });
  }
  if (!AI_ENABLED) return streamLocal(m, lastUser?.content || "", !!lastUser?.images, onText, signal);
  const srv = await checkServer();
  if (srv) {
    let gotText = false;
    const tap = (delta) => { gotText = true; onText(delta); };
    try {
      const body = serverRequest(chat, m, lastUser);
      const msg = chat.messages.at(-1);
      if (srv.ai) return await streamFromServer(body, tap, signal, (done) => { if (done.agent) msg.agent = done.agent; });
      if (!settings.apiKey) {
        const result = await solveOnServer(body, signal);
        if (result.source === "local") return await playText(result.markdown, m, tap, signal);
        // The server couldn't solve this offline: let the browser's solver.js try below.
      }
    } catch (err) {
      // Only a lost connection before any text arrived falls back; real errors are shown.
      if (!(err instanceof TypeError) || gotText) throw err;
      server = null;
      updateStatus();
    }
  }
  if (settings.apiKey) return streamFromClaude(chat, m, onText, signal);
  return streamLocal(m, lastUser?.content || "", !!lastUser?.images, onText, signal);
}

/* =========================================================
   Claude API (official Anthropic SDK, loaded from a CDN)
   ========================================================= */
async function getClient() {
  if (client) return client;
  const { default: Anthropic } = await import("https://esm.sh/@anthropic-ai/sdk");
  client = new Anthropic({
    apiKey: settings.apiKey,
    // The key lives in this browser only; fine for a personal site.
    // For a public site, move this call to your own backend instead.
    dangerouslyAllowBrowser: true,
  });
  return client;
}

function toApiMessages(chat) {
  return chat.messages
    .filter((m) => !m.error && (m.role === "user" || m.content)) // skips the empty reply being filled in
    .map((m) => {
      if (m.role === "assistant") return { role: "assistant", content: m.content };
      const content = (m.images || []).map((im) => ({
        type: "image",
        source: { type: "base64", media_type: im.media_type, data: im.data },
      }));
      content.push({ type: "text", text: m.content });
      return { role: "user", content };
    });
}

async function streamFromClaude(chat, m, onText, signal) {
  const anthropic = await getClient();

  const stream = anthropic.beta.messages.stream(
    {
      model: MODEL,
      max_tokens: 64000,
      system: SYSTEM_PROMPTS[m],
      output_config: { effort: settings.effort || "medium" },
      // If Claude declines a request for safety reasons, let the API retry on a fallback model.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      messages: toApiMessages(chat),
    },
    { signal }
  );

  for await (const event of stream) {
    if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
      onText(event.delta.text);
    }
  }

  const final = await stream.finalMessage();
  if (final.stop_reason === "refusal") {
    onText("\n\n_I can't help with that request. Try rephrasing or asking something else._");
  } else if (final.stop_reason === "max_tokens") {
    onText("\n\n_(Response was cut off because it got too long.)_");
  }
}

/* =========================================================
   Offline mode (no API key): real answers from solver.js
   ========================================================= */
async function streamLocal(m, text, hasImages, onText, signal) {
  await playText(LocalAI.answer(m, text, hasImages), m, onText, signal);
}

/** Show a finished answer a little at a time, like a streamed reply. */
async function playText(answer, m, onText, signal) {
  const chunk = m === "image" ? 4000 : 12; // a board is several drawings: send it in big pieces
  await new Promise((r) => setTimeout(r, 250));
  for (let i = 0; i < answer.length; i += chunk) {
    if (signal.aborted) throw new DOMException("Aborted", "AbortError");
    onText(answer.slice(i, i + chunk));
    await new Promise((r) => setTimeout(r, 12));
  }
}

/* =========================================================
   UI wiring
   ========================================================= */
function setBusy(b) {
  busy = b;
  els.send.classList.toggle("stop", b);
  els.send.textContent = b ? "■" : "➤";
  els.send.setAttribute("aria-label", b ? "Stop" : "Send");
}

function autoGrow() {
  els.input.style.height = "auto";
  els.input.style.height = Math.min(els.input.scrollHeight, 200) + "px";
}

function updateStatus() {
  if (!els.status) return;
  if (!AI_ENABLED) { els.status.classList.remove("live"); els.status.lastChild.textContent = " Offline mode"; return; }
  const live = !!(server?.ai || settings.apiKey);
  els.status.classList.toggle("live", live);
  els.status.lastChild.textContent = server?.ai
    ? " Gemini via Lumen server"
    : settings.apiKey
      ? " Connected to Claude"
      : server
        ? " Lumen server · offline"
        : " Offline mode";
}

function applyTheme() {
  document.documentElement.dataset.theme = settings.theme;
}

function renderAttachments() {
  els.attachments.innerHTML = "";
  pendingImages.forEach((im, i) => {
    const chip = document.createElement("div");
    chip.className = "attach-chip";
    chip.innerHTML = `<img src="data:${im.media_type};base64,${im.data}" alt="attachment" /><button title="Remove">✕</button>`;
    chip.querySelector("button").onclick = () => {
      pendingImages.splice(i, 1);
      renderAttachments();
    };
    els.attachments.appendChild(chip);
  });
}

/** Resize large photos so requests stay small and fast. */
function readImage(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = reject;
    reader.onload = () => {
      const img = new Image();
      img.onerror = reject;
      img.onload = () => {
        const max = 1568;
        const scale = Math.min(1, max / Math.max(img.width, img.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
        const url = canvas.toDataURL("image/jpeg", 0.85);
        resolve({ media_type: "image/jpeg", data: url.split(",")[1] });
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

// Composer
els.composer.addEventListener("submit", (e) => {
  e.preventDefault();
  if (busy) {
    abortController?.abort();
    return;
  }
  send(els.input.value);
});

els.input.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    if (!busy) send(els.input.value);
  }
});
els.input.addEventListener("input", autoGrow);

els.file.addEventListener("change", async () => {
  for (const f of els.file.files) {
    try {
      pendingImages.push(await readImage(f));
    } catch {
      alert("Couldn't read that image.");
    }
  }
  els.file.value = "";
  renderAttachments();
});

// Paste images straight into the box
els.input.addEventListener("paste", async (e) => {
  const files = [...(e.clipboardData?.files || [])].filter((f) => f.type.startsWith("image/"));
  if (!files.length) return;
  e.preventDefault();
  for (const f of files) pendingImages.push(await readImage(f));
  renderAttachments();
});

// Modes
els.modes?.addEventListener("click", (e) => {
  const btn = e.target.closest(".mode");
  if (btn) setMode(btn.dataset.mode);
  els.input.focus();
});

// Sidebar
els.newChat.addEventListener("click", newChat);
els.menu.addEventListener("click", () => els.sidebar.classList.toggle("open"));
els.chat.addEventListener("click", () => els.sidebar.classList.remove("open"));

// Theme
els.theme.addEventListener("click", () => {
  settings.theme = settings.theme === "light" ? "dark" : "light";
  saveSettings();
  applyTheme();
});

// Settings modal
const openSettings = () => {
  els.keyInput.value = settings.apiKey;
  els.effortInput.value = settings.effort || "medium";
  els.autoRunInput.checked = settings.autoRun !== false;
  $("#helpStart").hidden = false;
  $("#helpMore").hidden = true;
  els.modal.hidden = false;
  $("#getHelpBtn").focus();
};
const closeSettings = () => (els.modal.hidden = true);

els.settingsBtn.addEventListener("click", openSettings);
const showHelp = (more) => {
  $("#helpStart").hidden = more;
  $("#helpMore").hidden = !more;
};
$("#getHelpBtn").addEventListener("click", () => showHelp(true));
$("#helpBack").addEventListener("click", () => showHelp(false));
$("#closeHelp").addEventListener("click", closeSettings);
$("#helpDone").addEventListener("click", closeSettings);
els.cancel.addEventListener("click", closeSettings);
els.modal.addEventListener("click", (e) => e.target === els.modal && closeSettings());
document.addEventListener("keydown", (e) => e.key === "Escape" && closeSettings());

els.save.addEventListener("click", () => {
  const key = els.keyInput.value.trim();
  if (key !== settings.apiKey) client = null; // rebuild client with the new key
  settings.apiKey = key;
  settings.effort = els.effortInput.value;
  settings.autoRun = els.autoRunInput.checked;
  saveSettings();
  updateStatus();
  closeSettings();
});

els.clearAll.addEventListener("click", () => {
  if (!confirm("Delete all chats? This can't be undone.")) return;
  chats = [];
  currentId = null;
  saveChats();
  renderChat();
  renderHistory();
  closeSettings();
});

/* ---------- Start ---------- */
applyTheme();
updateStatus();
checkServer(true); // switches to the Lumen API server when this page is served by it
setMode("general");
renderHistory();
renderChat();
