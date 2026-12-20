const STORAGE_KEY = "theme";
const root = document.documentElement;
const systemDark = window.matchMedia("(prefers-color-scheme: dark)");

function readSaved() {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    return value === "light" || value === "dark" ? value : null;
  } catch {
    return null;
  }
}

let fadeTimer = 0;

// The circle reveal uses a View Transition, which snapshots the page as a flat image.
// WebKit (all iOS browsers and desktop Safari) misplaces parts of that snapshot when the
// page is scrolled, and phones gain little from a cursor-origin effect, so those get a
// colour fade instead. Bug, not feature, so it can't be feature-detected.
function canUseCircleReveal() {
  if (!document.startViewTransition) return false;
  if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return false;
  const ua = navigator.userAgent;
  const isWebKitOnly = /AppleWebKit/.test(ua) && !/Chrome|Chromium|Edg\//.test(ua);
  return !isWebKitOnly;
}

function apply(theme, button) {
  root.dataset.theme = theme;
  button.setAttribute("aria-pressed", String(theme === "dark"));
}

export function initTheme() {
  const button = document.getElementById("themeToggle");
  if (!button) return;

  // theme-init.js already set data-theme before paint; sync the button with it.
  apply(root.dataset.theme === "dark" ? "dark" : "light", button);

  button.addEventListener("click", () => {
    const next = root.dataset.theme === "dark" ? "light" : "dark";
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Storage blocked: the theme still changes for this visit.
    }

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) {
      root.classList.add("theme-switching");
      apply(next, button);
      requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove("theme-switching")));
      return;
    }
    if (!canUseCircleReveal()) {
      // Phones and Safari: fade the colours instead of snapshotting the page.
      root.classList.add("theme-fading");
      apply(next, button);
      clearTimeout(fadeTimer);
      fadeTimer = setTimeout(() => root.classList.remove("theme-fading"), 450);
      return;
    }

    // Reveal the new theme as a circle growing out of the toggle button.
    const box = button.getBoundingClientRect();
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    // Element colour transitions would otherwise keep fading from the old theme inside the
    // new snapshot, so parts of the page would change late. Switch them off for the swap.
    root.classList.add("theme-switching");
    const transition = document.startViewTransition(() => apply(next, button));
    transition.finished.finally(() => root.classList.remove("theme-switching"));
    transition.ready
      .then(() => {
        root.animate(
          { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
          { duration: 650, easing: "cubic-bezier(0.22, 1, 0.36, 1)", pseudoElement: "::view-transition-new(root)" },
        );
      })
      .catch(() => {});
  });

  // Follow OS changes live, but only until the visitor picks a theme themselves.
  systemDark.addEventListener("change", (event) => {
    if (readSaved()) return;
    apply(event.matches ? "dark" : "light", button);
  });
}
