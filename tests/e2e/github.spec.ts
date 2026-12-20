import { test as plain, type Page } from "@playwright/test";
import { test, expect, mockGitHub, makeEvents, makeContributions } from "./fixtures";

const panel = (page: Page) => page.locator("#github");
const blockAssets = (page: Page) => page.route(/fontshare\.com|avatars\./, (r) => r.abort());

// What the stats tile should show for the mocked data: repos, stars, contributions, longest streak.
function expectedStats() {
  const days = makeContributions();
  let streak = 0, run = 0;
  for (const d of days) { run = d.count ? run + 1 : 0; streak = Math.max(streak, run); }
  const total = days.reduce((s, d) => s + d.count, 0);
  return ["12", "61", total.toLocaleString("en"), `${streak}days`];
}

// Numbers count up once they scroll into view, as a visitor would see them.
async function statValues(page: Page) {
  const stats = panel(page).locator(".stat dd");
  await stats.first().scrollIntoViewIfNeeded();
  return stats;
}

test.describe("GitHub panel", () => {
  test("shows repos, stars, contributions and streak, ignoring forks", async ({ page, github }) => {
    await page.goto("/");
    await expect(await statValues(page)).toHaveText(expectedStats());
    await expect(panel(page).locator(".lang-legend")).toContainText("TypeScript");
    await expect(panel(page).locator(".lang-legend")).not.toContainText("Go");
    await expect(panel(page)).toHaveAttribute("aria-busy", "false");
  });

  test("hides languages that make up under a tenth of repos", async ({ page }) => {
    await blockAssets(page);
    const repo = (name: string, language: string) => ({ name, language, fork: false, stargazers_count: 0, pushed_at: new Date().toISOString(), html_url: `https://github.com/abhinav077/${name}` });
    await mockGitHub(page, {
      repos: [...Array.from({ length: 10 }, (_, i) => repo(`ts${i}`, "TypeScript")), repo("page", "HTML"), repo("app", "Kotlin")],
    });
    await page.goto("/");
    await expect(panel(page).locator(".lang-name")).toHaveText(["TypeScript"]);
  });

  test("lists frameworks in the stack strip for screen readers once", async ({ page, github }) => {
    await page.goto("/");
    const strip = page.getByRole("list", { name: "Frameworks and tools I ship with" });
    await expect(strip.getByRole("listitem")).toHaveCount(13);
    await expect(strip).toContainText("Next.js");
  });

  test("languages show their share as a percentage", async ({ page, github }) => {
    await page.goto("/");
    // 2 TypeScript, 1 Shell, 1 C++ among the original repos.
    await expect(panel(page).locator(".lang-list li").first()).toContainText("TypeScript");
    await expect(panel(page).locator(".lang-list li").first()).toContainText("50%");
  });

  test("lists the four most recently updated original repos", async ({ page, github }) => {
    await page.goto("/");
    await expect(panel(page).locator(".repo-name")).toHaveText(["pairrun", "sentra", "dotfiles", "algos"]);
    await expect(panel(page).locator(".repo a").first()).toHaveAttribute("href", "https://github.com/abhinav077/pairrun");
  });

  test("renders repo descriptions as text, never as HTML", async ({ page, github }) => {
    let alerted = false;
    page.on("dialog", (d) => {
      alerted = true;
      d.dismiss();
    });
    await page.goto("/");
    await expect(panel(page).getByText("<img src=x onerror=alert(1)>")).toBeAttached();
    await expect(panel(page).locator(".repo img")).toHaveCount(0);
    expect(alerted).toBe(false);
  });

  test("draws a year of contributions as a heatmap", async ({ page, github }) => {
    await page.goto("/");
    const days = makeContributions();
    const total = days.reduce((s, d) => s + d.count, 0);
    await expect(panel(page).locator(".hm-cell[data-date]")).toHaveCount(365);
    await expect(panel(page).locator(".tile-heatmap .tile-title")).toHaveText(`${total.toLocaleString("en")} contributions in the last year`);
    await expect(panel(page).locator(".hm-grid")).toHaveAttribute("aria-label", new RegExp(`^${total.toLocaleString("en")} contributions in the last year\\. Busiest day: .*, with 20\\.$`));
    // The first cell sits on the right weekday row: empty spacer cells fill the start of the first week.
    const offset = new Date(days[0].date + "T00:00").getDay();
    await expect(panel(page).locator(".hm-cell[data-empty]")).toHaveCount(offset);
  });

  test("shows a tooltip for a day on hover", async ({ page, github, isMobile }) => {
    test.skip(isMobile, "hover only");
    await page.goto("/");
    const cell = panel(page).locator(".hm-cell[data-date]").last();
    await cell.scrollIntoViewIfNeeded();
    await cell.hover();
    const tip = page.locator(".hm-tip");
    await expect(tip).toHaveText(/^20 contributions on /);
    // The newest day is at the far right edge; its tooltip must stay whole and on screen.
    const box = (await tip.boundingBox())!;
    const width = page.viewportSize()!.width;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    expect(box.y).toBeGreaterThanOrEqual(0);
  });

  test("falls back to public events when the contribution calendar is unavailable", async ({ page }) => {
    await blockAssets(page);
    await mockGitHub(page, { contributions: "fail" });
    await page.goto("/");
    await expect(panel(page).locator(".tile-heatmap .tile-title")).toHaveText("12 public events in the last 90 days");
    await expect(panel(page).locator(".hm-cell[data-date]")).toHaveCount(91);
  });

  test("fallback fetches more event pages when the first page doesn't cover the window", async ({ page }) => {
    await blockAssets(page);
    const at = (i: number) => new Date(Date.now() - i * 1800000).toISOString();
    const mock = await mockGitHub(page, {
      contributions: "fail",
      // 100 events per page, 30 minutes apart: page 1 covers about 2 days, so the app must keep going.
      events: (n) =>
        n <= 2
          ? makeEvents(100).map((e, i) => ({ ...e, created_at: at((n - 1) * 100 + i) }))
          : makeEvents(10).map((e, i) => ({ ...e, created_at: at(200 + i) })),
    });
    await page.goto("/");
    await expect(panel(page).locator(".tile-heatmap .tile-title")).toHaveText("210 public events in the last 90 days");
    expect(mock.calls.filter((c) => c.includes("/events/public"))).toHaveLength(3);
  });

  test("does not call the events API when the calendar loads", async ({ page, github }) => {
    await page.goto("/");
    await expect(panel(page).locator(".hm-cell[data-date]").first()).toBeAttached();
    expect(github.calls.filter((c) => c.includes("/events/public"))).toHaveLength(0);
  });

  test("shows when code was last pushed on the card", async ({ page, github }) => {
    await page.goto("/");
    await expect(page.locator("#lastActive")).toBeVisible();
    await expect(page.locator("#lastActiveText")).toHaveText("Pushed 2 hours ago");
  });

  test("uses the cache on reload instead of calling GitHub again", async ({ page, github }) => {
    await page.goto("/");
    await expect(await statValues(page)).toHaveText(expectedStats());
    const before = github.calls.length;
    await page.reload();
    await expect(await statValues(page)).toHaveText(expectedStats());
    expect(github.calls.length).toBe(before);
    await expect(page.locator("#ghUpdated")).toHaveText(/Updated/);
  });

  test("Refresh fetches fresh data", async ({ page, github }) => {
    await page.goto("/");
    await expect(panel(page).locator(".hm-cell[data-date]").first()).toBeAttached();
    const before = github.calls.length;
    await page.getByRole("button", { name: "Refresh" }).click();
    await expect.poll(() => github.calls.length).toBeGreaterThan(before);
    await expect(page.getByRole("button", { name: "Refresh" })).toBeEnabled();
  });
});

