/* ============================================================
   DC MODDED GAMES & APPS — Frontend Logic
   ============================================================ */

const HF_REPO = "Bayut1999/dc-modded-storage";
const CATALOG_URL = `https://huggingface.co/datasets/${HF_REPO}/resolve/main/catalog.json`;
const FILE_BASE = `https://huggingface.co/datasets/${HF_REPO}/resolve/main/`;

const ICONS = {
  game: `<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
    <path d="M20 22h24a12 12 0 0 1 11.6 15l-2.6 10.4A6 6 0 0 1 41.2 50l-4.4-4.6h-9.6L22.8 50a6 6 0 0 1-11.8-2.6L8.4 37A12 12 0 0 1 20 22Z"/>
    <path d="M22 33v8M18 37h8"/>
    <circle cx="43" cy="34" r="2" fill="currentColor" stroke="none"/>
    <circle cx="48" cy="39" r="2" fill="currentColor" stroke="none"/>
  </svg>`,
  app: `<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
    <rect x="12" y="12" width="16" height="16" rx="4"/>
    <rect x="36" y="12" width="16" height="16" rx="4"/>
    <rect x="12" y="36" width="16" height="16" rx="4"/>
    <rect x="36" y="36" width="16" height="16" rx="4"/>
  </svg>`
};

const state = {
  items: [],
  filter: "all",
  query: "",
  updated: ""
};

const el = {
  grid: document.getElementById("grid"),
  loading: document.getElementById("loading"),
  empty: document.getElementById("empty"),
  error: document.getElementById("error"),
  search: document.getElementById("search"),
  tabs: Array.from(document.querySelectorAll(".tab")),
  modal: document.getElementById("modal"),
  statCount: document.getElementById("stat-count"),
  lastUpdated: document.getElementById("last-updated"),
  retry: document.getElementById("retry")
};

/* ---------------- helpers ---------------- */

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function assetUrl(path) {
  const encoded = String(path).split("/").map(encodeURIComponent).join("/");
  return `${FILE_BASE}${encoded}`;
}

function fileUrl(path) {
  return `${assetUrl(path)}?download=true`;
}

function formatDate(value) {
  if (!value) return "";
  const d = new Date(`${value}T00:00:00`);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" });
}

function categoryLabel(category) {
  return category === "app" ? "APP" : "GAME";
}

/* ---------------- catalog ---------------- */

function hideLoading() {
  if (!el.loading) return;
  el.loading.hidden = true;
  el.loading.remove();
}

async function loadCatalog() {
  if (el.loading) el.loading.hidden = false;
  el.error.hidden = true;
  el.empty.hidden = true;

  try {
    const res = await fetch(`${CATALOG_URL}?v=${Date.now()}`, { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();

    state.items = (Array.isArray(data.items) ? data.items : [])
      .slice()
      .sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));

    state.updated = data?.site?.updated || "";

    hideLoading();
    render();
    updateMeta();
  } catch (err) {
    console.error("Catalog load failed:", err);
    hideLoading();
    el.error.hidden = false;
    el.grid.innerHTML = "";
  }
}

function updateMeta() {
  const games = state.items.filter((i) => i.category !== "app").length;
  if (el.statCount) el.statCount.textContent = String(games).padStart(2, "0");
  if (el.lastUpdated) {
    el.lastUpdated.textContent = state.updated ? `Catalog updated: ${formatDate(state.updated)}` : "";
  }
}

/* ---------------- render ---------------- */

function filteredItems() {
  const q = state.query.trim().toLowerCase();
  return state.items.filter((item) => {
    const matchesFilter = state.filter === "all" || (item.category || "game") === state.filter;
    if (!matchesFilter) return false;
    if (!q) return true;
    const haystack = `${item.name} ${item.description} ${(item.features || []).join(" ")}`.toLowerCase();
    return haystack.includes(q);
  });
}

