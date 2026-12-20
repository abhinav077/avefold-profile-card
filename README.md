# AveFold profile card

A responsive personal profile card for Abhinav Sirohi, built for the AveFold software engineer practical assignment.

**Live:** https://abhinavavefold.vercel.app

## What it does

**Required:**
- Name, role and three technical skills. Each skill has a line on where it was used.
- Light/dark mode toggle. It follows the system theme on the first visit, remembers your choice, and never flashes the wrong theme on load.
- Works from a 320px phone to a wide desktop: one column on phones and tablets, two columns from 960px.

**Extra features:**
1. **Live GitHub panel.** Public repos, stars, a year of contributions as a heatmap (private contributions included when the profile shows them), longest streak, main languages, the tools I work with, and the four most recently pushed repos. Data comes live from the GitHub API and a public contributions endpoint, and is cached for 30 minutes to stay within GitHub's limit of 60 requests an hour. If the contributions endpoint is down, the heatmap falls back to 90 days of public events. There are clear states for loading, being offline, hitting the rate limit (with the reset time) and a failed refresh (saved data stays on screen).
2. **Share kit.** A QR code to open the page on a phone, copy link, copy email, and a vCard download that adds the contact to a phone or address book. Phones also get the system share sheet.
3. **Projects side.** The card flips to show two projects, pairrun and Sentra, with key numbers and links.
4. **Small interactions.**
   - Moving over the photo leaves an ink blot that inverts the colours beneath it and changes shape as it moves.
   - Stats roll into place like an odometer; the heatmap swells into a wave around the cursor and fills in as it scrolls into view.
   - The bio comes into focus word by word, then a marker sweeps under its key phrases.
   - Social icons grow like a dock, tool chips drift toward the cursor, card buttons flip their letters on hover, and buttons lean toward the cursor.
   - Recently updated repos rise into place one after another, and their names decode on hover.
   - A scratch-to-reveal contact card (with a Reveal button for keyboard users), a gentle card tilt, a circular reveal when switching theme, and a live clock in India time.

   Hover effects only run with a mouse, and all motion turns off when the OS asks for reduced motion.

## How to open it

No build step is needed. It's plain HTML, CSS and JavaScript modules.

The page uses ES modules, so browsers won't run it from `file://`. Serve the folder instead:

```bash
python3 -m http.server 4173
```

Then open http://localhost:4173. `npm start` runs the same command. Any static server works, for example `npx serve`.

## Project structure

```
index.html           Page markup
css/styles.css       Design tokens for both themes, layout, components
js/theme-init.js     Sets the theme before first paint (blocking, tiny)
js/theme.js          Toggle, saved choice, follows OS changes
js/github.js         Fetching, caching, error states, rendering
js/github-data.js    Pure functions: contribution calendar, streaks, languages, summary
js/scratch.js        Scratch-to-reveal contact card
js/effects.js        Hover and scroll effects: ink, odometer, wave, dock, letter flip
js/tilt.js           Card tilt and tile spotlight
js/clock.js          Local time in the header
js/share.js          Share dialog, QR code, clipboard, native share
js/vcard.js          vCard 3.0 builder
js/flip.js           Card flip with focus handling
js/profile.js        Profile details used by the page and the vCard
vendor/qrcode.mjs    QR encoder (qrcode-generator, MIT)
tests/unit/          Node tests for the data logic and vCard
tests/e2e/           Playwright tests
```

## Testing

```bash
npm install
npx playwright install chromium webkit firefox
npm run test:unit   # 17 unit tests
npm test            # 63 Playwright tests x 5 setups (desktop Chrome, Pixel 7, iPhone 13 Safari, iPad, Firefox)
```

The GitHub API and contributions endpoint are mocked in tests, so they run offline and can force the rate-limit, offline and server-error states. GitHub Actions runs both suites on every push.

[TESTING.md](TESTING.md) records each round of testing: what broke and how it was fixed.

## Decisions

- **No framework or build step.** It's a single page, so plain modules keep it fast and readable. Fonts are Cabinet Grotesk and Satoshi from Fontshare, and the only library is a QR encoder.
- **API data is never written as HTML.** Everything from GitHub goes in with `textContent`, so a repo description can't inject markup.
- **Accessibility:** keyboard reachable throughout, visible focus, `aria-pressed` on the theme toggle, a native `<dialog>` for sharing, the hidden side of the card set to `inert`, reduced-motion support, and an axe scan with no violations in both themes.
- **The QR code stays dark on white in dark mode** so every scanner can read it.
