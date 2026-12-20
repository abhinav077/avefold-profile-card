# Testing log

What I tested at each stage, what broke, and how it was fixed.

## Round 1: baseline card

Tested in Chromium at 1024×768, 375×812 and 320×568, in light and dark themes, with the OS set to dark mode.

| # | Problem found | Fix |
|---|---------------|-----|
| 1 | At 320px the fixed theme button sat on top of the card's corner. | Moved the button into a header bar in the normal page flow. |
| 2 | With the OS in dark mode the page still opened in light mode. | Read `prefers-color-scheme` on first visit. |
| 3 | The chosen theme was lost on reload. | Save the choice in `localStorage` and apply it in a small inline script in `<head>`, before first paint, so there is no flash of the wrong theme. |
| 4 | Screen readers could not tell whether dark mode was on. | The button keeps one label ("Dark mode") and exposes its state with `aria-pressed`. |
| 5 | The avatar had no size, so the text jumped down when the image loaded. | Added `width`/`height` attributes and a placeholder background. |
| 6 | No visible keyboard focus beyond the browser default; motion ignored the OS setting. | Added a `:focus-visible` outline and a `prefers-reduced-motion` rule. |

Contrast checked against WCAG AA (4.5:1 for body text): every text/background pair is 6.2:1 or higher in both themes.

## Round 2: features (GitHub panel, share kit, projects side)

Tested by hand in Chromium at 1280×900 and 375×812, light and dark, with live GitHub data.

| # | Problem found | Fix |
|---|---------------|-----|
| 1 | The activity strip said "100 public events", but the real number was 265. GitHub returns events 100 per page, so older days in the 30-day window were missing. | Keep fetching pages (up to GitHub's limit of 3) while the oldest event is still inside the window. If all 300 events fall inside it, the total shows as "300+". |
| 2 | The share dialog opened with focus on the close button, so pressing Enter closed it straight away. | Focus "Copy link", the main action, when the dialog opens. |
| 3 | On phones the "See projects" button is below the fold. After flipping, the projects heading was off screen. | Scroll the card into view after flipping (instantly when reduced motion is on). |
| 4 | Checked: a repo description containing HTML could run script if inserted as HTML. | All API data is written with `textContent`, never `innerHTML`. A test covers this. |

## Round 3: automated tests

`npm run test:unit` covers the data logic (12 tests). `npm test` runs 39 Playwright tests on a desktop and a Pixel 7 viewport (78 runs in total). GitHub is mocked, so the error states can be forced on purpose:

- Theme: system default, saved choice, reload, no flash before scripts run, keyboard, a corrupted saved value
- Layout: no horizontal scroll from 320px to 1440px, one column on phones and two on desktop, 44px touch targets
- Accessibility: axe WCAG 2.1 AA scan in both themes, skip link, focus handling in the dialog and on the card
- GitHub panel: rate limit with reset time, offline then retry, failed refresh keeps the saved data, cache reuse, paging
- Share kit: clipboard contents, vCard file format, Escape and backdrop close

Problems found while writing the tests:

| # | Problem found | Fix |
|---|---------------|-----|
| 1 | The first version of the "hidden side can't be reached" test failed even though the side was hidden correctly: Playwright's role queries still find links inside `inert` elements. | The test now tabs through the card and checks that focus never lands on the hidden side. |
| 2 | One theme test failed once on a cold start. | Ran the whole suite 3 times (234 runs): all passed. CI retries once to absorb cold starts. |
