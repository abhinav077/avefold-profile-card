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
    apply(next, button);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Storage blocked: the theme still changes for this visit.
    }
  });

  // Follow OS changes live, but only until the visitor picks a theme themselves.
  systemDark.addEventListener("change", (event) => {
    if (readSaved()) return;
    apply(event.matches ? "dark" : "light", button);
  });
}