function cardTemplate(item, index) {
  const category = item.category === "app" ? "app" : "game";
  const fallbackIcon = ICONS[category] || ICONS.game;
  const icon = item.icon
    ? `<img class="app-icon-img" src="${escapeHtml(assetUrl(item.icon))}" alt="${escapeHtml(item.name)} icon" loading="lazy">`
    : fallbackIcon;
  const features = (item.features || []).slice(0, 5);
  const tags = features.map((f) => `<span class="tag">${escapeHtml(f)}</span>`).join("");
  const download = fileUrl(item.file);

  return `
    <article class="card" style="--delay:${(index % 6) * 0.06}s" data-id="${escapeHtml(item.id)}">
      <div class="card-inner">
        <div class="card-media">
          <span class="cat-badge ${category}">${categoryLabel(category)}</span>
          <div class="media-icon ${item.icon ? "has-img" : ""}">${icon}</div>
        </div>
        <div class="card-body">
          <h3 class="card-title">${escapeHtml(item.name)}</h3>
          <p class="card-desc">${escapeHtml(item.description)}</p>
          <div class="tags">${tags}</div>
          <div class="card-meta">
            <span>&#128197; ${escapeHtml(formatDate(item.date))}</span>
            <span>&#128190; ${escapeHtml(item.size || "APK")}</span>
          </div>
          <div class="card-actions">
            <a class="btn btn-primary btn-sm" href="${download}" rel="noopener">Download</a>
            <button class="btn btn-ghost btn-sm" type="button" data-details>Details</button>
          </div>
        </div>
      </div>
    </article>`;
}

function render() {
  const items = filteredItems();
  el.empty.hidden = items.length > 0;

  el.grid.innerHTML = items.map(cardTemplate).join("");

  const cards = Array.from(el.grid.querySelectorAll(".card"));
  cards.forEach((card) => {
    attachTilt(card);
    card.querySelector("[data-details]")?.addEventListener("click", () => {
      const item = state.items.find((i) => i.id === card.dataset.id);
      if (item) openModal(item);
    });
  });

  revealCards(cards);
}

/* ---------------- reveal ---------------- */

let revealObserver = null;

function revealCards(cards) {
  if (!("IntersectionObserver" in window)) {
    cards.forEach((c) => c.classList.add("in"));
    return;
  }

  if (revealObserver) revealObserver.disconnect();

  revealObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("in");
          revealObserver.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.08, rootMargin: "0px 0px -30px 0px" }
  );

  cards.forEach((card) => revealObserver.observe(card));
}

/* ---------------- 3D tilt ---------------- */

const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)");

function attachTilt(card) {
  if (!finePointer.matches) return;

  const inner = card.querySelector(".card-inner");
  if (!inner) return;

  let raf = null;

  card.addEventListener("pointermove", (event) => {
    const rect = card.getBoundingClientRect();
    const px = (event.clientX - rect.left) / rect.width;
    const py = (event.clientY - rect.top) / rect.height;

    const rotY = (px - 0.5) * 14;
    const rotX = (0.5 - py) * 12;

    if (raf) cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      inner.style.transform = `rotateX(${rotX.toFixed(2)}deg) rotateY(${rotY.toFixed(2)}deg) translateZ(6px)`;
    });
  });

  card.addEventListener("pointerleave", () => {
    if (raf) cancelAnimationFrame(raf);
    inner.style.transform = "rotateX(0deg) rotateY(0deg) translateZ(0)";
  });
}

/* ---------------- hero parallax ---------------- */

const heroDeco = document.getElementById("heroDeco");

if (heroDeco && finePointer.matches) {
  const layers = Array.from(heroDeco.querySelectorAll("[data-depth]"));
  let heroRaf = null;

  window.addEventListener("pointermove", (event) => {
    const cx = (event.clientX / window.innerWidth - 0.5) * 2;
    const cy = (event.clientY / window.innerHeight - 0.5) * 2;

    if (heroRaf) cancelAnimationFrame(heroRaf);
    heroRaf = requestAnimationFrame(() => {
      layers.forEach((layer) => {
        const depth = parseFloat(layer.dataset.depth) || 10;
        layer.style.translate = `${(cx * depth).toFixed(1)}px ${(cy * depth).toFixed(1)}px`;
      });
    });
  });
}

/* ---------------- modal ---------------- */

