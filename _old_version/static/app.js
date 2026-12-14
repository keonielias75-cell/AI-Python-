const chat = document.getElementById("chat");
const form = document.getElementById("form");
const input = document.getElementById("input");
const sendBtn = document.getElementById("send");

let mode = document.querySelector(".mode.active").dataset.mode;
let history = [];

// Switching mode starts a fresh conversation.
document.querySelectorAll(".mode").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".mode").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    mode = btn.dataset.mode;
    history = [];
    chat.innerHTML = "";
    addMessage("assistant", `Switched to ${btn.textContent.trim()}. What would you like to know?`);
  });
});

function addMessage(role, text) {
  const div = document.createElement("div");
  div.className = `msg ${role}`;
  div.textContent = text;
  chat.appendChild(div);
  chat.scrollTop = chat.scrollHeight;
  return div;
}

function renderReply(bubble, text) {
  bubble.replaceChildren();
  const svgBlock = /```svg\s*([\s\S]*?)```/gi;
  let start = 0;
  let match;

  const appendMarkdown = (markdown) => {
    if (!markdown.trim()) return;
    const section = document.createElement("div");
    section.innerHTML = marked.parse(markdown);
    bubble.appendChild(section);
  };

  while ((match = svgBlock.exec(text))) {
    appendMarkdown(text.slice(start, match.index));
    const image = document.createElement("img");
    image.alt = "Generated adult figure study";
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(match[1].trim())}`;
    bubble.appendChild(image);
    start = svgBlock.lastIndex;
  }
  appendMarkdown(text.slice(start));
}

input.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    form.requestSubmit();
  }
});

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const text = input.value.trim();
  if (!text) return;
  input.value = "";
  sendBtn.disabled = true;

  addMessage("user", text);
  history.push({ role: "user", content: text });
  const bubble = addMessage("assistant", "…");
  let reply = "";

  try {
    const res = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode, messages: history }),
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new Error(body.error || `The server returned an error (${res.status}).`);
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const events = buffer.split("\n\n");
      buffer = events.pop();
      for (const ev of events) {
        const data = ev.replace(/^data: /, "");
        if (data === "[DONE]") continue;
        const msg = JSON.parse(data);
        if (msg.error) {
          bubble.classList.add("error");
          bubble.textContent = msg.error;
        } else {
          reply += msg.text;
          renderReply(bubble, reply);
          chat.scrollTop = chat.scrollHeight;
        }
      }
    }
    if (reply) history.push({ role: "assistant", content: reply });
    else history.pop(); // keep history valid if the request failed
  } catch (err) {
    bubble.classList.add("error");
    bubble.textContent = err.message || "Could not reach the server.";
    history.pop();
  } finally {
    sendBtn.disabled = false;
    input.focus();
  }
});
