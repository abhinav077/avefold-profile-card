import { test } from "node:test";
import assert from "node:assert/strict";
import {
  calendarFromContributions,
  calendarFromEvents,
  isSavedSummary,
  newestSummary,
  calendarHighlights,
  countLanguages,
  levelFor,
  mainLanguages,
  summarize,
  timeAgo,
  dayKey,
  FALLBACK_DAYS,
} from "../../js/github-data.js";

const now = new Date(2026, 11, 20, 15, 0); // 20 Dec 2026, 3 pm local

test("levelFor maps counts to 0-4 relative to the busiest day", () => {
  assert.equal(levelFor(0, 10), 0);
  assert.equal(levelFor(1, 10), 1);
  assert.equal(levelFor(5, 10), 2);
  assert.equal(levelFor(10, 10), 4);
  assert.equal(levelFor(3, 0), 0);
});

test("calendarFromContributions sorts days and clamps bad levels", () => {
  const days = calendarFromContributions([
    { date: "2026-12-20", count: 3, level: 9 },
    { date: "2026-12-18", count: "2", level: 1 },
    null,
    { date: "2026-12-19", count: 0, level: -1 },
  ]);
  assert.deepEqual(days, [
    { date: "2026-12-18", count: 2, level: 1 },
    { date: "2026-12-19", count: 0, level: 0 },
    { date: "2026-12-20", count: 3, level: 4 },
  ]);
});

test("calendarFromEvents covers the fallback window, oldest first, ending today", () => {
  const days = calendarFromEvents([], now);
  assert.equal(days.length, FALLBACK_DAYS);
  assert.equal(days.at(-1).date, "2026-12-20");
  assert.equal(days[0].date, "2026-09-21");
});

test("calendarFromEvents buckets by local day, ignores older events, and sets levels", () => {
  const events = [
    { created_at: new Date(2026, 11, 20, 9).toISOString() },
    { created_at: new Date(2026, 11, 20, 1).toISOString() },
    { created_at: new Date(2026, 11, 19, 23).toISOString() },
    { created_at: new Date(2025, 0, 1).toISOString() }, // outside the window
  ];
  const days = calendarFromEvents(events, now);
  assert.deepEqual(days.at(-1), { date: "2026-12-20", count: 2, level: 4 });
  assert.deepEqual(days.at(-2), { date: "2026-12-19", count: 1, level: 2 });
  assert.equal(days.reduce((s, d) => s + d.count, 0), 3);
});

test("calendarFromEvents handles month and year boundaries", () => {
  const jan2 = new Date(2027, 0, 2, 12);
  const days = calendarFromEvents([{ created_at: new Date(2026, 11, 31, 12).toISOString() }], jan2);
  assert.equal(days.at(-1).date, "2027-01-02");
  assert.equal(days.find((d) => d.date === "2026-12-31").count, 1);
});

test("calendarHighlights finds the longest streak and busiest day", () => {
  const counts = [1, 2, 0, 3, 3, 3, 0, 9, 0];
  const days = counts.map((count, i) => ({ date: `2026-12-${String(i + 1).padStart(2, "0")}`, count }));
  const { longestStreak, busiest } = calendarHighlights(days);
  assert.equal(longestStreak, 3);
  assert.deepEqual(busiest, { date: "2026-12-08", count: 9 });
  assert.deepEqual(calendarHighlights([{ date: "x", count: 0 }]), { longestStreak: 0, busiest: null });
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

const user = { login: "x", html_url: "https://github.com/x", public_repos: 6, followers: 1, created_at: "2022-01-01T00:00:00Z" };

test("summarize counts stars on original repos only and keeps the 4 newest", () => {
  const repos = [
    { name: "a", stargazers_count: 3, pushed_at: "2026-12-01T00:00:00Z" },
    { name: "b", stargazers_count: 2, pushed_at: "2026-12-10T00:00:00Z" },
    { name: "fork", stargazers_count: 100, fork: true, pushed_at: "2026-12-19T00:00:00Z" },
    { name: "c", stargazers_count: 0, pushed_at: "2026-11-01T00:00:00Z" },
    { name: "d", stargazers_count: 1, pushed_at: "2026-12-15T00:00:00Z" },
    { name: "e", stargazers_count: 0, pushed_at: "2025-01-01T00:00:00Z" },
  ];
  const s = summarize({ user, repos }, now);
  assert.equal(s.stars, 6);
  assert.deepEqual(s.recent.map((r) => r.name), ["d", "b", "a", "c"]);
  assert.equal(s.lastPushAt, "2026-12-15T00:00:00Z", "forks don't count as your own pushes");
  assert.equal(s.memberSince, 2022);
});

test("summarize prefers the contribution calendar when it is available", () => {
  const contributions = [
    { date: "2026-12-19", count: 4, level: 2 },
    { date: "2026-12-20", count: 6, level: 3 },
  ];
  const s = summarize({ user, repos: [], events: [], contributions }, now);
  assert.equal(s.calendar.source, "contributions");
  assert.equal(s.calendar.total, 10);
  assert.equal(s.calendar.capped, false);
});

test("summarize falls back to events and flags a capped total", () => {
  const events = Array.from({ length: 300 }, (_, i) => ({ created_at: new Date(now.getTime() - i * 60000).toISOString() }));
  const s = summarize({ user, repos: [], events, contributions: null }, now);
  assert.equal(s.calendar.source, "events");
  assert.equal(s.calendar.total, 300);
  assert.equal(s.calendar.capped, true);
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

test("mainLanguages keeps languages with at least a tenth of repos and drops Other", () => {
  const langs = mainLanguages([
    { name: "TypeScript", count: 14 },
    { name: "JavaScript", count: 6 },
    { name: "HTML", count: 1 },
    { name: "Kotlin", count: 1 },
    { name: "Other", count: 3 },
  ]);
  assert.deepEqual(langs.map((l) => l.name), ["TypeScript", "JavaScript"]);
  assert.equal(Math.round(langs[0].share * 100), 56);
  assert.deepEqual(mainLanguages([]), []);
});

const savedData = () => ({ login: "a", recent: [], languages: [], calendar: { days: [] } });

test("isSavedSummary accepts a saved copy and rejects anything else", () => {
  assert.equal(isSavedSummary({ savedAt: 1, data: savedData() }), true);
  assert.equal(isSavedSummary(null), false);
  assert.equal(isSavedSummary("<!doctype html>"), false);
  assert.equal(isSavedSummary({ savedAt: "yesterday", data: savedData() }), false);
  assert.equal(isSavedSummary({ savedAt: 1, data: { ...savedData(), calendar: null } }), false);
  assert.equal(isSavedSummary({ savedAt: 1, data: { login: "a" } }), false);
});

test("newestSummary picks the latest valid copy and treats future times as now", () => {
  const now = 10_000;
  const older = { savedAt: 1000, data: savedData() };
  const newer = { savedAt: 5000, data: savedData() };
  assert.equal(newestSummary([older, newer, null, { savedAt: 9000 }], now).savedAt, 5000);
  assert.equal(newestSummary([], now), null);
  assert.equal(newestSummary([undefined, "bad"], now), null);
  const future = newestSummary([{ savedAt: now + 99_999, data: savedData() }, newer], now);
  assert.equal(future.savedAt, now);
});
