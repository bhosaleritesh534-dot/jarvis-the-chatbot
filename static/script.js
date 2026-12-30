const chat = document.getElementById("chat");
const form = document.getElementById("form");
const input = document.getElementById("input");
const sendBtn = document.getElementById("send");
const newBtn = document.getElementById("new");
const menuBtn = document.getElementById("menu");
const sidebar = document.getElementById("sidebar");
const list = document.getElementById("list");

const EMPTY = '<p id="empty">Ask Jarvis anything.</p>';
let currentId = null;   // the open conversation (null = a new, unsaved chat)
let busy = false;

/* ---------- Rendering ---------- */
function escapeHtml(s) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

// Tiny markdown renderer: code blocks, inline code, bold
function render(text) {
  return text.split(/(```[\s\S]*?(?:```|$))/).map(part => {
    if (part.startsWith("```")) {
      const code = part.replace(/^```[^\n]*\n?/, "").replace(/```$/, "");
      return `<pre><code>${escapeHtml(code)}</code></pre>`;
    }
    return escapeHtml(part)
      .replace(/`([^`\n]+)`/g, "<code>$1</code>")
      .replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");
  }).join("");
}

function addMessage(role, text) {
  const empty = document.getElementById("empty");
  if (empty) empty.remove();

  const msg = document.createElement("div");
  msg.className = "msg " + role;
  if (role === "assistant") {
    const who = document.createElement("div");
    who.className = "who";
    who.textContent = "Jarvis";
    msg.appendChild(who);
  }
  const body = document.createElement("div");
  body.className = "body";
  if (role === "user") body.textContent = text;
  else body.innerHTML = render(text);
  msg.appendChild(body);
  chat.appendChild(msg);
  chat.scrollTop = chat.scrollHeight;
  return body;
}

/* ---------- Sidebar / database calls ---------- */
async function loadList() {
  const res = await fetch("/api/conversations");
  const items = await res.json();
  list.innerHTML = "";
  for (const c of items) {
    const li = document.createElement("li");
    if (c.id === currentId) li.classList.add("active");

    const open = document.createElement("button");
    open.className = "open";
    open.textContent = c.title;
    open.addEventListener("click", () => openChat(c.id));

    const del = document.createElement("button");
    del.className = "del";
    del.textContent = "\u00d7";
    del.setAttribute("aria-label", "Delete chat: " + c.title);
    del.addEventListener("click", () => deleteChat(c.id, c.title));

    li.append(open, del);
    list.appendChild(li);
  }
}

async function openChat(id) {
  if (busy) return;
  const res = await fetch("/api/conversations/" + id);
  if (!res.ok) { newChat(); return; }   // chat no longer exists
  const messages = await res.json();

  currentId = id;
  localStorage.setItem("jarvis-current", id);
  chat.innerHTML = messages.length ? "" : EMPTY;
  messages.forEach(m => addMessage(m.role, m.content));
  sidebar.classList.remove("open");
  loadList();
}

function newChat() {
  if (busy) return;
  currentId = null;
  localStorage.removeItem("jarvis-current");
  chat.innerHTML = EMPTY;
  sidebar.classList.remove("open");
  loadList();
  input.focus();
}

async function deleteChat(id, title) {
  if (busy || !confirm('Delete "' + title + '"?')) return;
  await fetch("/api/conversations/" + id, { method: "DELETE" });
  if (id === currentId) newChat(); else loadList();
}

/* ---------- Sending ---------- */
async function send(text) {
  busy = true;
  sendBtn.disabled = true;
  addMessage("user", text);
  const body = addMessage("assistant", "");
  body.classList.add("streaming");
  let reply = "";

  try {
    // First message of a new chat: create it in the database
    if (!currentId) {
      const r = await fetch("/api/conversations", { method: "POST" });
      if (!r.ok) throw new Error("Could not create the chat");
      currentId = (await r.json()).id;
      localStorage.setItem("jarvis-current", currentId);
    }

    const res = await fetch(`/api/conversations/${currentId}/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: text }),
    });
    if (!res.ok) throw new Error("Server returned " + res.status);

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      reply += decoder.decode(value, { stream: true });
      body.innerHTML = render(reply);
      chat.scrollTop = chat.scrollHeight;
    }
  } catch (err) {
    body.textContent = "Could not reach Jarvis. " + err.message;
    body.classList.add("error");
  } finally {
    body.classList.remove("streaming");
    busy = false;
    sendBtn.disabled = false;
    input.focus();
    loadList();   // refresh title and order
  }
}

/* ---------- Events ---------- */
form.addEventListener("submit", e => {
  e.preventDefault();
  const text = input.value.trim();
  if (!text || busy) return;
  input.value = "";
  input.style.height = "auto";
  send(text);
});

// Enter sends, Shift+Enter adds a new line
input.addEventListener("keydown", e => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    form.requestSubmit();
  }
});

input.addEventListener("input", () => {
  input.style.height = "auto";
  input.style.height = input.scrollHeight + "px";
});

newBtn.addEventListener("click", newChat);
menuBtn.addEventListener("click", () => sidebar.classList.toggle("open"));

/* ---------- Start ---------- */
const last = localStorage.getItem("jarvis-current");
if (last) openChat(last); else loadList();
