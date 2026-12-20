import { summarize, timeAgo, ACTIVITY_DAYS } from "./github-data.js";
import { profile } from "./profile.js";

const API = "https://api.github.com";
const CACHE_KEY = `gh-summary:${profile.githubUser}:v1`;
const FRESH_FOR_MS = 30 * 60 * 1000; // Unauthenticated API allows 60 requests an hour per visitor.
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
    throw new GitHubError("network", "Couldn't reach GitHub. Check your connection.");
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

// GitHub returns events 100 per page, newest first, up to 3 pages.
// Keep paging only while the oldest event fetched is still inside the activity window,
// so a busy month isn't cut off at 100 events.
async function fetchRecentEvents(user, signal) {
  const windowStart = Date.now() - ACTIVITY_DAYS * 86400000;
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
    const [userData, repos, events] = await Promise.all([
      getJSON(`/users/${user}`, controller.signal),
      getJSON(`/users/${user}/repos?per_page=100&sort=pushed`, controller.signal),
      fetchRecentEvents(user, controller.signal),
    ]);
    return summarize({ user: userData, repos, events });
  } finally {
    clearTimeout(timer);
  }
}

function readCache() {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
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

/* ---------- Rendering (DOM only, text set with textContent so API data can't inject HTML) ---------- */

function el(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key === "class") node.className = value;
    else if (key === "text") node.textContent = value;
    else if (key === "style") Object.assign(node.style, value);
    else node.setAttribute(key, value);
  }
  for (const child of [].concat(children)) if (child) node.append(child);
  return node;
}

const numberFormat = new Intl.NumberFormat("en");
const dateFormat = new Intl.DateTimeFormat("en", { day: "numeric", month: "short" });

function renderStats(data) {
  const stat = (value, label) => el("div", { class: "stat" }, [el("dt", { text: label }), el("dd", { text: value })]);
  return el("dl", { class: "stats" }, [
    stat(numberFormat.format(data.publicRepos), "Public repos"),
    stat(numberFormat.format(data.followers), "Followers"),
    stat(numberFormat.format(data.stars), "Stars earned"),
    stat(String(data.memberSince), "On GitHub since"),
  ]);
}

function renderActivity(data) {
  const max = Math.max(1, ...data.activity.map((d) => d.count));
  const activeDays = data.activity.filter((d) => d.count > 0).length;
  const summary =
    data.activityTotal === 0
      ? "No public activity in the last 30 days."
      : `${data.activityTotal}${data.activityCapped ? "+" : ""} public events on ${activeDays} of the last 30 days.`;

  const bars = el(
    "div",
    { class: "activity", role: "img", "aria-label": summary },
    data.activity.map((day) => {
      const bar = el("span", {
        class: "activity-day",
        title: `${dateFormat.format(new Date(day.date + "T00:00"))}: ${day.count} ${day.count === 1 ? "event" : "events"}`,
        style: { height: day.count ? `${Math.max(12, (day.count / max) * 100)}%` : "3px" },
      });
      if (day.count) bar.setAttribute("data-active", "");
      return bar;
    }),
  );
  const first = data.activity[0];
  return el("div", {}, [
    el("h3", { class: "gh-section-title" }, [
      document.createTextNode("Last 30 days "),
      el("span", { class: "gh-section-sub", text: `${data.activityTotal}${data.activityCapped ? "+" : ""} public events` }),
    ]),
    bars,
    el("div", { class: "activity-axis", "aria-hidden": "true" }, [
      el("span", { text: first ? dateFormat.format(new Date(first.date + "T00:00")) : "" }),
      el("span", { text: "Today" }),
    ]),
  ]);
}

