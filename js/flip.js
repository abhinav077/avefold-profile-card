// Flips the profile card between the profile (front) and projects (back).
// The hidden face is made inert so keyboard and screen reader users only reach what is visible.
export function initFlip() {
  const card = document.getElementById("profileCard");
  const front = document.getElementById("cardFront");
  const back = document.getElementById("cardBack");
  if (!card || !front || !back) return;

  function show(side) {
    const toBack = side === "back";
    card.dataset.side = side;
    front.inert = toBack;
    back.inert = !toBack;
    // Move focus to the heading of the side that is now showing.
    const heading = (toBack ? back : front).querySelector("[tabindex='-1']");
    heading?.focus({ preventScroll: true });
    // On small screens the flip button is far down the card; bring the top of the new side into view.
    if (card.getBoundingClientRect().top < 0) {
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      card.scrollIntoView({ block: "start", behavior: reduce ? "auto" : "smooth" });
    }
  }

  card.addEventListener("click", (event) => {
    if (!event.target.closest("[data-flip]")) return;
    show(card.dataset.side === "back" ? "front" : "back");
  });

  card.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && card.dataset.side === "back") show("front");
  });
}
