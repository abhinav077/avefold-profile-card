// Small interaction details: magnetic buttons, text that decodes on hover, and
// elements that fade in as they scroll into view. All of them stay off for
// touch screens or when the visitor asks for reduced motion.
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)");

// Buttons and links lean toward the cursor while it is over them.
export function initMagnetic(selector = ".card-actions .button, .link, .topbar .icon-button, .topbar .button, .scratch-actions .button") {
  const STRENGTH = 0.28;
  const MAX = 8; // px
  document.addEventListener("pointermove", (event) => {
    if (reduceMotion.matches || !finePointer.matches) return;
    const target = event.target.closest?.(selector);
    if (!target) return;
    const box = target.getBoundingClientRect();
    const dx = Math.max(-MAX, Math.min(MAX, (event.clientX - (box.left + box.width / 2)) * STRENGTH));
    const dy = Math.max(-MAX, Math.min(MAX, (event.clientY - (box.top + box.height / 2)) * STRENGTH));
    target.style.translate = `${dx.toFixed(1)}px ${dy.toFixed(1)}px`;
  });
  document.addEventListener(
    "pointerout",
    (event) => {
      const target = event.target.closest?.(selector);
      if (target && !target.contains(event.relatedTarget)) target.style.translate = "";
    },
    true,
  );
}

// Replaces letters with random characters that settle into the real text, left to right.
const GLYPHS = "abcdefghijklmnopqrstuvwxyz0123456789-_/";
export function scramble(node, duration = 450) {
  if (reduceMotion.matches || node.dataset.scrambling) return;
  const text = node.dataset.text || node.textContent;
  node.dataset.text = text;
  node.dataset.scrambling = "1";
  const start = performance.now();
  const step = (now) => {
    const t = Math.min(1, (now - start) / duration);
    const settled = Math.floor(text.length * t);
    let out = text.slice(0, settled);
    for (let i = settled; i < text.length; i++) {
      out += text[i] === " " ? " " : GLYPHS[(Math.random() * GLYPHS.length) | 0];
    }
    node.textContent = out;
    if (t < 1) requestAnimationFrame(step);
    else {
      node.textContent = text;
      delete node.dataset.scrambling;
    }
  };
  requestAnimationFrame(step);
}

export function initScramble() {
  document.addEventListener(
    "pointerenter",
    (event) => {
      if (!finePointer.matches) return;
      const link = event.target.closest?.(".repo a");
      if (!link || link !== event.target) return;
      const name = link.querySelector(".repo-name");
      if (name) scramble(name);
    },
    true,
  );
}

// Elements with .reveal-scroll get .is-in the first time they enter the viewport.
let observer;
export function revealOnScroll(nodes) {
  if (!("IntersectionObserver" in window) || reduceMotion.matches) {
    nodes.forEach((n) => n.classList.add("is-in"));
    return;
  }
  observer ??= new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add("is-in");
        entry.target.dispatchEvent(new CustomEvent("revealed"));
        observer.unobserve(entry.target);
      }
    },
    { rootMargin: "0px 0px -8% 0px" },
  );
  nodes.forEach((n) => observer.observe(n));
}
