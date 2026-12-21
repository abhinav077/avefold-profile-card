import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { fetchSummary, GitHubError } from "../../scripts/github-api.js";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers });
const user = { login: "me", html_url: "https://github.com/me", public_repos: 1, followers: 0, created_at: "2022-01-01T00:00:00Z" };
const repos = [{ name: "a", html_url: "u", language: "TypeScript", fork: false, stargazers_count: 2, pushed_at: "2026-12-01T00:00:00Z" }];

// A fake network: records each request and answers it with `answer(url)`.
function stubFetch(answer) {
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url: String(url), auth: init.headers?.Authorization });
    return answer(new URL(url));
  };
  return calls;
}

test("makes two GitHub API calls plus the calendar, with the token when given", async () => {
  const calls = stubFetch((url) => {
    if (url.host.startsWith("github-contributions")) return json({ contributions: [{ date: "2026-12-01", count: 3, level: 2 }] });
    return json(url.pathname.endsWith("/repos") ? repos : user);
  });
  const data = await fetchSummary("me", { token: "t0k" });
  const api = calls.filter((c) => c.url.startsWith("https://api.github.com"));
  assert.equal(api.length, 2);
  assert.ok(api.every((c) => c.auth === "Bearer t0k"));
  assert.equal(data.calendar.source, "contributions");
  assert.equal(data.calendar.total, 3);
});

test("pages through public events only when the calendar is unavailable", async () => {
  const at = (i) => new Date(Date.now() - i * 1800000).toISOString();
  const calls = stubFetch((url) => {
    if (url.host.startsWith("github-contributions")) return json({}, 500);
    if (url.pathname.endsWith("/events/public")) {
      const page = Number(url.searchParams.get("page"));
      // 100 events per page, 30 minutes apart: two full pages don't cover 90 days, the third is short.
      const n = page <= 2 ? 100 : 10;
      return json(Array.from({ length: n }, (_, i) => ({ created_at: at((page - 1) * 100 + i) })));
    }
    return json(url.pathname.endsWith("/repos") ? repos : user);
  });
  const data = await fetchSummary("me");
  assert.equal(calls.filter((c) => c.url.includes("/events/public")).length, 3);
  assert.equal(data.calendar.source, "events");
  assert.equal(data.calendar.total, 210);
});

test("reports a rate limit with its reset time", async () => {
  stubFetch(() => json({ message: "API rate limit exceeded" }, 403, { "x-ratelimit-remaining": "0", "x-ratelimit-reset": "1800000000" }));
  await assert.rejects(fetchSummary("me"), (error) => {
    assert.ok(error instanceof GitHubError);
    assert.equal(error.kind, "rate-limit");
    assert.equal(error.resetAt, 1800000000 * 1000);
    return true;
  });
});
