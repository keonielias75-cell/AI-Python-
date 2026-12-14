/* =========================================================
   Lumen AI — code runner
   Runs code from answers and prints the output right under it.
   - JavaScript: in a Web Worker (stopped after 5 s, so infinite loops
     can't freeze the page), or in a sandboxed iframe when the code
     uses the page (document, window, alert, canvas…)
   - HTML / SVG: live preview in a sandboxed iframe
   - Python: Pyodide (Python compiled to WebAssembly) in a Web Worker
   Sandboxed iframes get no access to this page or its saved data.
   ========================================================= */
(function () {
  "use strict";

  const KINDS = { javascript: "js", js: "js", node: "js", jsx: null, html: "html", svg: "html", python: "py", py: "py", python3: "py" };
  const PYODIDE = "https://cdn.jsdelivr.net/pyodide/v0.26.4/full/";
  const JS_TIMEOUT = 5000;
  const PY_TIMEOUT_FIRST = 90000; // includes downloading Python
  const PY_TIMEOUT = 20000;

  const kindOf = (lang) => KINDS[String(lang || "").toLowerCase()] || null;
  const uid = () => Math.random().toString(36).slice(2) + Date.now().toString(36);
  const usesPage = (code) => /\b(document|window|alert|prompt|confirm|localStorage|canvas|requestAnimationFrame|innerHTML)\b/.test(code);

  /* Console capture, injected ahead of the user's code in workers and iframes. */
  function shim(id) {
    return `(function () {
  var RUN_ID = ${JSON.stringify(id)};
  var send = typeof window === "undefined"
    ? function (m) { postMessage(m); }
    : function (m) { parent.postMessage(m, "*"); };
  function fmt(v) {
    if (typeof v === "string") return v;
    if (typeof v === "number" || typeof v === "boolean" || v === null) return String(v);
    if (v === undefined) return "undefined";
    if (typeof v === "bigint") return v + "n";
    if (typeof v === "symbol") return v.toString();
    if (typeof v === "function") return "[Function " + (v.name || "anonymous") + "]";
    if (v instanceof Error) return v.name + ": " + v.message;
    if (v instanceof Map) v = { Map: Array.from(v.entries()) };
    else if (v instanceof Set) v = { Set: Array.from(v) };
    try { var s = JSON.stringify(v, null, 2); return s === undefined ? String(v) : s; } catch (e) { return String(v); }
  }
  function out(type) {
    return function () { send({ __lumen: true, id: RUN_ID, type: type, text: Array.prototype.map.call(arguments, fmt).join(" ") }); };
  }
  console.log = console.info = console.debug = console.table = console.dir = out("log");
  console.warn = out("warn");
  console.error = out("error");
  self.__lumenDone = function () { send({ __lumen: true, id: RUN_ID, type: "done" }); };
  self.addEventListener("error", function (e) {
    send({ __lumen: true, id: RUN_ID, type: "error", text: (e.message || "Error") + (typeof window !== "undefined" && e.lineno ? " (line " + e.lineno + ")" : "") });
  });
  self.addEventListener("unhandledrejection", function (e) { send({ __lumen: true, id: RUN_ID, type: "error", text: "Uncaught (in promise) " + fmt(e.reason) }); });
})();`;
  }

  /* ---------------- Output panel ---------------- */
  function createPanel(kind, rerun) {
    const el = document.createElement("div");
    el.className = "run-output";
    const title = kind === "html" ? "Live preview" : kind === "py" ? "Python output" : "Output";
    el.innerHTML = `
      <div class="run-head">
        <span class="run-title">▶ ${title}</span>
        <span class="run-status"><span class="spinner"></span><span class="run-status-text">Running…</span></span>
        <span class="run-spacer"></span>
        <button data-act="stop">■ Stop</button>
        <button data-act="rerun" hidden>↻ Run again</button>
        <button data-act="full" hidden>⛶ Full screen</button>
        <button data-act="copy">Copy</button>
        <button data-act="close" title="Close">✕</button>
      </div>
      <pre class="run-log" hidden></pre>`;
    const log = el.querySelector(".run-log");
    const statusEl = el.querySelector(".run-status");
    const statusText = el.querySelector(".run-status-text");
    const btn = (a) => el.querySelector(`[data-act="${a}"]`);
    const started = performance.now();
    let lines = 0, frame = null, finished = false;

    const ui = {
      el,
      onStop: null,
      line(type, text) {
        log.hidden = false;
        const span = document.createElement("span");
        span.className = "line " + (type || "log");
        span.textContent = String(text).replace(/\n$/, "") + "\n";
        log.appendChild(span);
        if (++lines > 2000) log.firstChild.remove();
        log.scrollTop = log.scrollHeight;
      },
      status(text) { statusText.textContent = text; },
      mountFrame(f) {
        frame = f;
        const box = document.createElement("div");
        box.className = "run-frame-box" + (kind === "html" ? "" : " small");
        box.appendChild(f);
        el.insertBefore(box, log);
        btn("full").hidden = false;
      },
      done(state) {
        if (finished) return;
        finished = true;
        statusEl.classList.remove("ok", "bad");
        statusEl.querySelector(".spinner")?.remove();
        const ms = Math.round(performance.now() - started);
        if (state === "ok") {
          statusEl.classList.add("ok");
          statusText.textContent = kind === "html" ? "✓ Loaded" : `✓ Finished in ${ms < 1000 ? ms + " ms" : (ms / 1000).toFixed(1) + " s"}`;
          if (!lines && !frame) ui.line("muted", kind === "py" ? "(No output. Use print() to show values.)" : "(No output. Use console.log() to show values.)");
        } else {
          statusEl.classList.add("bad");
          statusText.textContent = state === "timeout" ? "⏱ Stopped (took too long)" : state === "stopped" ? "■ Stopped" : "✗ Error";
        }
        btn("stop").hidden = true;
        btn("rerun").hidden = false;
      },
    };

    el.querySelector(".run-head").addEventListener("click", (e) => {
      const act = e.target.closest("button")?.dataset.act;
      if (act === "stop") { ui.onStop?.("stopped"); ui.done("stopped"); }
      if (act === "rerun") rerun();
      if (act === "full") frame?.requestFullscreen?.();
      if (act === "copy") {
        navigator.clipboard.writeText(log.textContent);
        e.target.textContent = "Copied!";
        setTimeout(() => (e.target.textContent = "Copy"), 1400);
      }
      if (act === "close") { ui.onStop?.("closed"); el.remove(); }
    });
    return ui;
  }

  /* ---------------- JavaScript in a worker ---------------- */
  function runJsWorker(code, ui) {
    const id = uid();
    const src = shim(id) + "\n(async () => {\n" + code + "\n})().catch(function (e) { console.error(e); }).finally(function () { self.__lumenDone(); });\n";
    const url = URL.createObjectURL(new Blob([src], { type: "text/javascript" }));
    let worker;
    try {
      worker = new Worker(url);
    } catch (err) {
      ui.line("error", "Couldn't start the code runner: " + err.message);
      ui.done("error");
      return;
    }
    let finished = false, linger = null;
    const finish = (state) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      clearTimeout(linger);
      worker.terminate();
      URL.revokeObjectURL(url);
      ui.done(state);
    };
    const timer = setTimeout(() => {
      ui.line("error", `Stopped after ${JS_TIMEOUT / 1000} seconds. Is there an infinite loop?`);
      finish("timeout");
    }, JS_TIMEOUT);
    worker.onmessage = (e) => {
      const d = e.data;
      if (!d || !d.__lumen) return;
      if (d.type === "done") linger = setTimeout(() => finish("ok"), 1500); // let short timers finish
      else ui.line(d.type, d.text);
    };
    worker.onerror = (e) => {
      e.preventDefault();
      ui.line("error", e.message || "Script error");
      finish("error");
    };
    ui.onStop = () => finish("stopped");
  }

  /* ---------------- HTML (or page-using JS) in a sandboxed iframe ---------------- */
  function runInFrame(html, ui) {
    const id = uid();
    const inject = "<script>" + shim(id) + "<\/script>";
    let doc;
    if (/<head(\s[^>]*)?>/i.test(html)) doc = html.replace(/<head(\s[^>]*)?>/i, (m) => m + inject);
    else if (/<html(\s[^>]*)?>/i.test(html)) doc = html.replace(/<html(\s[^>]*)?>/i, (m) => m + inject);
    else doc = inject + html;

    const frame = document.createElement("iframe");
    // No allow-same-origin: the preview can't read this page or its saved API key.
    frame.setAttribute("sandbox", "allow-scripts allow-forms allow-modals allow-popups");
    frame.setAttribute("title", "Code preview");
    frame.srcdoc = doc;

    const onMsg = (e) => {
      if (e.source !== frame.contentWindow) return;
      const d = e.data;
      if (!d || !d.__lumen || d.id !== id) return;
      if (d.type === "done") ui.done("ok");
      else ui.line(d.type, d.text);
    };
    window.addEventListener("message", onMsg);
    frame.addEventListener("load", () => setTimeout(() => ui.done("ok"), 50));
    ui.mountFrame(frame);
    ui.onStop = () => {
      window.removeEventListener("message", onMsg);
      frame.srcdoc = "";
    };
  }

  function jsPage(code) {
    const safe = code.replace(/<\/script/gi, "<\\/script");
    return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>body{font-family:system-ui,sans-serif;margin:12px;color:#1a1d26}</style>
<script>window.alert=function(m){console.log("[alert] "+m)};<\/script></head><body>
<script>${safe}<\/script>
<script>__lumenDone()<\/script></body></html>`;
  }

  /* ---------------- Python with Pyodide ---------------- */
  const PY_WORKER_SRC = `
importScripts(${JSON.stringify(PYODIDE + "pyodide.js")});
let pyodide = null;
let chain = Promise.resolve();
async function run({ id, code }) {
  const send = (type, text) => postMessage({ __lumen: true, id, type, text });
  try {
    if (!pyodide) {
      send("status", "Loading Python… (first run downloads ~10 MB)");
      pyodide = await loadPyodide({ indexURL: ${JSON.stringify(PYODIDE)} });
      try { pyodide.setStdin({ error: true }); } catch (e) {}
    }
    pyodide.setStdout({ batched: (t) => send("log", t) });
    pyodide.setStderr({ batched: (t) => send("error", t) });
    send("status", "Running…");
    await pyodide.loadPackagesFromImports(code);
    const result = await pyodide.runPythonAsync(code);
    if (result !== undefined && result !== null) {
      send("result", String(result));
      if (result.destroy) result.destroy();
    }
  } catch (err) {
    const lines = String((err && err.message) || err).trim().split("\\n");
    const start = lines.findIndex((l) => l.includes('File "<exec>"'));
    send("error", (start > 0 ? ["Traceback (most recent call last):"].concat(lines.slice(start)) : lines).join("\\n"));
  }
  send("done");
}
self.onmessage = (e) => { chain = chain.then(() => run(e.data)); };
`;

  let py = null; // { worker, loaded, handlers }

  function runPython(code, ui) {
    if (!py) {
      const url = URL.createObjectURL(new Blob([PY_WORKER_SRC], { type: "text/javascript" }));
      const p = { worker: new Worker(url), loaded: false, handlers: new Map() };
      p.worker.onmessage = (e) => p.handlers.get(e.data?.id)?.(e.data);
      p.worker.onerror = (e) => {
        e.preventDefault();
        killPy(p, "Python couldn't load. Check your internet connection. " + (e.message || ""));
      };
      py = p;
    }
    const p = py;
    const id = uid();
    let finished = false;
    const finish = (state) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      p.handlers.delete(id);
      ui.done(state);
    };
    p.handlers.set(id, (d) => {
      if (d.type === "done") { p.loaded = true; finish("ok"); }
      else if (d.type === "status") ui.status(d.text);
      else if (d.type === "fatal") { ui.line("error", d.text); finish("error"); }
      else ui.line(d.type, d.text);
    });
    const limit = p.loaded ? PY_TIMEOUT : PY_TIMEOUT_FIRST;
    const timer = setTimeout(() => {
      ui.line("error", `Stopped after ${limit / 1000} seconds. Is there an infinite loop?`);
      killPy(p, "Python was restarted.", id);
      finish("timeout");
    }, limit);
    ui.onStop = () => { killPy(p, "Python was restarted.", id); finish("stopped"); };
    p.worker.postMessage({ id, code });
  }

  /** Stop the Python worker; every other run waiting on it gets an error. */
  function killPy(p, message, exceptId) {
    p.worker.terminate();
    if (py === p) py = null;
    for (const [hid, h] of [...p.handlers]) if (hid !== exceptId) h({ type: "fatal", text: message });
  }

  /* ---------------- Public API ---------------- */
  function run(lang, code, anchor) {
    const kind = kindOf(lang);
    if (!kind) return;
    const old = anchor.nextElementSibling;
    if (old && old.classList.contains("run-output")) { old.__ui?.onStop?.("closed"); old.remove(); }

    const ui = createPanel(kind, () => run(lang, code, anchor));
    ui.el.__ui = ui;
    anchor.after(ui.el);

    if (kind === "py") runPython(code, ui);
    else if (kind === "html") runInFrame(code, ui);
    else if (usesPage(code)) runInFrame(jsPage(code), ui);
    else runJsWorker(code, ui);
  }

  window.CodeRunner = { kindOf, run };
})();
