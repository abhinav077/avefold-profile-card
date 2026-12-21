import { timeAgo, calendarHighlights, mainLanguages, newestSummary, FALLBACK_DAYS } from "./github-data.js";
import { revealOnScroll, odometer, attachWave } from "./effects.js";
import { profile } from "./profile.js";

// The page never calls the GitHub API, so visitors can't run into its limit of 60 calls an
// hour per network. A scheduled job (.github/workflows/github-snapshot.yml) fetches the data
// every two hours and saves it to the repo's `data` branch. The page reads that copy, plus the
// one deployed with the site as a backup, and keeps the newest in localStorage.
const SNAPSHOT_URLS = [
  "https://raw.githubusercontent.com/abhinav077/avefold-profile-card/data/github.json",
  "data/github.json",
];
const CACHE_KEY = `gh-summary:${profile.githubUser}:v2`;
const CHECK_EVERY_MS = 30 * 60 * 1000; // The job runs every two hours; look for a newer copy at most this often.
const TIMEOUT_MS = 8000;

async function getSnapshot(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: controller.signal, cache: "no-cache" });
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// The newest of the published copies, or null if none could be read.
async function fetchNewestSnapshot() {
  return newestSummary(await Promise.all(SNAPSHOT_URLS.map(getSnapshot)));
}

function readCache() {
  try {
    return newestSummary([JSON.parse(localStorage.getItem(CACHE_KEY) || "null")]);
  } catch {
    return null;
  }
}

function writeCache(entry) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(entry));
  } catch {
    // Storage full or blocked: the panel still works, it just reads the copy again next time.
  }
  return entry;
}

/* ---------- Rendering. Text is always set with textContent, so API data can't inject HTML. ---------- */

const SVG = "http://www.w3.org/2000/svg";
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const numberFormat = new Intl.NumberFormat("en");
const shortDate = new Intl.DateTimeFormat("en", { day: "numeric", month: "short" });
const monthName = new Intl.DateTimeFormat("en", { month: "short" });

// Language colours as used by GitHub, so the dots look familiar.
const LANGUAGE_COLORS = {
  TypeScript: "#3178c6", JavaScript: "#f1e05a", HTML: "#e34c26", CSS: "#663399", Python: "#3572a5",
  Kotlin: "#a97bff", Java: "#b07219", "C++": "#f34b7d", C: "#555555", Go: "#00add8", Rust: "#dea584",
  Shell: "#89e051", Dart: "#00b4ab", Swift: "#f05138", Vue: "#41b883", "Jupyter Notebook": "#da5b0b",
  SCSS: "#c6538c", Astro: "#ff5a03", Svelte: "#ff3e00", PHP: "#4f5d95", Ruby: "#701516",
};
const languageColor = (name) => LANGUAGE_COLORS[name] || "var(--muted)";

function el(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key === "class") node.className = value;
    else if (key === "text") node.textContent = value;
    else if (key === "style") {
      // Custom properties (--name) need setProperty; Object.assign ignores them.
      for (const [prop, v] of Object.entries(value)) {
        if (prop.startsWith("--")) node.style.setProperty(prop, v);
        else node.style[prop] = v;
      }
    }
    else node.setAttribute(key, value === true ? "" : value);
  }
  for (const child of [].concat(children)) if (child !== null && child !== undefined && child !== false) node.append(child);
  return node;
}

function icon(id, cls = "icon") {
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("class", cls);
  svg.setAttribute("aria-hidden", "true");
  const use = document.createElementNS(SVG, "use");
  use.setAttribute("href", `#i-${id}`);
  svg.append(use);
  return svg;
}

let revealIndex = 0;
function tile(cls, children) {
  return el("div", { class: `tile ${cls} reveal-scroll`, style: { "--i": String(revealIndex++ % 2) } }, children);
}

// Frameworks and tools GitHub can't detect from code, shown as a scrolling strip.
const STACK = [
  ["react", "React"], ["nextdotjs", "Next.js"], ["typescript", "TypeScript"], ["nodedotjs", "Node.js"],
  ["postgresql", "PostgreSQL"], ["nestjs", "NestJS"], ["express", "Express"], ["prisma", "Prisma"],
  ["redis", "Redis"], ["docker", "Docker"], ["tailwindcss", "Tailwind CSS"], ["githubactions", "GitHub Actions"],
  ["vitest", "Vitest"],
];

