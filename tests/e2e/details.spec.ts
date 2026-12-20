import { test, expect } from "./fixtures";

test.describe("card details", () => {
  test("header clock shows the time in India", async ({ page, github, isMobile }) => {
    test.skip(isMobile, "the clock is hidden on small screens");
    await page.goto("/");
    await expect(page.locator("#clock")).toHaveText(/^\d{1,2}:\d{2} (AM|PM) IST$/);
    await expect(page.locator("#clock")).toHaveAttribute("datetime", /\+05:30$/);
  });

  test("the card tilts toward the mouse and settles when it leaves", async ({ page, github, isMobile }) => {
    test.skip(isMobile, "tilt only runs with a mouse");
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.goto("/");
    const tilt = page.locator(".card-tilt");
    const box = (await tilt.boundingBox())!;
    await page.mouse.move(box.x + box.width * 0.9, box.y + box.height * 0.2);
    await expect.poll(() => tilt.evaluate((el) => el.style.getPropertyValue("--ry"))).not.toBe("");
    const ry = parseFloat(await tilt.evaluate((el) => el.style.getPropertyValue("--ry")));
    expect(ry).toBeGreaterThan(0);
    expect(Math.abs(ry)).toBeLessThanOrEqual(3);
    await page.mouse.move(5, 5);
    await expect.poll(() => tilt.evaluate((el) => el.style.getPropertyValue("--ry"))).toBe("0deg");
  });

  test("the card stays still when reduced motion is requested", async ({ page, github, isMobile }) => {
    test.skip(isMobile, "tilt only runs with a mouse");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    const tilt = page.locator(".card-tilt");
    const box = (await tilt.boundingBox())!;
    await page.mouse.move(box.x + box.width * 0.9, box.y + box.height * 0.2);
    await page.waitForTimeout(200);
    expect(await tilt.evaluate((el) => el.style.getPropertyValue("--ry"))).toBe("");
  });

  test("scratching the card reveals the email", async ({ page, github, isMobile }) => {
    test.skip(isMobile, "drawn with a mouse here; touch uses the same pointer events");
    await page.goto("/");
    const scratch = page.locator("#scratch");
    await scratch.scrollIntoViewIfNeeded();
    const box = (await page.locator(".scratch-canvas").boundingBox())!;
    for (let row = 0; row < 4; row++) {
      const y = box.y + 20 + row * 42;
      await page.mouse.move(box.x + 8, y);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width - 8, y, { steps: 16 });
      await page.mouse.up();
    }
    await expect(scratch).toHaveClass(/is-revealed/);
  });

  test("keyboard users can reveal the email with the Reveal button", async ({ page, github }) => {
    await page.goto("/");
    await page.locator(".scratch-reveal").focus();
    await page.keyboard.press("Enter");
    await expect(page.locator("#scratch")).toHaveClass(/is-revealed/);
    await expect(page.locator(".scratch-email")).toHaveAttribute("href", "mailto:abhinavsirohi077@gmail.com");
  });

  test("Copy email in the contact tile copies the address", async ({ page, github, context, browserName }) => {
    if (browserName === "chromium") await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto("/");
    await page.locator(".scratch-reveal").click();
    await page.locator("[data-copy-email]").click();
    await expect(page.locator("#toastText")).toHaveText("Email copied");
  });

  test("stat numbers roll like an odometer but read as plain numbers", async ({ page, github }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.goto("/");
    const first = page.locator(".stat dd").first();
    await first.scrollIntoViewIfNeeded();
    await expect(first).toHaveText("12");
    await expect(first.locator(".odo")).toHaveAttribute("aria-hidden", "true");
    // Every digit column settles on its value: a full turn of ten plus the digit.
    await expect.poll(() => first.locator(".odo-col").evaluateAll((cols) => cols.map((c) => c.style.getPropertyValue("--n")))).toEqual(["11", "12"]);
  });

  test("the bio comes into focus and keeps its text and highlights", async ({ page, github }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.goto("/");
    const bio = page.locator(".bio");
    await expect(bio).toHaveClass(/is-in/);
    await expect(bio).toHaveText("I build scalable web applications and fast, efficient software, from Postgres schemas to the pixels on screen.");
    await expect(bio.locator("mark")).toHaveText(["scalable web applications", "Postgres schemas"]);
  });

  test("with reduced motion the bio is left as plain text", async ({ page, github }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    await expect(page.locator(".bio .w")).toHaveCount(0);
  });

  test("card buttons keep their names after the letters are split for the flip", async ({ page, github }) => {
    await page.goto("/");
    await expect(page.getByRole("button", { name: "Share card", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "See projects", exact: true })).toBeVisible();
    await expect(page.locator(".face-front .swap").first()).toHaveAttribute("aria-hidden", "true");
  });

  test("social icons grow like a dock under the cursor", async ({ page, github, isMobile }) => {
    test.skip(isMobile, "hover only");
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.goto("/");
    const links = page.locator(".link");
    await links.nth(1).scrollIntoViewIfNeeded();
    const box = (await links.nth(1).boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 3 });
    const sizes = async () => links.evaluateAll((els) => els.map((e) => parseFloat(e.style.getPropertyValue("--s") || "1")));
    await expect.poll(async () => (await sizes())[1]).toBeGreaterThan(1.3);
    const [first, hovered, , last] = await sizes();
    expect(hovered).toBeGreaterThan(first);
    expect(first).toBeGreaterThan(last);
    await page.mouse.move(5, 5);
    await expect.poll(async () => (await sizes())[1]).toBe(1);
  });

  test("moving over the photo paints an ink blot that inverts it", async ({ page, github, isMobile }) => {
    test.skip(isMobile, "hover only");
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.goto("/");
    const photo = page.locator(".photo");
    const box = (await photo.boundingBox())!;
    await page.mouse.move(box.x + 60, box.y + 60);
    await page.mouse.move(box.x + 200, box.y + 140, { steps: 8 });
    const painted = () =>
      page.locator(".photo-ink").evaluate((c: HTMLCanvasElement) => {
        const d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
        for (let i = 3; i < d.length; i += 4) if (d[i]) return true;
        return false;
      });
    await expect.poll(painted).toBe(true);
    await expect(page.locator(".photo-ink")).toHaveCSS("mix-blend-mode", "difference");
    // Once the cursor leaves, the blot dries up completely.
    await page.mouse.move(5, 5);
    await expect.poll(painted, { timeout: 3000 }).toBe(false);
  });

  test("social links have accessible names and open the right profiles", async ({ page, github }) => {
    await page.goto("/");
    await expect(page.getByRole("link", { name: "GitHub", exact: true })).toHaveAttribute("href", "https://github.com/abhinav077");
    await expect(page.getByRole("link", { name: "LinkedIn", exact: true })).toHaveAttribute("href", /linkedin\.com\/in\/abhinav-sirohi/);
    await expect(page.getByRole("link", { name: "LeetCode", exact: true })).toHaveAttribute("href", /leetcode\.com/);
    await expect(page.getByRole("link", { name: "Email", exact: true })).toHaveAttribute("href", "mailto:abhinavsirohi077@gmail.com");
  });
});
