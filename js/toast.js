let hideTimer;

// Short confirmation message. The element is a polite live region, so screen readers announce it too.
export function toast(message) {
  const el = document.getElementById("toast");
  const text = document.getElementById("toastText");
  if (!el || !text) return;
  clearTimeout(hideTimer);
  text.textContent = message;
  el.setAttribute("data-visible", "");
  hideTimer = setTimeout(() => el.removeAttribute("data-visible"), 2600);
}