// Counts a number up from zero once it scrolls into view.
function countUp(node, target, suffix = "") {
  odometer(node, numberFormat.format(target) + suffix);
}

function renderStats(data) {
  const { total, source, capped } = data.calendar;
  const { longestStreak } = calendarHighlights(data.calendar.days);
  const stat = (label, value, unit = "") => {
    const number = el("span", { class: "stat-number", text: "0" });
    countUp(number, value, capped && label.startsWith("Public events") ? "+" : "");
    return el("div", { class: "stat" }, [
      el("dt", { text: label }),
      el("dd", {}, [number, unit ? el("span", { class: "stat-unit", text: unit }) : null]),
    ]);
  };
  return tile("tile-stats", [
    el("dl", { class: "stats" }, [
      stat("Public repos", data.publicRepos),
      stat("Stars earned", data.stars),
      stat(source === "contributions" ? "Contributions" : "Public events", total),
      stat("Longest streak", longestStreak, longestStreak === 1 ? "day" : "days"),
    ]),
  ]);
}

function renderHeatmap(data) {
  const { days, total, source, capped } = data.calendar;
  const { longestStreak, busiest } = calendarHighlights(days);
  const totalText = `${numberFormat.format(total)}${capped ? "+" : ""}`;
  const noun = source === "contributions" ? "contributions" : "public events";
  const period = source === "contributions" ? "in the last year" : `in the last ${FALLBACK_DAYS - 1} days`;

  // Lay days out in columns of weeks, Sunday at the top, like GitHub.
  const first = days.length ? new Date(days[0].date + "T00:00") : new Date();
  const offset = first.getDay();
  const weeks = Math.max(1, Math.ceil((offset + days.length) / 7));

  const grid = el("div", {
    class: "hm-grid",
    role: "img",
    "aria-label": `${totalText} ${noun} ${period}.${busiest ? ` Busiest day: ${shortDate.format(new Date(busiest.date + "T00:00"))}, with ${busiest.count}.` : ""}`,
  });
  for (let i = 0; i < offset; i++) grid.append(el("span", { class: "hm-cell", "data-empty": true }));
  days.forEach((day, i) => {
    const week = Math.floor((offset + i) / 7);
    grid.append(
      el("span", {
        class: "hm-cell",
        "data-level": String(day.level),
        "data-date": day.date,
        "data-count": String(day.count),
        style: { "--d": `${week * 14}ms` },
      }),
    );
  });
  grid.classList.add("is-waiting");
  attachWave(grid);

  // Month labels above the first week of each month. A label needs 3 weeks of room,
  // so a partial month at either edge gets no label instead of overlapping the next one.
  const months = el("div", { class: "hm-months", "aria-hidden": "true" });
  const starts = []; // [week, date] where a new month begins
  let lastMonth = -1;
  for (let w = 0; w < weeks; w++) {
    const day = days[Math.max(0, w * 7 - offset)];
    if (!day) continue;
    const date = new Date(day.date + "T00:00");
    if (date.getMonth() !== lastMonth) {
      lastMonth = date.getMonth();
      starts.push([w, date]);
    }
  }
  starts.forEach(([w, date], i) => {
    const nextWeek = i + 1 < starts.length ? starts[i + 1][0] : weeks;
    if (nextWeek - w >= 3) months.append(el("span", { text: monthName.format(date), style: { gridColumn: `${w + 1} / span 3` } }));
  });

  const map = el("div", { class: "hm", style: { "--weeks": String(weeks) } }, [months, grid]);
  // On phones the year is wider than the screen, so the heatmap scrolls; make it keyboard reachable.
  const scroller = el("div", { class: "hm-scroll", tabindex: "0", role: "region", "aria-label": "Contribution heatmap" }, [map]);
  // One tooltip for all cells. It lives on <body> with fixed positioning, so the tile's
  // rounded, clipped edges can't cut it off, and it is kept inside the window.
  const tip = document.querySelector("body > .hm-tip") ?? document.body.appendChild(el("div", { class: "hm-tip", "aria-hidden": "true" }));
  const hideTip = () => tip.removeAttribute("data-visible");
  grid.addEventListener("pointerover", (event) => {
    const cell = event.target.closest(".hm-cell[data-date]");
    if (!cell) return;
    const count = Number(cell.dataset.count);
    const label = source === "contributions" ? (count === 1 ? "contribution" : "contributions") : count === 1 ? "event" : "events";
    tip.textContent = `${count === 0 ? "No" : numberFormat.format(count)} ${label} on ${shortDate.format(new Date(cell.dataset.date + "T00:00"))}`;
    const box = cell.getBoundingClientRect();
    const margin = 8;
    const width = tip.offsetWidth;
    const centre = box.left + box.width / 2;
    const left = Math.min(Math.max(centre - width / 2, margin), window.innerWidth - width - margin);
    const above = box.top - tip.offsetHeight - 8 >= margin;
    tip.style.left = `${left}px`;
    tip.style.top = `${above ? box.top - tip.offsetHeight - 8 : box.bottom + 8}px`;
    tip.setAttribute("data-visible", "");
  });
  grid.addEventListener("pointerleave", hideTip);
  window.addEventListener("scroll", hideTip, { passive: true });

  const legend = el("div", { class: "hm-legend", "aria-hidden": "true" }, [
    el("span", { text: "Less" }),
    ...[0, 1, 2, 3, 4].map((l) => el("span", { class: "hm-cell", "data-level": String(l) })),
    el("span", { text: "More" }),
  ]);

  const facts = [];
  if (longestStreak > 1) facts.push(el("span", { text: `Longest streak: ${longestStreak} days` }));
  if (busiest) facts.push(el("span", { text: `Busiest day: ${shortDate.format(new Date(busiest.date + "T00:00"))} (${busiest.count})` }));

  const title = el("h3", { class: "tile-title" }, [el("strong", { text: totalText }), document.createTextNode(` ${noun} ${period}`)]);
  const node = tile("tile-heatmap", [
    el("div", { class: "tile-head" }, [title, legend]),
    scroller,
    el("div", { class: "hm-foot" }, [el("div", { class: "hm-facts", style: { display: "flex", gap: "16px", flexWrap: "wrap" } }, facts)]),
  ]);
  // Newest weeks are on the right; on narrow screens start scrolled to them.
  requestAnimationFrame(() => {
    scroller.scrollLeft = scroller.scrollWidth;
  });
  // Fill the grid in as a wave once the tile scrolls into view.
  node.addEventListener("revealed", () => grid.classList.remove("is-waiting"), { once: true });
  return node;
}

