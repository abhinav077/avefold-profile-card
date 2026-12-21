// Fetches the GitHub summary for the scheduled job (scripts/github-snapshot.js). The page
// itself never calls the GitHub API: it reads the copy this job saves every two hours.
import { summarize, FALLBACK_DAYS } from "../js/github-data.js";

const API = "https://api.github.com";
// Public mirror of the contribution graph on a GitHub profile. It includes private
// contributions (as counts only) when the profile setting to show them is on.
const CONTRIBUTIONS_API = "https://github-contributions-api.jogruber.de/v4";

export class GitHubError extends Error {
  constructor(kind, message, resetAt) {
    super(message);
    this.kind = kind; // "rate-limit" | "not-found" | "network" | "http"
    this.resetAt = resetAt;
  }
}

async function getJSON(path, { signal, token }) {
  const headers = { Accept: "application/vnd.github+json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  let res;
  try {
    res = await fetch(API + path, { signal, headers });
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
async function getContributions(user, { signal }) {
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
async function getRecentEvents(user, options) {
  const windowStart = Date.now() - FALLBACK_DAYS * 86400000;
  const events = [];
  for (let page = 1; page <= 3; page++) {
    const batch = await getJSON(`/users/${user}/events/public?per_page=100&page=${page}`, options);
    events.push(...batch);
    const oldest = batch[batch.length - 1];
    if (batch.length < 100 || !oldest || new Date(oldest.created_at).getTime() < windowStart) break;
  }
  return events;
}

// Two GitHub API calls (profile and repos) plus the contribution calendar. Events are only
// fetched, up to three more calls, when the calendar is unavailable.
export async function fetchSummary(login, { token, timeoutMs = 10000 } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const user = encodeURIComponent(login);
  const options = { signal: controller.signal, token };
  try {
    const [userData, repos, contributions] = await Promise.all([
      getJSON(`/users/${user}`, options),
      getJSON(`/users/${user}/repos?per_page=100&sort=pushed`, options),
      getContributions(user, options),
    ]);
    const events = contributions ? [] : await getRecentEvents(user, options);
    return summarize({ user: userData, repos, events, contributions });
  } finally {
    clearTimeout(timer);
  }
}
