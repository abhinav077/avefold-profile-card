import { test } from "node:test";
import assert from "node:assert/strict";
import { countActivity, countLanguages, summarize, timeAgo, dayKey } from "../../js/github-data.js";

const now = new Date(2026, 11, 20, 15, 0); // 20 Dec 2026, 3 pm local

test("countActivity returns 30 days, oldest first, ending today", () => {
  const days = countActivity([], now);
  assert.equal(days.length, 30);
  assert.equal(days[29].date, "2026-12-20");
  assert.equal(days[0].date, "2026-11-21");
});

test("countActivity buckets events by local day and ignores older ones", () => {
  const events = [
    { created_at: new Date(2026, 11, 20, 9).toISOString() },
    { created_at: new Date(2026, 11, 20, 1).toISOString() },
    { created_at: new Date(2026, 11, 19, 23).toISOString() },
    { created_at: new Date(2026, 9, 1).toISOString() }, // outside the window
  ];
  const days = countActivity(events, now);
  assert.equal(days[29].count, 2);
  assert.equal(days[28].count, 1);
  assert.equal(days.reduce((s, d) => s + d.count, 0), 3);
});

test("countActivity handles month and year boundaries", () => {
  const jan2 = new Date(2027, 0, 2, 12);
  const days = countActivity([{ created_at: new Date(2026, 11, 31, 12).toISOString() }], jan2);
  assert.equal(days[29].date, "2027-01-02");
  assert.equal(days.find((d) => d.date === "2026-12-31").count, 1);
});

test("countLanguages skips forks and repos without a language", () => {
  const langs = countLanguages([
    { language: "TypeScript" },
    { language: "TypeScript" },
    { language: "Go", fork: true },
    { language: null },
    { language: "C++" },
  ]);
  assert.deepEqual(langs, [
    { name: "TypeScript", count: 2 },
    { name: "C++", count: 1 },
  ]);
});

test("countLanguages groups the long tail into Other", () => {
  const repos = ["A", "A", "A", "B", "B", "C", "D", "E", "F"].map((language) => ({ language }));
  const langs = countLanguages(repos, 5);
  assert.equal(langs.length, 5);
  assert.deepEqual(langs[4], { name: "Other", count: 2 });
  assert.equal(langs.reduce((s, l) => s + l.count, 0), repos.length);
});

test("summarize counts stars on original repos only and keeps the 4 newest", () => {
  const repos = [
    { name: "a", stargazers_count: 3, pushed_at: "2026-12-01T00:00:00Z" },
    { name: "b", stargazers_count: 2, pushed_at: "2026-12-10T00:00:00Z" },
    { name: "fork", stargazers_count: 100, fork: true, pushed_at: "2026-12-19T00:00:00Z" },
    { name: "c", stargazers_count: 0, pushed_at: "2026-11-01T00:00:00Z" },
    { name: "d", stargazers_count: 1, pushed_at: "2026-12-15T00:00:00Z" },
    { name: "e", stargazers_count: 0, pushed_at: "2025-01-01T00:00:00Z" },
  ];
  const s = summarize({ user: { login: "x", public_repos: 6, followers: 1, created_at: "2022-01-01T00:00:00Z" }, repos, events: [] }, now);
  assert.equal(s.stars, 6);
  assert.deepEqual(s.recent.map((r) => r.name), ["d", "b", "a", "c"]);
  assert.equal(s.memberSince, 2022);
  assert.equal(s.activityCapped, false);
});

test("summarize flags the total as capped when 300 events all fall inside the window", () => {
  const events = Array.from({ length: 300 }, (_, i) => ({ created_at: new Date(now.getTime() - i * 60000).toISOString() }));
  const s = summarize({ user: { created_at: "2022-01-01T00:00:00Z" }, repos: [], events }, now);
  assert.equal(s.activityCapped, true);
  assert.equal(s.activityTotal, 300);
});

test("timeAgo reads naturally", () => {
  const base = now.getTime();
  assert.equal(timeAgo(base - 10_000, base), "just now");
  assert.equal(timeAgo(base - 5 * 60_000, base), "5 minutes ago");
  assert.equal(timeAgo(base - 3 * 86_400_000, base), "3 days ago");
  assert.equal(timeAgo(base - 86_400_000, base), "yesterday");
});

test("dayKey pads month and day", () => {
  assert.equal(dayKey(new Date(2026, 0, 5)), "2026-01-05");
});