function renderStack(data) {
  const langs = mainLanguages(data.languages);
  const parts = [el("div", { class: "tile-head" }, [el("h3", { class: "tile-title", text: "Stack" }), el("span", { class: "tile-sub", text: "from my GitHub repos" })])];

  if (langs.length) {
    parts.push(
      el(
        "div",
        { class: "lang-bar", "aria-hidden": "true" },
        langs.map((l) => el("span", { style: { width: `${l.share * 100}%`, background: languageColor(l.name) } })),
      ),
      el(
        "ul",
        { class: "lang-list lang-legend" },
        langs.map((l) =>
          el("li", {}, [
            el("span", { class: "lang-dot", style: { background: languageColor(l.name) }, "aria-hidden": "true" }),
            el("span", { class: "lang-name", text: l.name }),
            el("span", { class: "lang-share", text: `${Math.round(l.share * 100)}%`, title: `${l.count} ${l.count === 1 ? "repo" : "repos"}` }),
          ]),
        ),
      ),
    );
  }

  // Two copies of the list make the loop seamless; the copy is hidden from screen readers.
  const item = ([id, name], hidden) =>
    el("li", { class: "stack-item", "aria-hidden": hidden ? "true" : null }, [icon(id, "icon"), name]);
  parts.push(
    el("p", { class: "stack-label", id: "stackLabel", text: "Frameworks and tools I ship with" }),
    el("div", { class: "marquee" }, [
      el("ul", { class: "marquee-track", "aria-labelledby": "stackLabel" }, [...STACK.map((s) => item(s, false)), ...STACK.map((s) => item(s, true))]),
    ]),
  );
  return tile("tile-lang", parts);
}

