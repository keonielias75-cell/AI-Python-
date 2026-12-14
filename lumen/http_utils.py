"""Request validation for /api/solve and /api/chat."""

MAX_BODY = 15 * 1024 * 1024  # 15 MB: room for an attached homework photo
IMAGE_TYPES = ["image/png", "image/jpeg", "image/gif", "image/webp"]
TYPES = ["auto", "math", "drawing", "code", "general", "agent"]


def validate_request(body):
    """Returns an error string, or None when the request is fine."""
    if not isinstance(body, dict):
        return "Body must be a JSON object."
    prompt = body.get("prompt")
    if prompt is not None and not isinstance(prompt, str):
        return "`prompt` must be a string."
    if prompt and len(prompt) > 20000:
        return "`prompt` is too long (max 20,000 characters)."
    if body.get("type") and body["type"] not in TYPES:
        return "`type` must be one of: auto, math, drawing, code, general, agent."
    images = body.get("images")
    if images is not None:
        if not isinstance(images, list) or len(images) > 4:
            return "`images` must be an array of at most 4 images."
        for im in images:
            if not isinstance(im, dict) or im.get("media_type") not in IMAGE_TYPES or not isinstance(im.get("data"), str):
                return "Each image needs a supported `media_type` and base64 `data`."
    if body.get("history") is not None and not isinstance(body["history"], list):
        return "`history` must be an array."
    state = body.get("agent_state")
    if state is not None:
        if not isinstance(state, dict) or any(
            not isinstance(state.get(k), (str, type(None))) or len(state.get(k) or "") > 512
            for k in ("interaction_id", "environment_id")
        ):
            return "`agent_state` must be an object with string `interaction_id` and `environment_id`."
    if not (prompt or "").strip() and not images:
        return "Send a `prompt` (or an image)."
    return None