plain.describe("GitHub panel failures", () => {
  plain.beforeEach(async ({ page }) => {
    await blockAssets(page);
  });

  plain("explains a rate limit and when it resets", async ({ page }) => {
    await mockGitHub(page, { fail: "rate-limit" });
    await page.goto("/");
    const alert = page.getByRole("alert");
    await expect(alert).toContainText("GitHub activity didn't load");
    await expect(alert).toContainText("hourly limit");
    await expect(alert).toContainText("It resets at");
    await expect(page.locator("#github")).toHaveAttribute("aria-busy", "false");
  });

  plain("offline: shows an error, and Try again recovers", async ({ page }) => {
    await mockGitHub(page, { fail: "network" });
    await page.goto("/");
    await expect(page.getByRole("alert")).toContainText("Check your connection");

    await page.unrouteAll({ behavior: "ignoreErrors" });
    await blockAssets(page);
    await mockGitHub(page);
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(page.locator("#github .hm-cell[data-date]")).toHaveCount(365);
    await expect(page.getByRole("alert")).toHaveCount(0);
  });

  plain("keeps saved data on screen when a refresh fails", async ({ page }) => {
    // Seed a cache entry that is an hour old, so the app tries to refresh it.
    await page.addInitScript(() => {
      const data = {
        login: "abhinav077", url: "https://github.com/abhinav077", publicRepos: 9, followers: 3, stars: 5, memberSince: 2022,
        lastPushAt: null, languages: [{ name: "TypeScript", count: 4 }], recent: [],
        calendar: { source: "contributions", days: [{ date: "2026-01-01", count: 2, level: 2 }], total: 2, capped: false },
      };
      if (!sessionStorage.getItem("seeded")) {
        localStorage.setItem("gh-summary:abhinav077:v2", JSON.stringify({ savedAt: Date.now() - 3600000, data }));
        sessionStorage.setItem("seeded", "1");
      }
    });
    await mockGitHub(page, { fail: "server" });
    await page.goto("/");
    await expect(page.locator("#github .tile-heatmap .tile-title")).toHaveText("2 contributions in the last year");
    await expect(page.locator("#ghNotice")).toBeVisible();
    await expect(page.locator("#ghNotice")).toContainText("Showing data saved 1 hour ago");
    await expect(page.getByRole("alert")).toHaveCount(0);
  });
});
