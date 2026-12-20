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
