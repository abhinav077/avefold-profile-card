// Pure functions that turn raw API responses into the small summary the page shows.
// No DOM or network code here, so they are easy to unit test.

export const FALLBACK_DAYS = 91; // GitHub's public events API only goes back about 90 days.

// Local calendar date as YYYY-MM-DD.
export function dayKey(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

// 0 for no activity, otherwise 1–4 by share of the busiest day (same idea as GitHub's graph).
export function levelFor(count, max) {
  if (!count || !max) return 0;
  return Math.min(4, Math.max(1, Math.ceil((count / max) * 4)));
}

// Contribution calendar from the contributions API: [{ date, count, level }], oldest first.
export function calendarFromContributions(list) {
  const days = [...list]
    .filter((d) => d && typeof d.date === "string")
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((d) => ({ date: d.date, count: Number(d.count) || 0, level: Math.min(4, Math.max(0, Number(d.level) || 0)) }));
  return days;
}

// Fallback calendar built from public events, for the last `days` days ending today.
export function calendarFromEvents(events, now = new Date(), days = FALLBACK_DAYS) {
  const keys = [];
  for (let i = days - 1; i >= 0; i--) {
    keys.push(dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - i)));
  }
  const counts = Object.fromEntries(keys.map((k) => [k, 0]));
  for (const event of events) {
    const key = dayKey(new Date(event.created_at));
    if (key in counts) counts[key] += 1;
  }
  const max = Math.max(0, ...Object.values(counts));
  return keys.map((date) => ({ date, count: counts[date], level: levelFor(counts[date], max) }));
}

// Longest run of consecutive days with at least one contribution, and the busiest day.
export function calendarHighlights(days) {
  let longest = 0;
  let run = 0;
  let busiest = null;
  for (const day of days) {
    run = day.count > 0 ? run + 1 : 0;
    longest = Math.max(longest, run);
    if (day.count > 0 && (!busiest || day.count > busiest.count)) busiest = day;
  }
  return { longestStreak: longest, busiest };
}

// Primary language of each original (non-fork) repo, most used first.
export function countLanguages(repos, limit = 5) {
  const tally = new Map();
  for (const repo of repos) {
    if (repo.fork || !repo.language) continue;
    tally.set(repo.language, (tally.get(repo.language) || 0) + 1);
  }
  const sorted = [...tally.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  if (sorted.length <= limit) return sorted;
  const top = sorted.slice(0, limit - 1);
  const rest = sorted.slice(limit - 1).reduce((sum, l) => sum + l.count, 0);
  return [...top, { name: "Other", count: rest }];
}

// Only the languages that make up a real share of the work (10% of repos by default),
// so a one-off HTML page or a single Kotlin experiment doesn't show up as a "skill".
export function mainLanguages(languages, minShare = 0.1) {
  const total = languages.reduce((sum, l) => sum + l.count, 0);
  if (!total) return [];
  return languages
    .filter((l) => l.name !== "Other")
    .map((l) => ({ ...l, share: l.count / total }))
    .filter((l) => l.share >= minShare);
}

export function summarize({ user, repos, events = [], contributions = null }, now = new Date()) {
  const own = repos.filter((r) => !r.fork);
  const byPush = [...own].sort((a, b) => new Date(b.pushed_at) - new Date(a.pushed_at));
  const recent = byPush.slice(0, 4).map((r) => ({
    name: r.name,
    url: r.html_url,
    description: r.description || "",
    language: r.language || "",
    stars: r.stargazers_count || 0,
    pushedAt: r.pushed_at,
  }));

  let calendar;
  if (contributions && contributions.length) {
    const days = calendarFromContributions(contributions);
    calendar = { source: "contributions", days, total: days.reduce((s, d) => s + d.count, 0), capped: false };
  } else {
    const days = calendarFromEvents(events, now);
    // GitHub serves at most 300 events. If all 300 fall inside the window, the real total is higher.
    const oldest = events[events.length - 1];
    const windowStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (FALLBACK_DAYS - 1));
    const capped = events.length >= 300 && !!oldest && new Date(oldest.created_at) >= windowStart;
    calendar = { source: "events", days, total: days.reduce((s, d) => s + d.count, 0), capped };
  }

  return {
    login: user.login,
    url: user.html_url,
    publicRepos: user.public_repos,
    followers: user.followers,
    stars: own.reduce((sum, r) => sum + (r.stargazers_count || 0), 0),
    memberSince: new Date(user.created_at).getFullYear(),
    lastPushAt: byPush[0]?.pushed_at || null,
    languages: countLanguages(repos),
    recent,
    calendar,
  };
}

// "3 days ago", "yesterday", "just now".
export function timeAgo(isoOrMs, now = Date.now()) {
  const then = typeof isoOrMs === "number" ? isoOrMs : new Date(isoOrMs).getTime();
  const seconds = Math.round((then - now) / 1000);
  const units = [
    ["year", 31536000],
    ["month", 2592000],
    ["week", 604800],
    ["day", 86400],
    ["hour", 3600],
    ["minute", 60],
  ];
  const rtf = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
  for (const [unit, size] of units) {
    if (Math.abs(seconds) >= size) return rtf.format(Math.round(seconds / size), unit);
  }
  return "just now";
}

// A saved copy of the summary: { savedAt: ms, data }. Anything else (an HTML error page,
// a half-written file, an old format) is ignored rather than drawn.
export function isSavedSummary(entry) {
  const d = entry && entry.data;
  return (
    !!d &&
    Number.isFinite(entry.savedAt) &&
    typeof d.login === "string" &&
    Array.isArray(d.recent) &&
    Array.isArray(d.languages) &&
    !!d.calendar &&
    Array.isArray(d.calendar.days)
  );
}

// The most recently saved of several copies, or null. A time in the future (a skewed
// clock) counts as now, so it can't stay "newest" forever.
export function newestSummary(entries, now = Date.now()) {
  let best = null;
  for (const entry of entries) {
    if (!isSavedSummary(entry)) continue;
    const savedAt = Math.min(entry.savedAt, now);
    if (!best || savedAt > best.savedAt) best = { ...entry, savedAt };
  }
  return best;
}
