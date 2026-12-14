# Lumen AI (Python version)

The Lumen website with a Python (Flask) server in place of the original Node.js one.
Answers come from Google Gemini. The key is kept in the private file `.env` in this folder
(`GEMINI_API_KEY=...`), which the server loads by itself. Without a key, the built-in offline
solvers still handle math, drawings and code.

```
app.py              Flask server: /api/health, /api/solve, /api/chat (+ serves the website)
demo.py             runs sample requests and prints each solution
lumen/
  ai.py             Google Gemini client (reads the key from .env; retries when Gemini is busy)
  router.py         classify() picks math / drawing / code / general, solve() runs it
  prompts.py        maps the site's tabs onto request types
  http_utils.py     request validation
  safe_svg.py       removes scripts, event handlers and external links from SVGs
  jsnum.py          JavaScript-style number formatting (matches the original's output)
  handlers/
    math_solver.py  parser + exact solver (arithmetic, linear, quadratic, numeric roots)
    drawing.py      SVG pictures (offline scene composer)
    code.py         code answers (vetted snippets that are run for real output)
    general.py      everyday questions (explains what works offline)
    agent.py        🤖 Agent tab: Gemini's managed Antigravity agent (own sandbox, web search, runs code)
site/               the website: index.html, style.css and the browser scripts
_old_version/       the earlier, simpler Python app that was in this folder
```

## Run it

```bash
cd "AI Python "
source .venv/bin/activate
pip install -r requirements.txt
python app.py                       # open http://127.0.0.1:3000
python demo.py                      # print the sample solutions
python demo.py "solve 3x + 2 = 11"  # solve your own request
```

Optional settings: `GEMINI_MODEL` (default `gemini-3.8-flash`), `PORT` (default 3000), `HOST`.

## Agent mode

The 🤖 Agent tab sends the request to Gemini's managed agent (`antigravity-preview-09-2026`). It runs in a
Linux sandbox on Google's side: it can search the web, read pages, write and run code and keep files.
Follow-up messages in the same chat continue in the same sandbox. Replies take longer (often 15–60 s,
sometimes minutes) and use more tokens than the other modes, so each request is capped.

Optional settings: `AGENT_MAX_TOKENS` (default 150000 per request), `GEMINI_AGENT_MODEL`, `GEMINI_AGENT`.
Docs: https://aistudio.google.com/docs/managed-agents-quickstart

## Safety notes

- The Gemini key stays on the server: it is never sent to the browser, and the server never serves `.env`.
- The server only runs the built-in snippets in `lumen/handlers/code.py`. It never runs code sent by a user.
- Every SVG goes through `sanitize_svg()` before it is returned.
- The server listens on 127.0.0.1 by default, limits request bodies to 15 MB and serves only the site's own files.
