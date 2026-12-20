import { test as base, expect, type Page, type Route } from "@playwright/test";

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

type MockOptions = {
  fail?: "rate-limit" | "network" | "server";
  contributions?: object[] | "fail";
  events?: object[] | ((page: number) => object[]);
  repos?: object[];
};

// Replace the GitHub API with fixed data so tests never depend on the network or rate limits.
export async function mockGitHub(page: Page, options: MockOptions = {}): Promise<GitHubMock> {
  const mock: GitHubMock = { calls: [] };
  await page.route("https://github-contributions-api.jogruber.de/**", async (route: Route) => {
    mock.calls.push("contributions");
    if (options.fail === "network" || options.contributions === "fail") return route.abort("internetdisconnected");
    const contributions = options.contributions ?? makeContributions();
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      headers: { "access-control-allow-origin": "*" },
      body: JSON.stringify({ total: {}, contributions }),
    });
  });
  await page.route("https://api.github.com/**", async (route: Route) => {
    const url = new URL(route.request().url());
    mock.calls.push(url.pathname + url.search);

    if (options.fail === "network") return route.abort("internetdisconnected");
    if (options.fail === "rate-limit") {
      return route.fulfill({
        status: 403,
        headers: {
          "content-type": "application/json",
          "x-ratelimit-remaining": "0",
          "x-ratelimit-reset": String(Math.floor(Date.now() / 1000) + 1800),
          "access-control-allow-origin": "*",
          "access-control-expose-headers": "x-ratelimit-remaining, x-ratelimit-reset",
        },
        body: JSON.stringify({ message: "API rate limit exceeded" }),
      });
    }
    if (options.fail === "server") return route.fulfill({ status: 500, body: "{}" });

    let body: unknown;
    if (url.pathname.endsWith("/events/public")) {
      const pageNo = Number(url.searchParams.get("page") || 1);
      const events = options.events ?? makeEvents(12, 6 * 3600000);
      body = typeof events === "function" ? events(pageNo) : pageNo === 1 ? events : [];
    } else if (url.pathname.endsWith("/repos")) {
      body = options.repos ?? makeRepos();
    } else {
      body = makeUser();
    }
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
  });
  return mock;
}

// Every test runs offline: GitHub is mocked, fonts and the avatar image are blocked.
export const test = base.extend<{ github: GitHubMock }>({
  github: async ({ page }, use) => {
    await page.route(/fontshare\.com/, (route) => route.abort());
    await page.route(/avatars\.githubusercontent\.com/, (route) => route.abort());
    await use(await mockGitHub(page));
  },
});

export { expect };
