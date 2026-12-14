"""AI website: a Flask chat app powered by Claude.

Run:  python index.py   then open http://127.0.0.1:5000
"""
import json

import anthropic
from flask import Flask, Response, jsonify, render_template, request

from API import MODES

MODEL = "claude-opus-5-5"

app = Flask(__name__)
client = anthropic.Anthropic()  # reads ANTHROPIC_API_KEY (or an `ant auth login` profile)


@app.get("/")
def home():
    modes = {key: {"name": m.NAME, "icon": m.ICON} for key, m in MODES.items()}
    return render_template("index.html", modes=modes)


@app.post("/api/chat")
def chat():
    data = request.get_json(silent=True) or {}
    mode = MODES.get(data.get("mode"), MODES["code"])
    messages = [
        {"role": m["role"], "content": str(m["content"])}
        for m in data.get("messages", [])
        if m.get("role") in ("user", "assistant") and m.get("content")
    ]
    if not messages or messages[-1]["role"] != "user":
        return jsonify(error="Send at least one user message."), 400

    def generate():
        # Figure studies are generated locally so this mode works without an API key.
        if mode is MODES["nudes"]:
            try:
                result = mode.draw(messages[-1]["content"])
                text = f"```svg\n{result['svg']}\n```\n\n{result['caption']}"
                yield f"data: {json.dumps({'text': text})}\n\n"
            except ValueError as e:
                yield f"data: {json.dumps({'error': str(e)})}\n\n"
            except Exception:
                app.logger.exception("Local figure drawing failed")
                yield f"data: {json.dumps({'error': 'Could not draw the figure. Please try again.'})}\n\n"
            yield "data: [DONE]\n\n"
            return

        # Server-Sent Events: each chunk of text is sent as soon as Claude writes it.
        try:
            with client.messages.stream(
                model=MODEL,
                max_tokens=16000,
                system=mode.SYSTEM_PROMPT,
                output_config={"effort": "low"},  # fast, chatty replies
                messages=messages,
            ) as stream:
                for text in stream.text_stream:
                    yield f"data: {json.dumps({'text': text})}\n\n"
                final = stream.get_final_message()
            if final.stop_reason == "refusal":
                yield f"data: {json.dumps({'error': 'Claude declined to answer that.'})}\n\n"
        except (anthropic.AuthenticationError, TypeError):
            # TypeError: the SDK found no credentials at all.
            yield f"data: {json.dumps({'error': 'No valid API key. Set ANTHROPIC_API_KEY.'})}\n\n"
        except anthropic.RateLimitError:
            yield f"data: {json.dumps({'error': 'Rate limited. Try again in a moment.'})}\n\n"
        except anthropic.APIStatusError as e:
            yield f"data: {json.dumps({'error': f'API error: {e.message}'})}\n\n"
        except anthropic.APIConnectionError:
            yield f"data: {json.dumps({'error': 'Network error reaching the API.'})}\n\n"
        yield "data: [DONE]\n\n"

    return Response(generate(), mimetype="text/event-stream")


if __name__ == "__main__":
    app.run(debug=True)
