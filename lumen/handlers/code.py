"""Code handler
- With Gemini: Gemini writes / explains / debugs the code
- Offline: a library of vetted solutions (JS + Python) that are
  RUN against sample inputs so the reply includes real output.
Only these built-in snippets are ever executed — code written by
Gemini or sent by a user is never run on the server.
"""
import json
import re
import shutil
import subprocess
import sys

from ..ai import ask_ai, has_ai, to_api_messages
from ..prompts import SYSTEM_PROMPTS

LIBRARY = [
    {
        "id": "palindrome",
        "keywords": ["palindrome"],
        "title": "Palindrome checker",
        "explain": "Lower-case the text, keep only letters and digits, then compare it with its reverse.",
        "js": {"fn": "isPalindrome", "code": '''/**
 * Returns true if text reads the same forwards and backwards,
 * ignoring case, spaces and punctuation.
 */
function isPalindrome(text) {
  const clean = text.toLowerCase().replace(/[^a-z0-9]/g, "");
  return clean === [...clean].reverse().join("");
}'''},
        "py": {"fn": "is_palindrome", "code": '''def is_palindrome(text: str) -> bool:
    """True if text reads the same forwards and backwards (ignores case/punctuation)."""
    clean = "".join(ch for ch in text.lower() if ch.isalnum())
    return clean == clean[::-1]'''},
        "tests": [["racecar"], ["A man, a plan, a canal: Panama"], ["hello"]],
    },
    {
        "id": "fizzbuzz",
        "keywords": ["fizzbuzz", "fizz buzz"],
        "title": "FizzBuzz",
        "explain": "Check divisibility by 15 first, then 3, then 5.",
        "js": {"fn": "fizzBuzz", "code": '''function fizzBuzz(n) {
  const out = [];
  for (let i = 1; i <= n; i++) {
    out.push(i % 15 === 0 ? "FizzBuzz" : i % 3 === 0 ? "Fizz" : i % 5 === 0 ? "Buzz" : String(i));
  }
  return out.join(" ");
}'''},
        "py": {"fn": "fizz_buzz", "code": '''def fizz_buzz(n: int) -> str:
    out = []
    for i in range(1, n + 1):
        out.append("FizzBuzz" if i % 15 == 0 else "Fizz" if i % 3 == 0 else "Buzz" if i % 5 == 0 else str(i))
    return " ".join(out)'''},
        "tests": [[15]],
    },
    {
        "id": "factorial",
        "keywords": ["factorial"],
        "title": "Factorial",
        "explain": "Multiply 1·2·…·n. Uses BigInt in JavaScript so large results stay exact.",
        "js": {"fn": "factorial", "code": '''function factorial(n) {
  if (!Number.isInteger(n) || n < 0) throw new RangeError("n must be a non-negative integer");
  let result = 1n;
  for (let i = 2n; i <= BigInt(n); i++) result *= i;
  return result.toString();
}'''},
        "py": {"fn": "factorial", "code": '''def factorial(n: int) -> int:
    if n < 0:
        raise ValueError("n must be non-negative")
    result = 1
    for i in range(2, n + 1):
        result *= i
    return result'''},
        "tests": [[0], [5], [20]],
    },
    {
        "id": "fibonacci",
        "keywords": ["fibonacci", "fib "],
        "title": "Fibonacci sequence",
        "explain": "Build the sequence iteratively: each number is the sum of the two before it (O(n), no recursion blow-up).",
        "js": {"fn": "fibonacci", "code": '''function fibonacci(count) {
  const seq = [];
  let a = 0, b = 1;
  for (let i = 0; i < count; i++) {
    seq.push(a);
    [a, b] = [b, a + b];
  }
  return seq;
}'''},
        "py": {"fn": "fibonacci", "code": '''def fibonacci(count: int) -> list[int]:
    seq, a, b = [], 0, 1
    for _ in range(count):
        seq.append(a)
        a, b = b, a + b
    return seq'''},
        "tests": [[10]],
    },
    {
        "id": "prime",
        "keywords": ["prime"],
        "title": "Prime number check",
        "explain": "Only test divisors up to √n, skipping even numbers.",
        "js": {"fn": "isPrime", "code": '''function isPrime(n) {
  if (n < 2) return false;
  if (n % 2 === 0) return n === 2;
  for (let d = 3; d * d <= n; d += 2) if (n % d === 0) return false;
  return true;
}'''},
        "py": {"fn": "is_prime", "code": '''def is_prime(n: int) -> bool:
    if n < 2:
        return False
    if n % 2 == 0:
        return n == 2
    d = 3
    while d * d <= n:
        if n % d == 0:
            return False
        d += 2
    return True'''},
        "tests": [[2], [97], [100], [7919]],
    },
    {
        "id": "reverse",
        "keywords": ["reverse a string", "reverse string", "reverse"],
        "title": "Reverse a string",
        "explain": "Spread into characters (safe for emoji), reverse, join.",
        "js": {"fn": "reverseString", "code": 'function reverseString(text) {\n  return [...text].reverse().join("");\n}'},
        "py": {"fn": "reverse_string", "code": "def reverse_string(text: str) -> str:\n    return text[::-1]"},
        "tests": [["hello"], ["Lumen AI"]],
    },
    {
        "id": "vowels",
        "keywords": ["vowel"],
        "title": "Count vowels",
        "explain": "Match every a/e/i/o/u, case-insensitively, and count the matches.",
        "js": {"fn": "countVowels", "code": "function countVowels(text) {\n  return (text.match(/[aeiou]/gi) || []).length;\n}"},
        "py": {"fn": "count_vowels", "code": 'def count_vowels(text: str) -> int:\n    return sum(1 for ch in text.lower() if ch in "aeiou")'},
        "tests": [["Hello World"], ["Programming is fun"]],
    },
    {
        "id": "sort",
        "keywords": ["sort"],
        "title": "Sort numbers (merge sort)",
        "explain": "Split the list in half, sort each half, then merge the two sorted halves. O(n log n).",
        "js": {"fn": "mergeSort", "code": '''function mergeSort(arr) {
  if (arr.length <= 1) return arr;
  const mid = Math.floor(arr.length / 2);
  const left = mergeSort(arr.slice(0, mid)), right = mergeSort(arr.slice(mid));
  const out = [];
  while (left.length && right.length) out.push(left[0] <= right[0] ? left.shift() : right.shift());
  return [...out, ...left, ...right];
}'''},
        "py": {"fn": "merge_sort", "code": '''def merge_sort(arr: list) -> list:
    if len(arr) <= 1:
        return arr
    mid = len(arr) // 2
    left, right = merge_sort(arr[:mid]), merge_sort(arr[mid:])
    out = []
    while left and right:
        out.append(left.pop(0) if left[0] <= right[0] else right.pop(0))
    return out + left + right'''},
        "tests": [[[5, 2, 9, 1, 5, 6]], [[3, -1, 0]]],
    },
]


