"""Google Gemini client — the API key lives on the server, never in the browser.

The key is read from GEMINI_API_KEY (or GOOGLE_API_KEY). If neither is set, it is loaded
from the private file `.env` in the project folder (a line like GEMINI_API_KEY=...).
Optional: GEMINI_MODEL to pick another model.
"""
import base64
import os
import time
from pathlib import Path

ENV_FILE = Path(__file__).resolve().parent.parent / ".env"


def _load_env_file():
    """Read KEY=value lines from .env without overriding variables that are already set."""
    if not ENV_FILE.is_file():
        return
    for line in ENV_FILE.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip().strip("\"'"))


_load_env_file()

MODEL = os.environ.get("GEMINI_MODEL", "gemini-3.8-flash")

# Set to False to force offline mode even when a key is present.
AI_ENABLED = True

# "Response depth" in the site's Settings → Gemini's thinking level.
EFFORT_TO_THINKING = {"low": "LOW", "medium": "MEDIUM", "high": "HIGH"}
BLOCKED = {"SAFETY", "PROHIBITED_CONTENT", "BLOCKLIST", "SPII", "IMAGE_SAFETY", "IMAGE_PROHIBITED_CONTENT", "RECITATION"}

_client = None


def has_ai() -> bool:
    """True when the server has credentials to call Gemini."""
    return AI_ENABLED and bool(os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY"))


def _get_client():
    global _client
    if _client is None:
        # Imported lazily so the offline solvers work even without the google-genai package.
        from google import genai

        _client = genai.Client(api_key=os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY"))
    return _client


def daily_quota_retry(err):
    """If err is Gemini's "daily free quota used up" 429, return the wait in seconds (or 0 if unknown); else None."""
    if getattr(err, "code", None) != 429:
        return None
    text = str(err)
    if "PerDay" not in text and "per day" not in text:
        return None
    for detail in (getattr(err, "details", None) or {}).get("error", {}).get("details", []):
        delay = str(detail.get("retryDelay", ""))
        if delay.endswith("s"):
            try:
                return int(float(delay[:-1]))
            except ValueError:
                pass
    return 0


def _stream_with_retry(contents, config, attempts=3):
    """Stream from Gemini. If it is busy (5xx / 429) before any text arrives, wait and try again."""
    from google.genai import errors

    for attempt in range(attempts):
        started = False
        try:
            for chunk in _get_client().models.generate_content_stream(model=MODEL, contents=contents, config=config):
                started = True
                yield chunk
            return
        except errors.APIError as err:
            # Retrying can't help once the daily quota is used up, so don't.
            busy = err.code in (429, 500, 502, 503, 504) and daily_quota_retry(err) is None
            if started or not busy or attempt == attempts - 1:
                raise
            time.sleep(1.5 * (attempt + 1))


def ask_ai(system, contents, effort="medium", on_text=None):
    """Ask Gemini, streaming. Pass on_text to receive text as it arrives."""
    from google.genai import types

    config = types.GenerateContentConfig(
        system_instruction=system,
        max_output_tokens=64000,
        thinking_config=types.ThinkingConfig(thinking_level=EFFORT_TO_THINKING.get(effort or "medium", "MEDIUM")),
    )
    parts, finish, blocked = [], None, None
    for chunk in _stream_with_retry(contents, config):
        if chunk.prompt_feedback and chunk.prompt_feedback.block_reason:
            blocked = chunk.prompt_feedback.block_reason
        if chunk.candidates and chunk.candidates[0].finish_reason:
            finish = chunk.candidates[0].finish_reason
        text = chunk.text
        if text:
            parts.append(text)
            if on_text:
                on_text(text)

    text = "".join(parts)
    reason = getattr(finish, "name", str(finish)) if finish else None
    note = ""
    if blocked or reason in BLOCKED:
        note = "\n\n_I can't help with that request. Try rephrasing or asking something else._"
    elif reason == "MAX_TOKENS":
        note = "\n\n_(Response was cut off because it got too long.)_"
    if note:
        text += note
        if on_text:
            on_text(note)
    return {"text": text, "stop_reason": reason, "model": MODEL}


def to_api_messages(history=None, prompt="", images=None):
    """Turn the site's chat format into Gemini contents (images become inline image parts)."""
    from google.genai import types

    contents = [
        types.Content(role="model" if m["role"] == "assistant" else "user",
                      parts=[types.Part.from_text(text=str(m["content"]))])
        for m in (history or [])
        if isinstance(m, dict) and m.get("role") in ("user", "assistant") and m.get("content")
    ]
    parts = [types.Part.from_bytes(data=base64.b64decode(im["data"]), mime_type=im["media_type"]) for im in (images or [])]
    parts.append(types.Part.from_text(text=prompt or "Please help me with this."))
    contents.append(types.Content(role="user", parts=parts))
    return contents