function renderLanguages(data) {
  if (!data.languages.length) return null;
  const total = data.languages.reduce((sum, l) => sum + l.count, 0);
  const color = (i) => `var(--lang-${Math.min(i + 1, 5)})`;
  const bar = el(
    "div",
    { class: "lang-bar", "aria-hidden": "true" },
    data.languages.map((l, i) => el("span", { style: { width: `${(l.count / total) * 100}%`, background: color(i) } })),
  );
  const legend = el(
    "ul",
    { class: "lang-legend" },
    data.languages.map((l, i) =>
      el("li", {}, [
        el("span", { class: "lang-swatch", style: { background: color(i) }, "aria-hidden": "true" }),
        el("span", { text: l.name }),
        el("span", { class: "lang-count", text: `${l.count} ${l.count === 1 ? "repo" : "repos"}` }),
      ]),
    ),
  );
  return el("div", {}, [el("h3", { class: "gh-section-title", text: "Languages across repos" }), bar, legend]);
}

function renderRepos(data) {
  if (!data.recent.length) return null;
  const items = data.recent.map((repo) => {
    const meta = [repo.language, repo.stars ? `${repo.stars} ${repo.stars === 1 ? "star" : "stars"}` : "", `Updated ${timeAgo(repo.pushedAt)}`]
      .filter(Boolean)
      .map((text) => el("span", { text }));
    return el("li", { class: "repo" }, [
      el("a", { class: "repo-name", href: repo.url, target: "_blank", rel: "noopener", text: repo.name }),
      repo.description ? el("p", { class: "repo-desc", text: repo.description }) : null,
      el("div", { class: "repo-meta" }, meta),
    ]);
  });
  return el("div", {}, [el("h3", { class: "gh-section-title", text: "Recently updated" }), el("ul", { class: "repos" }, items)]);
}

function renderError(error, onRetry) {
  let detail = "Try again in a moment.";
  if (error.kind === "rate-limit" && error.resetAt) {
    const time = new Intl.DateTimeFormat("en", { hour: "numeric", minute: "2-digit" }).format(error.resetAt);
    detail = `It resets at ${time}. You can still see the profile on GitHub.`;
  } else if (error.kind === "network") {
    detail = "Check your connection, then try again.";
  }
  const retry = el("button", { class: "button button-small", type: "button", text: "Try again" });
  retry.addEventListener("click", onRetry);
  return el("div", { class: "gh-error", role: "alert" }, [
    el("h3", { text: "GitHub activity didn't load" }),
    el("p", { text: `${error.message} ${detail}` }),
    retry,
  ]);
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
    const parts = [renderStats(entry.data), renderActivity(entry.data), renderLanguages(entry.data), renderRepos(entry.data)];
    body.replaceChildren(...parts.filter(Boolean));
    section.setAttribute("aria-busy", "false");
    updateTimestamp();
  }

  async function load({ force = false } = {}) {
    if (loading) return;
    const cached = readCache();
    if (cached && !shownEntry) show(cached);
    if (cached && !force && Date.now() - cached.savedAt < FRESH_FOR_MS) return;

    loading = true;
    refresh.disabled = true;
    refresh.textContent = "Refreshing";
    section.setAttribute("aria-busy", "true");
    try {
      const data = await fetchSummary();
      show(writeCache(data));
      showNotice("");
    } catch (error) {
      section.setAttribute("aria-busy", "false");
      const kind = error instanceof GitHubError ? error : new GitHubError("http", "Something went wrong loading GitHub data.");
      if (shownEntry) {
        // Keep the saved data on screen and explain why it wasn't refreshed.
        showNotice(`${kind.message} Showing data saved ${timeAgo(shownEntry.savedAt)}.`);
      } else {
        body.replaceChildren(renderError(kind, () => load({ force: true })));
      }
    } finally {
      loading = false;
      refresh.disabled = false;
      refresh.textContent = "Refresh";
    }
  }

  refresh.addEventListener("click", () => load({ force: true }));
  // Keep "Updated 3 minutes ago" accurate while the page stays open.
  setInterval(updateTimestamp, 60000);
  load();
}
