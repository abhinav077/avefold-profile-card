// Tilts the profile card toward the pointer and moves a soft light across it.
// Only on devices with a precise pointer, and never when reduced motion is requested.
const MAX_TILT = 3; // degrees: enough to feel alive without the card swinging around

export function initTilt() {
  const card = document.getElementById("profileCard");
  const surface = card?.querySelector(".card-tilt");
  if (!card || !surface) return;

  const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)");
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let frame = 0;

  function reset() {
    cancelAnimationFrame(frame);
    surface.classList.remove("is-tilting");
    surface.style.setProperty("--rx", "0deg");
    surface.style.setProperty("--ry", "0deg");
  }

  card.addEventListener("pointermove", (event) => {
    if (!finePointer.matches || reduceMotion.matches || event.pointerType !== "mouse") return;
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      const box = surface.getBoundingClientRect();
      const x = (event.clientX - box.left) / box.width; // 0..1
      const y = (event.clientY - box.top) / box.height;
      // On the back side the card is mirrored, so flip the horizontal tilt.
      const mirror = card.dataset.side === "back" ? -1 : 1;
      surface.classList.add("is-tilting");
      surface.style.setProperty("--ry", `${(x - 0.5) * 2 * MAX_TILT * mirror}deg`);
      surface.style.setProperty("--rx", `${(0.5 - y) * 2 * MAX_TILT}deg`);
      surface.style.setProperty("--gx", `${x * 100}%`);
      surface.style.setProperty("--gy", `${y * 100}%`);
    });
  });

  card.addEventListener("pointerleave", reset);
  // Keep the card still while the flip animation runs.
  card.addEventListener("click", (event) => {
    if (event.target.closest("[data-flip]")) reset();
  });
}

// Spotlight: each tile gets a soft light where the pointer is.
export function initSpotlight() {
  document.addEventListener("pointermove", (event) => {
    if (event.pointerType !== "mouse") return;
    const tile = event.target.closest?.(".tile");
    if (!tile) return;
    const box = tile.getBoundingClientRect();
    tile.style.setProperty("--mx", `${event.clientX - box.left}px`);
    tile.style.setProperty("--my", `${event.clientY - box.top}px`);
  });
}
