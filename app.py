"""Lumen AI — Python server (Flask).

  GET  /api/health   → { ok, ai, model }      is Gemini available?
  POST /api/solve    → JSON result            one-shot answer
  POST /api/chat     → Server-Sent Events     streamed answer for the chat UI
  GET  /*            → the website (site/index.html + its css/js files)

Request body for /api/solve and /api/chat:
{ "prompt": "...", "type": "auto|math|drawing|code|general|agent",
  "mode": "general|homework|image|code|agent", "images": [{media_type, data}],
  "history": [{role, content}], "effort": "low|medium|high",
  "agent_state": {interaction_id, environment_id} }   ← agent mode only: ids from the last agent reply

Run:  python app.py      then open http://127.0.0.1:3000
"""
import json
import os
import queue
import threading
from pathlib import Path

from flask import Flask, Response, jsonify, request, send_from_directory
from werkzeug.exceptions import HTTPException, RequestEntityTooLarge

from lumen.ai import MODEL, daily_quota_retry, has_ai
from lumen.http_utils import MAX_BODY, validate_request
from lumen.router import classify, solve

SITE_DIR = Path(__file__).resolve().parent / "site"
# Website files the server may send; nothing else is served.
STATIC = {"index.html", "style.css", "script.js", "solver.js", "runner.js", "sketch-list.js"}

app = Flask(__name__, static_folder=None)
app.config["MAX_CONTENT_LENGTH"] = MAX_BODY  # room for an attached homework photo


def friendly_error(err):
    status = getattr(err, "code", None) or getattr(err, "status_code", None)
    if status in (401, 403):
        return 502, "The server's Gemini API key was rejected."
    if status == 429:
        wait = daily_quota_retry(err)
        if wait is not None:
            hours, minutes = wait // 3600, (wait % 3600) // 60
            when = f" in about {hours}h {minutes}m" if wait else " tomorrow"
            return 429, ("Today's free Gemini limit is used up (the free tier allows 20 requests a day). "
                         f"Try again{when}, or turn on billing for the API key in Google AI Studio.")
        return 429, "Too many requests right now. Wait a moment and try again."
    if status in (500, 502, 503, 504, 529):
        return 503, "Gemini is busy right now. Please try again shortly."
    if status in (400, 413):
        return status, str(getattr(err, "message", None) or err)
    return 500, "Something went wrong while solving this request."


def read_body():
    body = request.get_json(silent=True)
    if body is None and request.get_data():
        return None, (jsonify(error="Body must be valid JSON"), 400)
    body = body if body is not None else {}
    problem = validate_request(body)
    if problem:
        return None, (jsonify(error=problem), 400)
    return body, None


@app.get("/api/health")
def health():
    return jsonify(ok=True, ai=has_ai(), model=MODEL, provider="gemini")


@app.post("/api/solve")
def api_solve():
    body, error = read_body()
    if error:
        return error
    try:
        return jsonify(solve(body))
    except Exception as err:  # noqa: BLE001 — report a friendly message, log the rest
        app.logger.exception("solve failed")
        status, message = friendly_error(err)
        return jsonify(error=message), status


@app.post("/api/chat")
def api_chat():
    body, error = read_body()
    if error:
        return error

    events = queue.Queue()

    def work():
        try:
            result = solve(body, lambda delta: events.put({"type": "text", "text": delta}))
            result.pop("markdown", None)  # text was already streamed
            # The result's own "type" (math, drawing, agent…) goes in "kind" so it can't overwrite "done".
            events.put({**result, "type": "done", "kind": result.get("type")})
        except Exception as err:  # noqa: BLE001
            app.logger.exception("chat failed")
            events.put({"type": "error", "error": friendly_error(err)[1]})
        events.put(None)

    def stream():
        yield f"data: {json.dumps({'type': 'start', 'kind': classify(body)})}\n\n"
        threading.Thread(target=work, daemon=True).start()
        while (event := events.get()) is not None:
            yield f"data: {json.dumps(event, ensure_ascii=False)}\n\n"

    return Response(stream(), mimetype="text/event-stream", headers={"Cache-Control": "no-cache"})


@app.route("/api/<path:rest>", methods=["GET", "POST", "PUT", "DELETE", "PATCH"])
def api_unknown(rest):
    return jsonify(error=f"No route for {request.method} /api/{rest}"), 404


@app.get("/")
@app.get("/<path:name>")
def site(name="index.html"):
    if name not in STATIC or not (SITE_DIR / name).is_file():
        return jsonify(error="Not found"), 404
    return send_from_directory(SITE_DIR, name)


@app.errorhandler(RequestEntityTooLarge)
def too_large(_):
    return jsonify(error="Request body too large"), 413


@app.errorhandler(HTTPException)
def http_error(err):
    if err.code == 405:
        return jsonify(error="Method not allowed"), 405
    return jsonify(error=err.description), err.code


if __name__ == "__main__":
    host = os.environ.get("HOST", "127.0.0.1")
    port = int(os.environ.get("PORT", 3000))
    print(f"Lumen on http://{host}:{port}  (Gemini: {'on, ' + MODEL if has_ai() else 'off, offline solvers only'})")
    app.run(host=host, port=port, threaded=True)
