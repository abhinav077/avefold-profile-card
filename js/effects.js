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

// ---------------------------------------------------------------------------
// Odometer: each digit is a strip of 0-9 (twice) that rolls up to its value.
// The real number sits in a visually hidden span, so screen readers and copy/paste
// get "1,063", never the rolling strips.
export function odometer(node, finalText) {
  const reduce = reduceMotion.matches || !("IntersectionObserver" in window);
  const reel = document.createElement("span");
  reel.className = "odo";
  reel.setAttribute("aria-hidden", "true");
  const columns = [];
  [...finalText].forEach((char, i) => {
    if (/\d/.test(char)) {
      const col = document.createElement("span");
      col.className = "odo-col";
      col.style.setProperty("--k", String(i));
      col.dataset.digit = char;
      reel.append(col);
      columns.push(col);
    } else {
      const sep = document.createElement("span");
      sep.className = "odo-sep";
      sep.dataset.char = char; // drawn by CSS, so it isn't repeated in the text content
      reel.append(sep);
    }
  });
  const label = document.createElement("span");
  label.className = "visually-hidden";
  label.textContent = finalText;
  node.replaceChildren(label, reel);

  // Roll past a full turn of digits, so even a 0 or 1 spins visibly.
  const settle = () => columns.forEach((col) => col.style.setProperty("--n", String(10 + Number(col.dataset.digit))));
  if (reduce) {
    reel.classList.add("is-still");
    settle();
    return;
  }
  const observer = new IntersectionObserver((entries) => {
    if (!entries.some((e) => e.isIntersecting)) return;
    observer.disconnect();
    requestAnimationFrame(() => requestAnimationFrame(settle));
  });
  observer.observe(node);
}

// ---------------------------------------------------------------------------
// Heatmap wave: squares near the cursor swell and lift, falling off with distance.
export function attachWave(grid, radius = 74) {
  let cells = [];
  let active = new Set();
  let frame = 0;
  const measure = () => {
    cells = [...grid.querySelectorAll(".hm-cell[data-date]")].map((cell) => {
      const b = cell.getBoundingClientRect();
      return { cell, x: b.left + b.width / 2, y: b.top + b.height / 2 };
    });
  };
  const clear = () => {
    cancelAnimationFrame(frame);
    active.forEach((cell) => {
      cell.style.scale = "";
      cell.style.translate = "";
    });
    active = new Set();
  };
  grid.addEventListener("pointerenter", (event) => {
    if (event.pointerType === "mouse" && !reduceMotion.matches) measure();
  });
  grid.addEventListener("pointermove", (event) => {
    if (event.pointerType !== "mouse" || reduceMotion.matches || !cells.length) return;
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      const next = new Set();
      for (const { cell, x, y } of cells) {
        const d = Math.hypot(x - event.clientX, y - event.clientY);
        if (d >= radius) continue;
        const f = Math.pow(1 - d / radius, 1.6);
        cell.style.scale = (1 + 0.7 * f).toFixed(3);
        cell.style.translate = `0 ${(-3 * f).toFixed(2)}px`;
        next.add(cell);
      }
      active.forEach((cell) => {
        if (!next.has(cell)) {
          cell.style.scale = "";
          cell.style.translate = "";
        }
      });
      active = next;
    });
  });
  grid.addEventListener("pointerleave", () => {
    clear();
    cells = [];
  });
  // Cell positions change when the heatmap scrolls sideways or the page scrolls.
  grid.closest(".hm-scroll")?.addEventListener("scroll", measure, { passive: true });
  window.addEventListener("scroll", () => cells.length && measure(), { passive: true });
}
