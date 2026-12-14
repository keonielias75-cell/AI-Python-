"""Agent handler: Gemini's managed Antigravity agent (Interactions API, v1beta).

Unlike the other handlers, the agent runs on Google's side inside its own Linux sandbox: it can
search the web, read pages, write and run code, and keep files between turns. One request can
take minutes and use many tokens, so every run is capped (AGENT_MAX_TOKENS).

Conversation state lives in two ids that the site sends back on the next turn as `agent_state`:
  interaction_id  → previous_interaction_id  (the agent remembers the conversation)
  environment_id  → environment              (the same sandbox and files)

Settings (in .env or the environment, all optional):
  GEMINI_AGENT          agent id               (default antigravity-preview-09-2026)
  GEMINI_AGENT_MODEL    model the agent uses   (default: Google's default for the agent)
  AGENT_MAX_TOKENS      token cap per request  (default 150000)
Docs: https://aistudio.google.com/docs/managed-agents-quickstart
"""
import os

from ..ai import has_ai

AGENT = os.environ.get("GEMINI_AGENT", "antigravity-preview-09-2026")
AGENT_MODEL = os.environ.get("GEMINI_AGENT_MODEL", "").strip()
MAX_TOKENS = int(os.environ.get("AGENT_MAX_TOKENS", "150000"))

SYSTEM_INSTRUCTION = (
    "You are Lumen's agent mode. You work in a Linux sandbox and can search the web, read pages "
    "and write and run code. Do the task, then reply in Markdown: lead with the result, then a "
    "short summary of what you did. Name any files you created in the workspace."
)

# What to show in the chat while the agent works (step type → note).
STEP_NOTES = {
    "code_execution_call": "running code",
    "google_search_call": "searching the web",
    "url_context_call": "reading a web page",
    "function_call": "using a tool",
}

_client = None


def _get_client():
    global _client
    if _client is None:
        from google import genai

        _client = genai.Client(
            api_key=os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY"),
            http_options={"api_version": "v1beta"},
        )
    return _client


def _input(prompt, images):
    items = [{"type": "image", "data": im["data"], "mime_type": im["media_type"]} for im in (images or [])]
    items.append({"type": "text", "text": prompt or "Please help me with this."})
    return items


def _get(obj, name, default=None):
    """Read a field from an SDK object or a plain dict."""
    if isinstance(obj, dict):
        return obj.get(name, default)
    return getattr(obj, name, default)


def handle_agent(prompt="", images=None, history=None, effort=None, on_text=None, agent_state=None, **_):
    if not has_ai():
        text = ("Agent mode needs a Gemini API key on the server (GEMINI_API_KEY in `.env`). "
                "The other modes still work offline.")
        if on_text:
            on_text(text)
        return {"type": "agent", "source": "local", "markdown": text}

    emit = on_text or (lambda _t: None)
    config = {"type": "antigravity", "max_total_tokens": MAX_TOKENS}
    if AGENT_MODEL:
        config["model"] = AGENT_MODEL
    state = agent_state if isinstance(agent_state, dict) else {}
    request = {
        "agent": AGENT,
        "input": _input(prompt, images),
        "system_instruction": SYSTEM_INSTRUCTION,
        "agent_config": config,
        "environment": {"type": "remote"},
    }
    if state.get("interaction_id") and state.get("environment_id"):
        request["previous_interaction_id"] = state["interaction_id"]
        request["environment"] = state["environment_id"]  # same sandbox, same files

    client = _get_client()
    parts, interaction_id, status, last_note = [], None, None, None
    for event in client.interactions.create(**request, stream=True):
        kind = _get(event, "event_type")
        if kind in ("interaction.created", "interaction.completed"):
            it = _get(event, "interaction")
            interaction_id = _get(it, "id") or interaction_id
            status = _get(it, "status") or status
        elif kind == "interaction.status_update":
            status = _get(event, "status") or status
        elif kind == "step.start":
            note = STEP_NOTES.get(_get(_get(event, "step"), "type"))
            if note and note != last_note:
                emit(f"_⚙️ {note}…_\n\n")
                last_note = note
        elif kind == "step.delta":
            delta = _get(event, "delta")
            text = _get(delta, "text")
            if _get(delta, "type") == "text" and text:
                parts.append(text)
                emit(text)
                last_note = None
        elif kind == "error":
            err = _get(event, "error")
            raise RuntimeError(f"Agent error: {_get(err, 'message') or err}")

    # The stream doesn't carry the sandbox id: read it (and the final status) from the stored interaction.
    environment_id = state.get("environment_id")
    if interaction_id:
        final = client.interactions.get(id=interaction_id)
        environment_id = _get(final, "environment_id") or environment_id
        status = _get(final, "status") or status
        if not parts and _get(final, "output_text"):
            parts.append(final.output_text)
            emit(final.output_text)

    status = getattr(status, "value", status)
    note = ""
    if status == "incomplete":
        note = f"\n\n_(Stopped at the {MAX_TOKENS:,}-token limit for one request. Send “continue” to keep going.)_"
    elif status == "failed":
        note = "\n\n_(The agent run failed. Please try again.)_"
    elif not parts:
        note = "_The agent finished without a text reply._"
    if note:
        emit(note)
    text = "".join(parts) + note
    return {
        "type": "agent", "source": "ai", "markdown": text, "status": status,
        "agent": {"interaction_id": interaction_id, "environment_id": environment_id},
    }
