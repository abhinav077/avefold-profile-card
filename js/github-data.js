// Pure functions that turn raw GitHub API responses into the small summary the panel shows.
// Kept free of DOM and network code so they are easy to test.

export const ACTIVITY_DAYS = 30;

// Local calendar date as YYYY-MM-DD.
export function dayKey(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

// Counts public events per day for the last `days` days, oldest first, ending today.
export function countActivity(events, now = new Date(), days = ACTIVITY_DAYS) {
  const keys = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    keys.push(dayKey(d));
  }
  const counts = Object.fromEntries(keys.map((k) => [k, 0]));
  for (const event of events) {
    const key = dayKey(new Date(event.created_at));
    if (key in counts) counts[key] += 1;
  }
  return keys.map((date) => ({ date, count: counts[date] }));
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

export function summarize({ user, repos, events }, now = new Date()) {
  const own = repos.filter((r) => !r.fork);
  const recent = [...own]
    .sort((a, b) => new Date(b.pushed_at) - new Date(a.pushed_at))
    .slice(0, 4)
    .map((r) => ({
      name: r.name,
      url: r.html_url,
      description: r.description || "",
      language: r.language || "",
      stars: r.stargazers_count || 0,
      pushedAt: r.pushed_at,
    }));

  const activity = countActivity(events, now);
  // GitHub serves at most 300 recent events. If all 300 fall inside the window, the true total is higher.
  const oldest = events[events.length - 1];
  const windowStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (ACTIVITY_DAYS - 1));
  const activityCapped = events.length >= 300 && oldest && new Date(oldest.created_at) >= windowStart;

  return {
    login: user.login,
    url: user.html_url,
    publicRepos: user.public_repos,
    followers: user.followers,
    stars: own.reduce((sum, r) => sum + (r.stargazers_count || 0), 0),
    memberSince: new Date(user.created_at).getFullYear(),
    languages: countLanguages(repos),
    recent,
    activity,
    activityTotal: activity.reduce((sum, d) => sum + d.count, 0),
    activityCapped: Boolean(activityCapped),
  };
}

// "3 days ago", "in 2 hours", etc.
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
