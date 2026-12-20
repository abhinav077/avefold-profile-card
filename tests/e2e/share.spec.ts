import { readFile } from "node:fs/promises";
import { test, expect } from "./fixtures";

test.describe("share kit", () => {
  test("opens with a QR code and the page link, focus on Copy link", async ({ page, github }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Share card" }).click();
    const dialog = page.getByRole("dialog", { name: "Share this card" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("img", { name: /QR code linking to/ })).toBeVisible();
    await expect(dialog.getByLabel("Page link")).toHaveValue(new URL("/", page.url()).href);
    await expect(dialog.getByRole("button", { name: "Copy link" })).toBeFocused();
  });

  test("the header Share button opens the same dialog", async ({ page, github }) => {
    await page.goto("/");
    await page.locator(".topbar").getByRole("button", { name: "Share" }).click();
    await expect(page.getByRole("dialog", { name: "Share this card" })).toBeVisible();
  });

  test("Copy link puts the URL on the clipboard and confirms", async ({ page, context, github, browserName }) => {
    // Only Chromium lets a test grant clipboard access; elsewhere the confirmation is checked.
    if (browserName === "chromium") await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto("/");
    await page.getByRole("button", { name: "Share card" }).click();
    await page.getByRole("button", { name: "Copy link" }).click();
    await expect(page.locator("#toast")).toHaveText("Link copied");
    if (browserName === "chromium") expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(new URL("/", page.url()).href);
  });

  test("Copy email puts the email on the clipboard", async ({ page, context, github, browserName }) => {
    if (browserName === "chromium") await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto("/");
    await page.getByRole("button", { name: "Share card" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Copy email" }).click();
    await expect(page.locator("#toast")).toHaveText("Email copied");
    if (browserName === "chromium") expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("abhinavsirohi077@gmail.com");
  });

  test("Save contact downloads a valid vCard", async ({ page, github }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Share card" }).click();
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Save contact" }).click()]);
    expect(download.suggestedFilename()).toBe("Abhinav-Sirohi.vcf");
    const text = await readFile((await download.path())!, "utf8");
    expect(text.startsWith("BEGIN:VCARD\r\nVERSION:3.0\r\n")).toBe(true);
    expect(text).toContain("FN:Abhinav Sirohi");
    expect(text).toContain("EMAIL;TYPE=INTERNET:abhinavsirohi077@gmail.com");
    expect(text).toContain("item1.URL:https://github.com/abhinav077");
    expect(text.trimEnd().endsWith("END:VCARD")).toBe(true);
    await expect(page.locator("#toast")).toHaveText("Contact downloaded");
  });

  test("Escape closes the dialog and returns focus to the button that opened it", async ({ page, github }) => {
    await page.goto("/");
    const opener = page.getByRole("button", { name: "Share card" });
    await opener.click();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toBeHidden();
    await expect(opener).toBeFocused();
  });

  test("Close button and backdrop click both close the dialog", async ({ page, github }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Share card" }).click();
    await page.getByRole("button", { name: "Close" }).click();
    await expect(page.getByRole("dialog")).toBeHidden();

    await page.getByRole("button", { name: "Share card" }).click();
    await page.mouse.click(5, 5);
    await expect(page.getByRole("dialog")).toBeHidden();
  });

  test("the dialog keeps focus inside while open", async ({ page, github }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Share card" }).click();
    for (let i = 0; i < 8; i++) {
      await page.keyboard.press("Tab");
      const inside = await page.evaluate(() => !!document.activeElement?.closest("dialog") || document.activeElement === document.body);
      expect(inside).toBe(true);
    }
  });
});
