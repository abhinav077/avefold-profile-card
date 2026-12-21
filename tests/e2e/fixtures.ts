import { test as base, expect, type Page, type Route } from "@playwright/test";
import { summarize } from "../../js/github-data.js";

const DAY = 86400000;

export function makeUser() {
  return {
    login: "abhinav077",
    html_url: "https://github.com/abhinav077",
    public_repos: 12,
    followers: 7,
    created_at: "2022-08-14T10:00:00Z",
  };
}

export function makeRepos() {
  const now = Date.now();
  return [
    { name: "pairrun", html_url: "https://github.com/abhinav077/pairrun", description: "Performance testing for pull requests", language: "TypeScript", stargazers_count: 40, fork: false, pushed_at: new Date(now - 2 * 3600000).toISOString() },
    { name: "sentra", html_url: "https://github.com/abhinav077/sentra", description: "Browser automation platform", language: "TypeScript", stargazers_count: 20, fork: false, pushed_at: new Date(now - 3 * DAY).toISOString() },
    { name: "dotfiles", html_url: "https://github.com/abhinav077/dotfiles", description: null, language: "Shell", stargazers_count: 1, fork: false, pushed_at: new Date(now - 20 * DAY).toISOString() },
    { name: "algos", html_url: "https://github.com/abhinav077/algos", description: "<img src=x onerror=alert(1)>", language: "C++", stargazers_count: 0, fork: false, pushed_at: new Date(now - 40 * DAY).toISOString() },
    { name: "forked-lib", html_url: "https://github.com/abhinav077/forked-lib", description: "A fork", language: "Go", stargazers_count: 500, fork: true, pushed_at: new Date(now - DAY).toISOString() },
  ];
}

// `count` events spread over the last few days, newest first.
export function makeEvents(count: number, spacingMs = 3600000) {
  const now = Date.now();
  return Array.from({ length: count }, (_, i) => ({ id: String(i), type: "PushEvent", created_at: new Date(now - i * spacingMs).toISOString() }));
}

// A year of daily contributions ending today, with a few busy days.
export function makeContributions(days = 365) {
  const today = new Date();
  return Array.from({ length: days }, (_, i) => {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - (days - 1 - i));
    const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const count = i === days - 1 ? 20 : i % 7 === 0 ? 0 : (i % 5) + 1; // today is the busiest day
    const level = count === 0 ? 0 : Math.min(4, Math.ceil(count / 5));
    return { date, count, level };
  });
}

export type GitHubMock = {
  calls: string[];
};

type Saved = { savedAt: number; data: unknown };
type Source = Saved | "missing" | "fail";

type MockOptions = {
  contributions?: object[] | null;
  events?: object[];
  repos?: object[];
  savedAgoMs?: number;
  // The copy the scheduled job publishes, and the backup deployed with the site.
  published?: Source;
  deployed?: Source;
};

// The saved copy the scheduled job would publish for the mock data.
export function makeSnapshot(options: MockOptions = {}): Saved {
  const contributions = options.contributions === undefined ? makeContributions() : options.contributions;
  const data = summarize({ user: makeUser(), repos: options.repos ?? makeRepos(), events: options.events ?? [], contributions });
  return { savedAt: Date.now() - (options.savedAgoMs ?? 20 * 60000), data };
}

async function serve(route: Route, source: Source) {
  if (source === "fail") return route.abort("internetdisconnected");
  if (source === "missing") return route.fulfill({ status: 404, contentType: "text/plain", body: "404: Not Found" });
  return route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(source) });
}

// Serve fixed saved copies so tests never depend on the network. Any call to the GitHub API
// itself is recorded and refused: the page must never make one.
export async function mockGitHub(page: Page, options: MockOptions = {}): Promise<GitHubMock> {
  const mock: GitHubMock = { calls: [] };
  const published = options.published ?? makeSnapshot(options);
  const deployed = options.deployed ?? "missing";
  await page.route("https://raw.githubusercontent.com/**", (route) => {
    mock.calls.push("published");
    return serve(route, published);
  });
  // Only the site's own copy: the published URL also ends in /data/github.json (the branch is "data").
  await page.route((url) => url.hostname !== "raw.githubusercontent.com" && url.pathname === "/data/github.json", (route) => {
    mock.calls.push("deployed");
    return serve(route, deployed);
  });
  await page.route(/api\.github\.com|github-contributions-api/, (route) => {
    mock.calls.push(`api ${route.request().url()}`);
    return route.abort("blockedbyclient");
  });
  return mock;
}

// Every test runs offline: GitHub data is mocked, fonts and the avatar image are blocked.
export const test = base.extend<{ github: GitHubMock }>({
  github: async ({ page }, use) => {
    await page.route(/fontshare\.com/, (route) => route.abort());
    await page.route(/avatars\.githubusercontent\.com/, (route) => route.abort());
    await use(await mockGitHub(page));
  },
});

export { expect };
