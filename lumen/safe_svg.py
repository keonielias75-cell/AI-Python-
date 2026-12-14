"""Strip anything executable or external from an SVG before it reaches the browser."""
import re

_I = re.IGNORECASE


def sanitize_svg(svg):
    if not isinstance(svg, str) or not re.match(r"^\s*<svg[\s>]", svg, _I):
        return None
    svg = re.sub(r"<script[\s\S]*?</script\s*>", "", svg, flags=_I)
    svg = re.sub(r"<script[^>]*/>", "", svg, flags=_I)
    svg = re.sub(r"<foreignObject[\s\S]*?</foreignObject\s*>", "", svg, flags=_I)
    svg = re.sub(r"""\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)""", "", svg, flags=_I)
    # Only same-document references (#id) are allowed in href/xlink:href.
    svg = re.sub(r"""\s(xlink:)?href\s*=\s*("(?!#)[^"]*"|'(?!#)[^']*')""", "", svg, flags=_I)
    svg = re.sub(r"""url\(\s*['"]?(?!#)[^)]*\)""", "none", svg, flags=_I)
    svg = re.sub(r"@import[^;]*;?", "", svg, flags=_I)
    return svg


def extract_svg(text):
    """Pull the first ```svg block (or bare <svg>…</svg>) out of a model reply."""
    fenced = re.search(r"```svg\s*([\s\S]*?)```", text, _I)
    if fenced:
        raw = fenced.group(1)
    else:
        m = re.search(r"<svg[\s\S]*</svg>", text, _I)
        raw = m.group(0) if m else None
    return raw.strip() if raw else None
