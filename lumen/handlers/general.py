"""General handler — everyday questions, writing, study help.
Uses Gemini when the server has a key; offline it says what it *can* do.
"""
from ..ai import ask_ai, has_ai, to_api_messages
from ..prompts import SYSTEM_PROMPTS


def handle_general(prompt="", images=None, history=None, effort=None, on_text=None, **_):
    if has_ai():
        text = ask_ai(SYSTEM_PROMPTS["general"], to_api_messages(history, prompt, images), effort, on_text)["text"]
        return {"type": "general", "source": "ai", "markdown": text}
    markdown = "\n".join([
        "Lumen runs **offline**, so I can't answer open questions.",
        "",
        "What still works offline:",
        "- **Math:** arithmetic and equations, e.g. `2x² + 5x − 3 = 0`",
        "- **Drawings:** describe a scene, e.g. *a cabin in snowy mountains at sunset*",
        "- **Code:** palindrome, FizzBuzz, factorial, Fibonacci, primes, sorting, and more",
    ])
    if on_text:
        on_text(markdown)
    return {"type": "general", "source": "offline", "markdown": markdown}
