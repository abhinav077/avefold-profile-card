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

## Round 4: redesign

The page was redesigned: a black dark theme, new type, a contribution heatmap, a Stack strip and a scratch-to-reveal contact card. Checked with headless Chromium screenshots at 1280×860 (light and dark) and on an iPhone 13 viewport, then with the full suite: 17 unit tests and 53 Playwright tests on two viewports (106 runs, 5 skipped because they need a mouse or the desktop-only clock).

| # | Problem found | Fix |
|---|---------------|-----|
| 1 | Body text rendered in the wrong typeface. Asking Fontshare for two families in one request returned a different font. | Request each family with its own stylesheet link. Checked in the browser that every weight loads. |
| 2 | The heatmap collapsed to nothing. The render helper set styles with `Object.assign`, which ignores CSS custom properties such as `--weeks`. | Set any style starting with `--` through `setProperty`. |
| 3 | The heatmap overflowed its tile and the first month label was cut off. | Size cells from the tile width with container query units, and only label a month when it has three weeks of room. |
| 4 | The sticky card hid its own buttons on shorter screens. | The card scrolls with the page. |
| 5 | The right column split into six narrow columns, because tiles kept their `span 6` inside a plain grid. | Gave that grid one explicit column. |
| 6 | Scratching the contact card barely cleared it. The eraser reused the hatch colour, which is 16% opaque, and erasing only removes as much as the brush's opacity. | Erase with an opaque brush. |
| 7 | axe flagged the avatar link in the header (no text) and the heatmap, which scrolls on phones but couldn't be reached by keyboard. | Gave the link a name, and made the heatmap a focusable, labelled region. |
| 8 | One-off languages (a single HTML or Kotlin repo) showed up like main skills. | Only languages in at least a tenth of repos are shown; frameworks GitHub can't detect are listed in the Stack strip. |
| 9 | "Followers" and "On GitHub since" were weak numbers, and the year was wider than the others, so the row looked uneven. | Replaced them with contributions in the last year and longest streak, with labels kept to one line. |

## Round 5: interaction details

Each effect was checked in headless Chromium, captured mid-animation and while hovering, in both themes and on an iPhone 13 viewport, then covered by tests (59 Playwright tests on two viewports, 17 unit tests).

| # | Problem found | Fix |
|---|---------------|-----|
| 1 | The odometer's comma was real text, so the number read as "1,063," to tests and screen readers. | The comma is drawn by CSS; the real number sits in a visually hidden span and the rolling digits are hidden from assistive tech. |
| 2 | The heatmap tooltip was cut off by the tile's edge on the newest days. | The tooltip sits on the page itself, kept inside the window, and flips below the cell near the top. |
| 3 | The card tilted too far (7°) and felt loose. | Limited it to 3°. |
| 4 | Splitting button labels into letters for the flip could have changed what screen readers announce. | The letters are `aria-hidden`; a hidden copy of the label keeps the button names "Share card" and "See projects". A test checks this. |
| 5 | The tool strip stopped when hovered. | It keeps moving; the item under the cursor turns to ink instead. |

## Round 6: phones, Safari and the live site

After deploying, switching theme on a phone briefly showed a mirrored copy of the page before the new theme snapped in. The suite now also runs on iPhone 13 (WebKit, which every iOS browser uses), iPad and desktop Firefox: 63 tests on 5 setups (315 runs, 27 skipped because they need a mouse or only apply to one engine). Each screen size from 320px to 1920px, plus a phone on its side, was also checked by screenshot and for anything overflowing or cut off.

| # | Problem found | Fix |
|---|---------------|-----|
| 1 | Switching theme on an iPhone showed the Projects side of the card mirrored over the page. The circle reveal uses a View Transition, which snapshots the page as a flat image; flattening ignores `backface-visibility`, so the turned-away face showed through. | The face that is turned away is also `visibility: hidden` once the flip finishes. |
| 2 | In Safari, with the page scrolled, parts of that snapshot were drawn in the wrong place (stat numbers at the top of the screen). This is a WebKit bug that CSS can't work around. | Phones and Safari get a 0.4 s colour fade instead of the snapshot; desktop Chrome, Edge and Firefox keep the circle reveal. |
| 3 | Some boxes kept their old colours for a moment after the switch, because their own colour transitions were still running. | Element transitions are paused during the switch. |
| 4 | The rolled stat digits stayed on their own graphics layer after the animation, which is what Safari misplaced. | The roll animation is removed once it has finished. |
| 5 | On a phone held sideways, a fast fling skipped the stats, heatmap and Stack tiles: they passed the screen between two frames, never "appeared", and stayed invisible. | Anything scrolled past is revealed too. A test jumps straight to the bottom and checks every tile. |
| 6 | On a 320px phone "Longest streak" was cut off to "Longest str…". | Labels wrap when the stats sit in two narrow columns. |
| 7 | Clipboard tests only worked in Chromium, the only engine that lets a test grant clipboard access. | Other engines check the confirmation message instead. The copy itself runs straight from the tap, which Safari requires. |

