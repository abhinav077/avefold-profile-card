// Small interaction details: magnetic buttons, text that decodes on hover, and
// elements that fade in as they scroll into view. All of them stay off for
// touch screens or when the visitor asks for reduced motion.
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)");

// Buttons and links lean toward the cursor while it is over them.
export function initMagnetic(selector = ".card-actions .button, .topbar .icon-button, .topbar .button, .scratch-actions .button") {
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
// A fast fling or a jump (scroll-to-top tap, find in page) can carry a short tile past
// the screen between two frames, so the observer never sees it. A scroll check catches
// those: anything whose top is above the bottom of the screen is revealed too.
let observer;
const pending = new Set();
function show(node) {
  if (!pending.delete(node)) return;
  node.classList.add("is-in");
  node.dispatchEvent(new CustomEvent("revealed"));
  observer?.unobserve(node);
}
let checking = 0;
function revealPassed() {
  checking = 0;
  for (const node of pending) if (node.isConnected && node.getBoundingClientRect().top < window.innerHeight) show(node);
}
export function revealOnScroll(nodes) {
  if (!("IntersectionObserver" in window) || reduceMotion.matches) {
    nodes.forEach((n) => n.classList.add("is-in"));
    return;
  }
  if (!observer) {
    observer = new IntersectionObserver(
      (entries) => entries.forEach((entry) => entry.isIntersecting && show(entry.target)),
      { rootMargin: "0px 0px -8% 0px" },
    );
    window.addEventListener("scroll", () => (checking ||= requestAnimationFrame(revealPassed)), { passive: true });
  }
  nodes.forEach((n) => {
    pending.add(n);
    observer.observe(n);
  });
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
    // Longest roll is 1.6 s plus 90 ms per digit; then make the digits static.
    setTimeout(() => reel.classList.add("is-done"), 1600 + columns.length * 90 + 200);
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

// ---------------------------------------------------------------------------
// Ink on the photo: a soft, shapeless blot follows the cursor and inverts the colours
// beneath it. Circles along the cursor's trail are merged by an SVG "goo" filter, so
// the edge keeps changing shape as it moves, then shrinks away.
function ensureGooFilter() {
  if (document.getElementById("ink-goo")) return;
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("width", "0");
  svg.setAttribute("height", "0");
  svg.style.position = "absolute";
  svg.innerHTML =
    '<filter id="ink-goo"><feGaussianBlur in="SourceGraphic" stdDeviation="9"/>' +
    '<feColorMatrix values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 24 -10"/></filter>';
  document.body.append(svg);
}

export function initInkPhoto() {
  const photo = document.querySelector(".photo");
  const img = photo?.querySelector(".avatar");
  if (!photo || !img) return;
  ensureGooFilter();
  const canvas = document.createElement("canvas");
  canvas.className = "photo-ink";
  canvas.setAttribute("aria-hidden", "true");
  img.after(canvas);
  const ctx = canvas.getContext("2d");
  const LIFE = 900; // ms a blot takes to dry up
  let points = [];
  let frame = 0;
  let size = { w: 0, h: 0 };

  const resize = () => {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const box = photo.getBoundingClientRect();
    size = { w: photo.offsetWidth, h: photo.offsetHeight };
    canvas.width = Math.round(size.w * ratio);
    canvas.height = Math.round(size.h * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    return box;
  };
  new ResizeObserver(resize).observe(photo);

  const draw = (now) => {
    points = points.filter((p) => now - p.t < LIFE);
    ctx.clearRect(0, 0, size.w, size.h);
    ctx.fillStyle = "#fff";
    const base = size.w * 0.12;
    points.forEach((p, i) => {
      const life = 1 - (now - p.t) / LIFE;
      // A slow wobble per point keeps the outline from ever looking like a circle.
      const wobble = 0.8 + 0.2 * Math.sin(now / 140 + p.seed) + 0.12 * Math.sin(now / 67 + i);
      const r = base * Math.pow(life, 0.7) * wobble * p.size;
      if (r <= 0.5) return;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fill();
    });
    frame = points.length ? requestAnimationFrame(draw) : 0;
  };

  let last = null;
  photo.addEventListener("pointermove", (event) => {
    if (event.pointerType !== "mouse" || reduceMotion.matches) return;
    const box = photo.getBoundingClientRect();
    // Map from the (slightly tilted) on-screen box back to the photo's own pixels.
    const x = ((event.clientX - box.left) / box.width) * size.w;
    const y = ((event.clientY - box.top) / box.height) * size.h;
    const now = performance.now();
    // Fill gaps when the mouse moves fast, so the trail stays one continuous blot.
    const steps = last ? Math.min(12, Math.ceil(Math.hypot(x - last.x, y - last.y) / 10)) : 1;
    for (let s = 1; s <= steps; s++) {
      const px = last ? last.x + ((x - last.x) * s) / steps : x;
      const py = last ? last.y + ((y - last.y) * s) / steps : y;
      points.push({ x: px, y: py, t: now, seed: Math.random() * 6.28, size: 0.75 + Math.random() * 0.5 });
    }
    if (points.length > 160) points = points.slice(-160);
    last = { x, y };
    if (!frame) frame = requestAnimationFrame(draw);
  });
  photo.addEventListener("pointerleave", () => {
    last = null;
  });
}

// ---------------------------------------------------------------------------
// Bio: words come into focus one after another, then a marker sweeps under key phrases.
export function initBioReveal() {
  const bio = document.querySelector(".bio");
  if (!bio || reduceMotion.matches || !("IntersectionObserver" in window)) return;
  let k = 0;
  const wrap = (node) => {
    for (const child of [...node.childNodes]) {
      if (child.nodeType === Node.TEXT_NODE) {
        const parts = child.textContent.split(/(\s+)/);
        const frag = document.createDocumentFragment();
        for (const part of parts) {
          if (!part) continue;
          if (/^\s+$/.test(part)) frag.append(part);
          else {
            const w = document.createElement("span");
            w.className = "w";
            w.style.setProperty("--k", String(k++));
            w.textContent = part;
            frag.append(w);
          }
        }
        child.replaceWith(frag);
      } else if (child.nodeType === Node.ELEMENT_NODE) {
        wrap(child);
        if (child.tagName === "MARK") child.style.setProperty("--k", String(k));
      }
    }
  };
  wrap(bio);
  bio.style.setProperty("--words", String(k));
  bio.classList.add("is-ready");
  const observer = new IntersectionObserver(
    (entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      observer.disconnect();
      // Let the page's entrance settle before the words resolve.
      setTimeout(() => bio.classList.add("is-in"), 350);
    },
    { rootMargin: "0px 0px -10% 0px" },
  );
  observer.observe(bio);
}

// ---------------------------------------------------------------------------
// Chips drift toward a nearby cursor, each by a different amount, like layers.
export function initChipLean() {
  const chips = [...document.querySelectorAll(".chips li")];
  if (!chips.length) return;
  const depth = chips.map((_, i) => 0.55 + ((i * 37) % 10) / 20); // 0.55 .. 1.0, uneven on purpose
  const REACH = 150;
  const MAX = 7;
  let frame = 0;
  const reset = () => chips.forEach((c) => ((c.style.translate = ""), (c.style.rotate = "")));
  document.addEventListener("pointermove", (event) => {
    if (event.pointerType !== "mouse" || reduceMotion.matches) return;
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      chips.forEach((chip, i) => {
        const b = chip.getBoundingClientRect();
        const dx = event.clientX - (b.left + b.width / 2);
        const dy = event.clientY - (b.top + b.height / 2);
        const d = Math.hypot(dx, dy);
        if (d > REACH || d === 0) {
          chip.style.translate = "";
          chip.style.rotate = "";
          return;
        }
        const pull = (1 - d / REACH) * MAX * depth[i];
        chip.style.translate = `${((dx / d) * pull).toFixed(1)}px ${((dy / d) * pull).toFixed(1)}px`;
        chip.style.rotate = `${((dx / REACH) * 4 * depth[i]).toFixed(2)}deg`;
      });
    });
  });
  document.addEventListener("pointerleave", reset);
}

// ---------------------------------------------------------------------------
// Social icons as a dock: the icon under the cursor grows most, its neighbours a little.
export function initDock() {
  const dock = document.querySelector(".links");
  if (!dock) return;
  const links = [...dock.querySelectorAll(".link")];
  const REACH = 120;
  const GROW = 0.42;
  let frame = 0;
  dock.addEventListener("pointermove", (event) => {
    if (event.pointerType !== "mouse" || reduceMotion.matches) return;
    dock.classList.add("is-docking");
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      links.forEach((link) => {
        const b = link.getBoundingClientRect();
        const d = Math.abs(event.clientX - (b.left + b.width / 2));
        const f = Math.max(0, 1 - d / REACH);
        link.style.setProperty("--s", (1 + GROW * f * f).toFixed(3));
      });
    });
  });
  dock.addEventListener("pointerleave", () => {
    cancelAnimationFrame(frame);
    dock.classList.remove("is-docking");
    links.forEach((link) => link.style.removeProperty("--s"));
  });
}

// ---------------------------------------------------------------------------
// Letter swap: on hover each letter of a button's label flips over, one after another.
export function initLetterSwap(selector = ".card-actions .button") {
  document.querySelectorAll(selector).forEach((button) => {
    const textNode = [...button.childNodes].find((n) => n.nodeType === Node.TEXT_NODE && n.textContent.trim());
    if (!textNode) return;
    const text = textNode.textContent.trim();
    const label = document.createElement("span");
    label.className = "visually-hidden";
    label.textContent = text;
    const swap = document.createElement("span");
    swap.className = "swap";
    swap.setAttribute("aria-hidden", "true");
    [...text].forEach((char, i) => {
      const letter = document.createElement("span");
      letter.className = "swap-l";
      letter.style.setProperty("--k", String(i));
      const glyph = char === " " ? " " : char;
      letter.innerHTML = "<span></span><span></span>";
      letter.firstChild.textContent = glyph;
      letter.lastChild.textContent = glyph;
      swap.append(letter);
    });
    textNode.replaceWith(label, swap);
  });
}
