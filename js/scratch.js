// Scratch-to-reveal card: drag across the cover to wipe it away and uncover the email.
// Keyboard and screen reader users get a Reveal button, and focusing anything under the
// cover reveals it too, so nobody is locked out.
const BRUSH = 26; // px radius of the "eraser"
const REVEAL_AT = 0.45; // share of the cover that must be cleared

export function initScratch() {
  const root = document.getElementById("scratch");
  if (!root) return;
  const canvas = root.querySelector(".scratch-canvas");
  const button = root.querySelector(".scratch-reveal");
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  let drawing = false;
  let last = null;
  let strokes = 0;

  function reveal() {
    if (root.classList.contains("is-revealed")) return;
    root.classList.add("is-revealed");
  }

  // Paint the cover: a fine diagonal hatch with a hint in the middle, in the current theme.
  function paint() {
    if (root.classList.contains("is-revealed")) return;
    const ratio = window.devicePixelRatio || 1;
    const { width, height } = root.getBoundingClientRect();
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);

    const css = getComputedStyle(document.documentElement);
    const base = css.getPropertyValue("--surface-3").trim();
    const line = css.getPropertyValue("--line-strong").trim();
    const ink = css.getPropertyValue("--muted").trim();
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = line;
    ctx.lineWidth = 1;
    for (let x = -height; x < width; x += 9) {
      ctx.beginPath();
      ctx.moveTo(x, height);
      ctx.lineTo(x + height, 0);
      ctx.stroke();
    }
    ctx.fillStyle = ink;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `700 15px Satoshi, system-ui, sans-serif`;
    ctx.fillText("Scratch here", width / 2, height / 2 - 4);
    ctx.font = `500 12px Satoshi, system-ui, sans-serif`;
    ctx.fillText("drag across to reveal", width / 2, height / 2 + 16);
  }

  function erase(x, y) {
    ctx.globalCompositeOperation = "destination-out";
    ctx.strokeStyle = "#000"; // only alpha matters here: opaque means fully erased
    ctx.lineCap = "round";
    ctx.lineWidth = BRUSH * 2;
    ctx.beginPath();
    ctx.moveTo(last ? last.x : x, last ? last.y : y);
    ctx.lineTo(x, y);
    ctx.stroke();
    last = { x, y };
  }

  // Sample every 8th pixel's alpha to estimate how much has been cleared.
  function clearedShare() {
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    let clear = 0;
    let total = 0;
    for (let i = 3; i < data.length; i += 32) {
      total++;
      if (data[i] === 0) clear++;
    }
    return total ? clear / total : 0;
  }

  function point(event) {
    const box = canvas.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  }

  canvas.addEventListener("pointerdown", (event) => {
    drawing = true;
    last = null;
    canvas.setPointerCapture(event.pointerId);
    const p = point(event);
    erase(p.x, p.y);
  });

  canvas.addEventListener("pointermove", (event) => {
    if (!drawing) return;
    const p = point(event);
    erase(p.x, p.y);
    if (++strokes % 8 === 0 && clearedShare() > REVEAL_AT) reveal();
  });

  const stop = () => {
    if (!drawing) return;
    drawing = false;
    last = null;
    if (clearedShare() > REVEAL_AT) reveal();
  };
  canvas.addEventListener("pointerup", stop);
  canvas.addEventListener("pointercancel", stop);

  button.addEventListener("click", reveal);
  root.addEventListener("focusin", (event) => {
    if (event.target !== button) reveal();
  });

  paint();
  // Repaint when the size or theme changes, until it has been revealed.
  new ResizeObserver(() => paint()).observe(root);
  new MutationObserver(() => paint()).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  document.fonts?.ready.then(paint);
}
