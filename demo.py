"""Demo: send sample requests through the router and print each solution.
Drawings are also saved to output/.

  python demo.py                       run the built-in samples
  python demo.py "solve 3x + 2 = 11"   solve your own request
"""
import sys
from pathlib import Path

from lumen.router import solve

OUT_DIR = Path(__file__).resolve().parent / "output"

SAMPLES = [
    "Explain how to solve 2x² + 5x − 3 = 0 step by step.",
    "What is 12*(3+4)^2 - 7?",
    "Solve 5(y - 2) = 3y + 4",
    "Solve x^3 - 6x^2 + 11x - 6 = 0",
    "Draw a cozy cabin in snowy mountains at sunset, with a glowing window.",
    "Draw a beach with the ocean at night",
    "Write a JavaScript function that checks if a string is a palindrome, with comments.",
    "Write a Python function for the Fibonacci sequence",
    "What are some good ways to stay focused while studying?",
]


def line(ch="─"):
    print(ch * 72)


def run(prompt, i):
    result = solve({"prompt": prompt})
    line("═")
    print(f"#{i + 1}  INPUT:  {prompt}")
    print(f"    ROUTE:  {result['type']}  ({result['source']}, {result['ms']} ms)")
    line()
    if result["type"] == "drawing":
        OUT_DIR.mkdir(exist_ok=True)
        file = OUT_DIR / f"drawing-{i + 1}.svg"
        file.write_text(result["svg"], encoding="utf-8")
        print(f"OUTPUT: {result['caption']}")
        print(f"        SVG saved → {file}  ({len(result['svg']) / 1024:.1f} KB)")
    else:
        print("OUTPUT:\n" + result["markdown"])
    if result.get("answer"):
        print(f"\n>>> ANSWER: {result['answer']}")


if __name__ == "__main__":
    custom = " ".join(sys.argv[1:]).strip()
    print("Lumen demo — offline solvers\n")
    for i, p in enumerate([custom] if custom else SAMPLES):
        run(p, i)
    line("═")
