// Loaded as a blocking script in <head>: picks the theme before the first paint.
// Saved choice wins; otherwise follow the operating system setting.
(function () {
  var saved = null;
  try {
    saved = localStorage.getItem("theme");
  } catch (e) {
    // Storage can be blocked (private mode, strict settings). Fall back to the system theme.
  }
  var theme =
    saved === "light" || saved === "dark"
      ? saved
      : window.matchMedia("(prefers-color-scheme: dark)").matches
        ? "dark"
        : "light";
  document.documentElement.dataset.theme = theme;
})();
