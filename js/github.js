import { summarize, timeAgo, calendarHighlights, mainLanguages, FALLBACK_DAYS } from "./github-data.js";
import { revealOnScroll } from "./effects.js";
import { profile } from "./profile.js";

const API = "https://api.github.com";
// Public mirror of the contribution graph on a GitHub profile. It includes private
// contributions (as counts only) when the profile setting to show them is on.
const CONTRIBUTIONS_API = "https://github-contributions-api.jogruber.de/v4";
const CACHE_KEY = `gh-summary:${profile.githubUser}:v2`;
const FRESH_FOR_MS = 30 * 60 * 1000; // The unauthenticated API allows 60 requests an hour per visitor.
const TIMEOUT_MS = 10000;

class GitHubError extends Error {
  constructor(kind, message, resetAt) {
    super(message);
    this.kind = kind; // "rate-limit" | "not-found" | "network" | "http"
    this.resetAt = resetAt;
  }
}

async function getJSON(path, signal) {
  let res;
  try {
    res = await fetch(API + path, { signal, headers: { Accept: "application/vnd.github+json" } });
  } catch (error) {
    if (error.name === "AbortError") throw new GitHubError("network", "GitHub took too long to respond.");
    throw new GitHubError("network", "Couldn't reach GitHub.");
  }
  if (res.ok) return res.json();

  const remaining = res.headers.get("x-ratelimit-remaining");
  if ((res.status === 403 || res.status === 429) && remaining === "0") {
    const reset = Number(res.headers.get("x-ratelimit-reset")) * 1000;
    throw new GitHubError("rate-limit", "GitHub's hourly limit for this network has been reached.", reset || undefined);
  }
  if (res.status === 404) throw new GitHubError("not-found", "GitHub user not found.");
  throw new GitHubError("http", `GitHub returned an error (${res.status}).`);
}

// The full-year calendar is a nice extra: if it fails, fall back to public events instead of failing.
async function getContributions(user, signal) {
  try {
    const res = await fetch(`${CONTRIBUTIONS_API}/${user}?y=last`, { signal });
    if (!res.ok) return null;
    const body = await res.json();
    return Array.isArray(body.contributions) ? body.contributions : null;
  } catch {
    return null;
  }
}

// Events come 100 per page, newest first, at most 3 pages. Keep paging only while the
// oldest event fetched is still inside the window, so a busy stretch isn't cut short.
async function getRecentEvents(user, signal) {
  const windowStart = Date.now() - FALLBACK_DAYS * 86400000;
  const events = [];
  for (let page = 1; page <= 3; page++) {
    const batch = await getJSON(`/users/${user}/events/public?per_page=100&page=${page}`, signal);
    events.push(...batch);
    const oldest = batch[batch.length - 1];
    if (batch.length < 100 || !oldest || new Date(oldest.created_at).getTime() < windowStart) break;
  }
  return events;
}

async function fetchSummary() {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  const user = encodeURIComponent(profile.githubUser);
  try {
    const [userData, repos, contributions] = await Promise.all([
      getJSON(`/users/${user}`, controller.signal),
      getJSON(`/users/${user}/repos?per_page=100&sort=pushed`, controller.signal),
      getContributions(user, controller.signal),
    ]);
    const events = contributions ? [] : await getRecentEvents(user, controller.signal);
    return summarize({ user: userData, repos, events, contributions });
  } finally {
    clearTimeout(timer);
  }
}

function readCache() {
  try {
    const parsed = JSON.parse(localStorage.getItem(CACHE_KEY) || "null");
    return parsed && parsed.savedAt && parsed.data ? parsed : null;
  } catch {
    return null;
  }
}

function writeCache(data) {
  const entry = { savedAt: Date.now(), data };
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(entry));
  } catch {
    // Storage full or blocked: the panel still works, it just refetches next time.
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
  const finalText = numberFormat.format(target) + suffix;
  if (reduceMotion.matches || !("IntersectionObserver" in window) || target === 0) {
    node.textContent = finalText;
    return;
  }
  node.textContent = "0";
  const observer = new IntersectionObserver((entries) => {
    if (!entries.some((e) => e.isIntersecting)) return;
    observer.disconnect();
    const duration = 1400;
    const start = performance.now();
    const step = (time) => {
      const t = Math.min(1, (time - start) / duration);
      const eased = t === 1 ? 1 : 1 - Math.pow(2, -10 * t); // ease-out expo
      node.textContent = numberFormat.format(Math.round(target * eased));
      if (t < 1) requestAnimationFrame(step);
      else node.textContent = finalText;
    };
    requestAnimationFrame(step);
  });
  observer.observe(node);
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
  const rows = data.recent.map((repo) => {
    const meta = [];
    if (repo.language) {
      meta.push(el("span", {}, [el("span", { class: "lang-dot", style: { background: languageColor(repo.language) }, "aria-hidden": "true" }), repo.language]));
    }
    if (repo.stars) meta.push(el("span", {}, [icon("star", "icon icon-small"), String(repo.stars)]));
    meta.push(el("span", { text: `Updated ${timeAgo(repo.pushedAt)}` }));
    return el("li", { class: "repo" }, [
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

function renderError(error, onRetry) {
  let detail = "Try again in a moment.";
  if (error.kind === "rate-limit" && error.resetAt) {
    const time = new Intl.DateTimeFormat("en", { hour: "numeric", minute: "2-digit" }).format(error.resetAt);
    detail = `It resets at ${time}. The full profile is still on GitHub.`;
  } else if (error.kind === "network") {
    detail = "Check your connection, then try again.";
  }
  const retry = el("button", { class: "button button-small", type: "button" }, [icon("refresh", "icon icon-small"), "Try again"]);
  retry.addEventListener("click", onRetry);
  return el("div", { class: "gh-error", role: "alert" }, [
    el("h3", { text: "GitHub activity didn't load" }),
    el("p", { text: `${error.message} ${detail}` }),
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
  const notice = document.getElementById("ghNotice");
  const refresh = document.getElementById("ghRefresh");
  if (!section || !body) return;

  let shownEntry = null;
  let loading = false;

  function showNotice(text) {
    notice.textContent = text || "";
    notice.hidden = !text;
  }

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

  async function load({ force = false } = {}) {
    if (loading) return;
    const cached = readCache();
    if (cached && !shownEntry) show(cached);
    if (cached && !force && Date.now() - cached.savedAt < FRESH_FOR_MS) return;

    loading = true;
    refresh.disabled = true;
    section.setAttribute("aria-busy", "true");
    try {
      const data = await fetchSummary();
      show(writeCache(data));
      showNotice("");
    } catch (error) {
      section.setAttribute("aria-busy", "false");
      const known = error instanceof GitHubError ? error : new GitHubError("http", "Something went wrong loading GitHub data.");
      if (shownEntry) {
        // Keep the saved data on screen and explain why it wasn't refreshed.
        showNotice(`${known.message} Showing data saved ${timeAgo(shownEntry.savedAt)}.`);
      } else {
        body.replaceChildren(renderError(known, () => load({ force: true })));
      }
    } finally {
      loading = false;
      refresh.disabled = false;
    }
  }

  refresh.addEventListener("click", () => load({ force: true }));
  setInterval(updateTimestamp, 60000);
  load();
}
