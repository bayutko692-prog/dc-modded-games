/* ============================================================
   DC MODDED — LIVE REQUEST CHAT
   Browser → Telegram relay (walang backend).
   - Bawat device may sariling chat ID (user_idXXXXX).
   - Messages naka-forward sa owner Telegram.
   - Replies ng owner (/user_idXXXXX ...) bumabalik sa webpage.
   - Visitor monitor: isang message per device per day + today count.
   ============================================================ */

(() => {
  "use strict";

  const root = document.getElementById("request");
  if (!root) return;

  const TG_TOKEN_CHAT = atob("OTI2MDM3NjY5NDpBQUd0eDllRkpIQ0tmR3AwUFRVTzRINFdyU3l2QmQtOHAyTQ==");
  const TG_TOKEN_MONITOR = atob("OTAyMjc0NzgzMTpBQUYyWW5JOV9jR1UzWXYzRlVBNGp4ZVdoOFpuMnFxaU1TOA==");
  const TG_API_CHAT = `https://api.telegram.org/bot${TG_TOKEN_CHAT}`;
  const TG_API_MONITOR = `https://api.telegram.org/bot${TG_TOKEN_MONITOR}`;
  const OWNER_CHAT = "8803897745";
  const COUNT_API = "https://countapi.mileshilliard.com/api/v1/hit";
  const HISTORY_KEY = "dc_chat_history_v1";
  const SEEN_KEY = "dc_chat_seen_v1";
  const VISIT_KEY = "dc_visit_day";
  const SEND_COOLDOWN = 4000;
  const POLL_MS = 6000;

  const el = {
    log: document.getElementById("chatLog"),
    form: document.getElementById("chatForm"),
    input: document.getElementById("chatInput"),
    send: document.getElementById("chatSend"),
    status: document.getElementById("chatStatus"),
    dot: document.getElementById("chatDot"),
    idLabel: document.getElementById("chatId"),
    count: document.getElementById("chatCount"),
    hint: document.getElementById("chatHint")
  };
  if (!el.log || !el.form) return;

  const state = {
    userId: "",
    deviceId: "",
    ip: "",
    sending: false,
    lastSend: 0,
    pollTimer: 0
  };
  let ipPromise = null;

  /* ---------------- helpers ---------------- */
  function todayKey() {
    try {
      return new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Manila",
        year: "numeric",
        month: "2-digit",
        day: "2-digit"
      }).format(new Date());
    } catch {
      return new Date().toISOString().slice(0, 10);
    }
  }

  function manilaStamp() {
    try {
      return new Intl.DateTimeFormat("en-PH", {
        timeZone: "Asia/Manila",
        year: "numeric",
        month: "short",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false
      }).format(new Date());
    } catch {
      return new Date().toISOString();
    }
  }

  function getDeviceId() {
    try {
      let id = localStorage.getItem("dc_device_id");
      if (!id) {
        const bytes = crypto.getRandomValues(new Uint8Array(4));
        id = "DVC-" + Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();
        localStorage.setItem("dc_device_id", id);
      }
      return id;
    } catch {
      return "DVC-UNKNOWN";
    }
  }

  function getUserId() {
    try {
      let id = localStorage.getItem("dc_user_id");
      if (!id) {
        const n = (crypto.getRandomValues(new Uint32Array(1))[0] % 90000) + 10000;
        id = `user_id${n}`;
        localStorage.setItem("dc_user_id", id);
      }
      return id;
    } catch {
      return `user_id${Math.floor(Math.random() * 90000) + 10000}`;
    }
  }

  function ensureIp() {
    if (state.ip) return Promise.resolve(state.ip);
    if (!ipPromise) {
      ipPromise = (async () => {
        try {
          const ctrl = new AbortController();
          const timer = setTimeout(() => ctrl.abort(), 3500);
          const res = await fetch("https://api.ipify.org?format=json", {
            signal: ctrl.signal,
            cache: "no-store"
          });
          clearTimeout(timer);
          if (!res.ok) return "";
          const data = await res.json();
          return typeof data.ip === "string" ? data.ip : "";
        } catch {
          return "";
        }
      })().then((ip) => {
        state.ip = ip;
        return ip;
      });
    }
    return ipPromise;
  }

  function setHint(text, tone) {
    if (!el.hint) return;
    el.hint.textContent = text;
    el.hint.className = `chat-hint${tone ? ` ${tone}` : ""}`;
  }

  function setConnected(ok) {
    if (el.dot) el.dot.classList.toggle("off", !ok);
    if (el.status) {
      el.status.textContent = ok
        ? "Live chat connected — replies arrive here."
        : "Reconnecting to live chat…";
    }
  }

  /* ---------------- chat history ---------------- */
  function loadHistory() {
    try {
      const raw = JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]");
      return Array.isArray(raw) ? raw : [];
    } catch {
      return [];
    }
  }

  function pushHistory(dir, text) {
    const history = loadHistory();
    history.push({ dir, text, ts: Date.now() });
    while (history.length > 80) history.shift();
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
    } catch {
      /* storage full/blocked */
    }
  }

  function messageNode(dir, text) {
    const node = document.createElement("div");
    node.className = `chat-msg ${dir}`;
    node.textContent = text;
    return node;
  }

  function addMessage(dir, text, scroll = true) {
    const node = messageNode(dir, text);
    el.log.appendChild(node);
    if (scroll) el.log.scrollTop = el.log.scrollHeight;
    return node;
  }

  /* ---------------- Telegram API ---------------- */
  async function tgSend(text, api = TG_API_CHAT) {
    const body = new URLSearchParams();
    body.set("chat_id", OWNER_CHAT);
    body.set("text", text.slice(0, 4096));
    body.set("disable_web_page_preview", "true");

    const res = await fetch(`${api}/sendMessage`, { method: "POST", body });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      throw new Error(data.description || `Telegram HTTP ${res.status}`);
    }
    return data.result;
  }

  function ownerMessage(text) {
    return [
      "🌐 NEW WEB CHAT MESSAGE",
      `👤 Chat ID: ${state.userId}`,
      `🖥 Device: ${state.deviceId}`,
      `🌍 IP: ${state.ip || "unknown"}`,
      `🕒 ${manilaStamp()} (Asia/Manila)`,
      "💬 Message:",
      text,
      "",
      `↩️ Reply: /${state.userId} your reply here`
    ].join("\n");
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (state.sending) return;

    const text = el.input.value.trim();
    if (!text) {
      el.input.focus();
      return;
    }

    const now = Date.now();
    if (now - state.lastSend < SEND_COOLDOWN) {
      const wait = Math.ceil((SEND_COOLDOWN - (now - state.lastSend)) / 1000);
      setHint(`Please wait ${wait}s before sending again.`, "warn");
      return;
    }

    state.sending = true;
    state.lastSend = now;
    el.send.disabled = true;
    el.send.textContent = "Sending…";

    const bubble = addMessage("user", text);

    try {
      await ensureIp();
      await tgSend(ownerMessage(text));
      pushHistory("user", text);
      el.input.value = "";
      updateCount();
      setHint("Sent — waiting for our reply in this chat.", "ok");
    } catch (err) {
      console.error("Chat send failed:", err);
      bubble.remove();
      el.input.value = text;
      updateCount();
      setHint("Message failed to send — check your connection and try again.", "err");
    } finally {
      state.sending = false;
      el.send.disabled = false;
      el.send.textContent = "Send";
    }
  }

  /* ---------------- reply polling ---------------- */
  function loadSeen() {
    try {
      const arr = JSON.parse(localStorage.getItem(SEEN_KEY) || "[]");
      return new Set(Array.isArray(arr) ? arr.map(String) : []);
    } catch {
      return new Set();
    }
  }

  function saveSeen(seen) {
    try {
      localStorage.setItem(SEEN_KEY, JSON.stringify(Array.from(seen).slice(-300)));
    } catch {
      /* ignore */
    }
  }

  async function pollOnce() {
    const url = `${TG_API_CHAT}/getUpdates?limit=50&timeout=0&allowed_updates=${encodeURIComponent('["message"]')}`;
    const res = await fetch(url, { cache: "no-store" });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      throw new Error(data.description || `Telegram HTTP ${res.status}`);
    }

    setConnected(true);

    const seen = loadSeen();
    let changed = false;

    for (const upd of data.result || []) {
      const msg = upd.message;
      if (!msg || !msg.text) continue;
      if (String(msg.chat?.id) !== OWNER_CHAT) continue;
      if (String(msg.from?.id) !== OWNER_CHAT) continue;

      const prefix = `/${state.userId}`;
      if (!msg.text.toLowerCase().startsWith(prefix.toLowerCase())) continue;

      let reply = msg.text.slice(prefix.length);
      reply = reply.replace(/^@\w+\s*/i, "").trim();
      if (!reply) continue;

      const key = String(upd.update_id);
      if (seen.has(key)) continue;
      seen.add(key);
      changed = true;

      addMessage("bot", reply);
      pushHistory("bot", reply);
      setHint("New reply received from our team.", "ok");
    }

    if (changed) saveSeen(seen);
  }

  async function pollLoop() {
    try {
      await pollOnce();
    } catch (err) {
      console.warn("Chat poll failed:", err.message || err);
      setConnected(false);
    } finally {
      state.pollTimer = window.setTimeout(pollLoop, POLL_MS);
    }
  }

  /* ---------------- visitor monitor ---------------- */
  async function monitorVisit() {
    const day = todayKey();
    try {
      if (localStorage.getItem(VISIT_KEY) === day) return;
    } catch {
      /* ignore */
    }

    setTimeout(async () => {
      let count = null;
      try {
        const key = `dcmodded_games_visits_${day.replace(/-/g, "_")}`;
        const res = await fetch(`${COUNT_API}/${key}`, { cache: "no-store" });
        if (res.ok) {
          const data = await res.json();
          const n = Number(data.value);
          if (Number.isFinite(n)) count = n;
        }
      } catch {
        /* counter offline */
      }

      await ensureIp();

      const text = [
        "📊 VISITOR MONITOR — DC MODDED",
        `📅 ${day} (Asia/Manila)`,
        "🆕 New visitor today",
        `👤 Chat ID: ${state.userId}`,
        `🖥 Device: ${state.deviceId}`,
        `🌍 IP: ${state.ip || "unknown"}`,
        `📈 Visitors today: ${count != null ? count : "n/a"}`,
        `🔗 ${location.origin}${location.pathname}`
      ].join("\n");

      try {
        await tgSend(text, TG_API_MONITOR);
        try {
          localStorage.setItem(VISIT_KEY, day);
        } catch {
          /* ignore */
        }
      } catch (err) {
        console.warn("Visit monitor failed:", err.message || err);
      }
    }, 2200);
  }

  /* ---------------- boot ---------------- */
  function updateCount() {
    if (el.count) el.count.textContent = `${el.input.value.length} / 700`;
  }

  state.deviceId = getDeviceId();
  state.userId = getUserId();

  if (el.idLabel) el.idLabel.textContent = `Your ID: ${state.userId}`;
  el.input.maxLength = 700;

  const history = loadHistory();
  history.forEach((m) => {
    if (m && m.text) addMessage(m.dir === "bot" ? "bot" : "user", m.text, false);
  });
  if (history.length) el.log.scrollTop = el.log.scrollHeight;

  updateCount();
  el.input.addEventListener("input", updateCount);
  el.form.addEventListener("submit", handleSubmit);

  setHint("Messages go straight to our Telegram inbox.", "");
  ensureIp();
  monitorVisit();
  pollLoop();
})();