function openModal(item) {
  const category = item.category === "app" ? "app" : "game";
  const fallbackIcon = ICONS[category] || ICONS.game;
  const icon = item.icon
    ? `<img class="app-icon-img" src="${escapeHtml(assetUrl(item.icon))}" alt="${escapeHtml(item.name)} icon">`
    : fallbackIcon;

  document.getElementById("modal-badge").textContent = categoryLabel(category);
  document.getElementById("modal-badge").className = `cat-badge ${category}`;
  document.getElementById("modal-icon").classList.toggle("has-img", Boolean(item.icon));
  document.getElementById("modal-icon").innerHTML = icon;
  document.getElementById("modal-title").textContent = item.name;
  document.getElementById("modal-desc").textContent = item.description;
  document.getElementById("modal-tags").innerHTML = (item.features || [])
    .map((f) => `<span class="tag">${escapeHtml(f)}</span>`)
    .join("");
  document.getElementById("modal-meta").innerHTML = `
    <span>&#128197; Released: ${escapeHtml(formatDate(item.date))}</span>
    <span>&#128190; Size: ${escapeHtml(item.size || "APK")}</span>
    <span>&#128241; Android APK</span>`;

  const dl = document.getElementById("modal-download");
  dl.href = fileUrl(item.file);

  el.modal.hidden = false;
  document.body.classList.add("modal-open");
  el.modal.querySelector(".modal-close")?.focus();
}

function closeModal() {
  el.modal.hidden = true;
  document.body.classList.remove("modal-open");
}

el.modal?.addEventListener("click", (event) => {
  if (event.target.closest("[data-close]")) closeModal();
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !el.modal.hidden) closeModal();
});

/* ---------------- filters ---------------- */

el.search?.addEventListener("input", (event) => {
  state.query = event.target.value;
  render();
});

el.tabs.forEach((tab) => {
  tab.addEventListener("click", () => {
    state.filter = tab.dataset.filter || "all";
    el.tabs.forEach((t) => {
      const active = t === tab;
      t.classList.toggle("active", active);
      t.setAttribute("aria-selected", String(active));
    });
    render();
  });
});

el.retry?.addEventListener("click", loadCatalog);

/* ---------------- canvas particles ---------------- */

(function particles() {
  const canvas = document.getElementById("bg-canvas");
  if (!canvas) return;

  const ctx = canvas.getContext("2d");
  const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const smallScreen = window.matchMedia("(max-width: 920px)");
  const touchDevice = window.matchMedia("(hover: none)").matches || navigator.maxTouchPoints > 0;
  const lowPower = () => smallScreen.matches || touchDevice;

  let stars = [];
  let width = 0;
  let height = 0;
  let paused = false;
  let scrollTimer = 0;
  let lastPaint = 0;
  const frameInterval = 1000 / 30;

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, lowPower() ? 1.25 : 1.75);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    spawn();
    if (prefersReduced) drawStatic();
  }

  function spawn() {
    const density = lowPower() ? 26000 : 16000;
    const cap = lowPower() ? 48 : 110;
    const count = Math.max(18, Math.min(cap, Math.floor((width * height) / density)));
    stars = Array.from({ length: count }, () => {
      const hue = Math.random() > 0.62 ? 280 : 265;
      const alpha = Math.random() * 0.5 + 0.12;
      return {
        x: Math.random() * width,
        y: Math.random() * height,
        r: Math.random() * 1.5 + 0.3,
        speed: Math.random() * 0.18 + 0.04,
        drift: (Math.random() - 0.5) * 0.08,
        color: `hsla(${hue}, 90%, 78%, ${alpha.toFixed(3)})`
      };
    });
  }

  function paintStars(advance) {
    ctx.clearRect(0, 0, width, height);
    for (const star of stars) {
      if (advance) {
        star.y -= star.speed * 2;
        star.x += star.drift * 2;
        if (star.y < -4) { star.y = height + 4; star.x = Math.random() * width; }
        if (star.x < -4) star.x = width + 4;
        if (star.x > width + 4) star.x = -4;
      }
      ctx.fillStyle = star.color;
      ctx.beginPath();
      ctx.arc(star.x, star.y, star.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawStatic() {
    paintStars(false);
  }

  function frame(ts) {
    if (!paused && !document.hidden && ts - lastPaint >= frameInterval) {
      lastPaint = ts;
      paintStars(true);
    }
    requestAnimationFrame(frame);
  }

  window.addEventListener("resize", resize, { passive: true });

  // Pause muna ang particles habang nag-i-scroll para smooth ang scroll.
  window.addEventListener("scroll", () => {
    paused = true;
    clearTimeout(scrollTimer);
    scrollTimer = setTimeout(() => { paused = false; scrollTimer = 0; }, 140);
  }, { passive: true });

  document.addEventListener("visibilitychange", () => {
    paused = document.hidden;
    if (!document.hidden) lastPaint = 0;
  });

  resize();
  if (!prefersReduced) requestAnimationFrame(frame);
})();

/* ---------------- boot ---------------- */

loadCatalog();