function renderRepos(data) {
  if (!data.recent.length) return null;
  const rows = data.recent.map((repo, i) => {
    const meta = [];
    if (repo.language) {
      meta.push(el("span", {}, [el("span", { class: "lang-dot", style: { background: languageColor(repo.language) }, "aria-hidden": "true" }), repo.language]));
    }
    if (repo.stars) meta.push(el("span", {}, [icon("star", "icon icon-small"), String(repo.stars)]));
    meta.push(el("span", { text: `Updated ${timeAgo(repo.pushedAt)}` }));
    return el("li", { class: "repo", style: { "--k": String(i) } }, [
      el("a", { href: repo.url, target: "_blank", rel: "noopener" }, [
        el("span", { class: "repo-name", text: repo.name }),
        icon("arrow", "icon repo-arrow"),
        repo.description ? el("span", { class: "repo-desc", text: repo.description }) : null,
        el("span", { class: "repo-meta" }, meta),
      ]),
    ]);
  });
  return tile("tile-repos", [
    el("div", { class: "tile-head" }, [
      el("h3", { class: "tile-title", text: "Recently updated" }),
      el("a", { class: "tile-link", href: `${data.url}?tab=repositories`, target: "_blank", rel: "noopener", text: "All repositories" }),
    ]),
    el("ul", { class: "repos" }, rows),
  ]);
}

function renderError(onRetry) {
  const retry = el("button", { class: "button button-small", type: "button" }, [icon("refresh", "icon icon-small"), "Try again"]);
  retry.addEventListener("click", onRetry);
  return el("div", { class: "gh-error", role: "alert" }, [
    el("h3", { text: "GitHub activity didn't load" }),
    el("p", { text: "Check your connection, then try again. The full profile is on GitHub." }),
    retry,
  ]);
}

function updateLastActive(data) {
  const badge = document.getElementById("lastActive");
  const text = document.getElementById("lastActiveText");
  if (!badge || !text || !data.lastPushAt) return;
  text.textContent = `Pushed ${timeAgo(data.lastPushAt)}`;
  badge.title = "Last push to a public repository";
  badge.hidden = false;
}

export function initGitHub() {
  const section = document.getElementById("github");
  const body = document.getElementById("ghBody");
  const updated = document.getElementById("ghUpdated");
  if (!section || !body) return;

  let shownEntry = null;
  let loading = false;

  function updateTimestamp() {
    if (shownEntry) updated.textContent = `Updated ${timeAgo(shownEntry.savedAt)}`;
  }

  function show(entry) {
    shownEntry = entry;
    revealIndex = 0;
    const d = entry.data;
    const parts = [renderStats(d), renderHeatmap(d), renderStack(d), renderRepos(d)].filter(Boolean);
    body.replaceChildren(...parts);
    revealOnScroll(parts);
    section.setAttribute("aria-busy", "false");
    updateLastActive(d);
    updateTimestamp();
  }

  async function load() {
    if (loading) return;
    // Whatever this browser saw last goes on screen straight away.
    const cached = readCache();
    if (cached && !shownEntry) show(cached);
    if (cached && Date.now() - cached.savedAt < CHECK_EVERY_MS) return;

    loading = true;
    try {
      const snapshot = await fetchNewestSnapshot();
      if (snapshot && (!shownEntry || snapshot.savedAt > shownEntry.savedAt)) {
        show(writeCache(snapshot));
      } else if (!shownEntry) {
        // Nothing saved and nothing published could be read: most likely offline.
        section.setAttribute("aria-busy", "false");
        body.replaceChildren(renderError(load));
      }
    } finally {
      loading = false;
    }
  }

  setInterval(updateTimestamp, 60000);
  load();
}
