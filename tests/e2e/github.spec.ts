import { test as plain } from "@playwright/test";
import { test, expect, mockGitHub, makeEvents } from "./fixtures";

const panel = (page) => page.locator("#github");

test.describe("GitHub panel", () => {
  test("shows stats from the API, ignoring forks for stars and languages", async ({ page, github }) => {
    await page.goto("/");
    const stats = panel(page).locator(".stat dd");
    await expect(stats).toHaveText(["12", "7", "61", "2022"]);
    await expect(panel(page).locator(".lang-legend")).toContainText("TypeScript");
    await expect(panel(page).locator(".lang-legend")).not.toContainText("Go");
    await expect(panel(page)).toHaveAttribute("aria-busy", "false");
  });

  test("lists the four most recently updated original repos", async ({ page, github }) => {
    await page.goto("/");
    await expect(panel(page).locator(".repo-name")).toHaveText(["pairrun", "sentra", "dotfiles", "algos"]);
    await expect(panel(page).locator(".repo-name").first()).toHaveAttribute("href", "https://github.com/abhinav077/pairrun");
  });

  test("renders repo descriptions as text, never as HTML", async ({ page, github }) => {
    let alerted = false;
    page.on("dialog", (d) => {
      alerted = true;
      d.dismiss();
    });
    await page.goto("/");
    await expect(panel(page).getByText("<img src=x onerror=alert(1)>")).toBeVisible();
    await expect(panel(page).locator(".repo img")).toHaveCount(0);
    expect(alerted).toBe(false);
  });

  test("counts activity for the last 30 days", async ({ page, github }) => {
    await page.goto("/");
    await expect(panel(page).locator(".activity-day")).toHaveCount(30);
    await expect(panel(page).getByText("12 public events", { exact: true })).toBeVisible();
    await expect(panel(page).locator(".activity")).toHaveAttribute("aria-label", /12 public events on \d+ of the last 30 days/);
  });

  test("fetches more pages of events when the first page doesn't cover 30 days", async ({ page }) => {
    await page.route(/fonts\.|avatars\./, (r) => r.abort());
    // 100 events per page, 30 minutes apart: page 1 covers ~2 days, so the app must keep going.
    const mock = await mockGitHub(page, {
      events: (n) => (n <= 2 ? makeEvents(100, 1800000).map((e, i) => ({ ...e, created_at: new Date(Date.now() - ((n - 1) * 100 + i) * 1800000).toISOString() })) : makeEvents(10, 1800000).map((e, i) => ({ ...e, created_at: new Date(Date.now() - (200 + i) * 1800000).toISOString() }))),
    });
    await page.goto("/");
    await expect(panel(page).getByText("210 public events", { exact: true })).toBeVisible();
    expect(mock.calls.filter((c) => c.includes("/events/public"))).toHaveLength(3);
  });

  test("uses the cache on reload instead of calling GitHub again", async ({ page, github }) => {
    await page.goto("/");
    await expect(panel(page).locator(".stat dd").first()).toHaveText("12");
    const before = github.calls.length;
    await page.reload();
    await expect(panel(page).locator(".stat dd").first()).toHaveText("12");
    expect(github.calls.length).toBe(before);
    await expect(page.locator("#ghUpdated")).toHaveText(/Updated/);
  });

  test("Refresh fetches fresh data", async ({ page, github }) => {
    await page.goto("/");
    await expect(panel(page).locator(".stat dd").first()).toHaveText("12");
    const before = github.calls.length;
    await page.getByRole("button", { name: "Refresh" }).click();
    await expect.poll(() => github.calls.length).toBeGreaterThan(before);
    await expect(page.getByRole("button", { name: "Refresh" })).toBeEnabled();
  });
});

plain.describe("GitHub panel failures", () => {
  plain.beforeEach(async ({ page }) => {
    await page.route(/fonts\.|avatars\./, (r) => r.abort());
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
    await page.route(/fonts\.|avatars\./, (r) => r.abort());
    await mockGitHub(page);
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(page.locator("#github .stat dd").first()).toHaveText("12");
    await expect(page.getByRole("alert")).toHaveCount(0);
  });

  plain("keeps saved data on screen when a refresh fails", async ({ page }) => {
    // Seed a cache entry that is an hour old, so the app tries to refresh it.
    await page.addInitScript(() => {
      const data = {
        login: "abhinav077", url: "https://github.com/abhinav077", publicRepos: 9, followers: 3, stars: 5, memberSince: 2022,
        languages: [{ name: "TypeScript", count: 4 }], recent: [], activity: [], activityTotal: 0, activityCapped: false,
      };
      if (!sessionStorage.getItem("seeded")) {
        localStorage.setItem("gh-summary:abhinav077:v1", JSON.stringify({ savedAt: Date.now() - 3600000, data }));
        sessionStorage.setItem("seeded", "1");
      }
    });
    await mockGitHub(page, { fail: "server" });
    await page.goto("/");
    await expect(page.locator("#github .stat dd").first()).toHaveText("9");
    await expect(page.locator("#ghNotice")).toBeVisible();
    await expect(page.locator("#ghNotice")).toContainText("Showing data saved 1 hour ago");
    await expect(page.getByRole("alert")).toHaveCount(0);
  });
});