def find_template(prompt):
    t = prompt.lower()
    return next((item for item in LIBRARY if any(k in t for k in item["keywords"])), None)


def wants_python(prompt):
    return bool(re.search(r"\bpython\b|\.py\b", prompt, re.I))


def _js_json(v):
    return json.dumps(v, ensure_ascii=False, separators=(",", ":"))


def _py_literal(v):
    if isinstance(v, str):
        return json.dumps(v, ensure_ascii=False)
    if isinstance(v, list):
        return "[" + ", ".join(_py_literal(x) for x in v) + "]"
    return str(v)


def run_template(item, lang):
    """Run a built-in snippet against its sample inputs and return "call → result" lines."""
    if lang == "js":
        calls = [f"{item['js']['fn']}({', '.join(_js_json(a) for a in args)})" for args in item["tests"]]
        node = shutil.which("node")
        if not node:
            return ["(Node.js is not installed, so the JavaScript version wasn't run)"]
        script = item["js"]["code"] + "\n;console.log(JSON.stringify([" + ",".join(f"JSON.stringify({c})" for c in calls) + "]));"
        try:
            run = subprocess.run([node, "-e", script], capture_output=True, text=True, timeout=3)
        except subprocess.TimeoutExpired:
            return ["Error: the snippet took too long"]
        if run.returncode != 0:
            return [f"Error: {(run.stderr.strip().splitlines() or ['unknown'])[-1]}"]
        results = json.loads(run.stdout)
        return [f"{c} → {results[i]}" for i, c in enumerate(calls)]

    calls = [f"{item['py']['fn']}({', '.join(_py_literal(a) for a in args)})" for args in item["tests"]]
    pairs = ", ".join(f"({json.dumps(c, ensure_ascii=False)}, {c})" for c in calls)
    script = f'{item["py"]["code"]}\n\nfor _c, _r in [{pairs}]:\n    print(f"{{_c}} → {{_r!r}}")'
    try:
        run = subprocess.run([sys.executable, "-I", "-c", script], capture_output=True, text=True, timeout=3,
                             env={"PYTHONIOENCODING": "utf-8"})
    except subprocess.TimeoutExpired:
        return ["Error: the snippet took too long"]
    if run.returncode != 0:
        return [f"Error: {(run.stderr.strip().splitlines() or ['unknown'])[-1]}"]
    return run.stdout.strip().split("\n")


def template_markdown(item, lang, output):
    tag = "javascript" if lang == "js" else "python"
    return "\n".join(
        [f"### {item['title']}", "", "```" + tag, item[lang]["code"], "```", "",
         f"**How it works:** {item['explain']}", "", "**Output when run:**", "", "```text", *output, "```"]
    )


# ---------- Handler ----------
def handle_code(prompt="", images=None, history=None, effort=None, on_text=None, **_):
    if has_ai():
        text = ask_ai(SYSTEM_PROMPTS["code"], to_api_messages(history, prompt, images), effort, on_text)["text"]
        return {"type": "code", "source": "ai", "markdown": text}
    item = find_template(prompt)
    if item:
        lang = "py" if wants_python(prompt) else "js"
        output = run_template(item, lang)
        markdown = template_markdown(item, lang, output)
        if on_text:
            on_text(markdown)
        return {"type": "code", "source": "local", "language": "javascript" if lang == "js" else "python",
                "code": item[lang]["code"], "output": output, "markdown": markdown}
    titles = ", ".join(i["title"].lower() for i in LIBRARY)
    markdown = f"Offline I know these ready-made solutions: {titles}. Ask for one of those, e.g. *FizzBuzz in Python*."
    if on_text:
        on_text(markdown)
    return {"type": "code", "source": "offline", "markdown": markdown}
