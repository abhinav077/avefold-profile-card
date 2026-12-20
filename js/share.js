import qrcode from "../vendor/qrcode.mjs";
import { profile, fullName } from "./profile.js";
import { buildVCard } from "./vcard.js";
import { toast } from "./toast.js";

// The link we share: the page itself, without any #fragment or tracking query.
function pageUrl() {
  return location.origin + location.pathname;
}

// Draws the QR code as one SVG path so it stays sharp at any size.
export function renderQr(container, text) {
  const qr = qrcode(0, "M");
  qr.addData(text);
  qr.make();
  const count = qr.getModuleCount();
  let path = "";
  for (let row = 0; row < count; row++) {
    for (let col = 0; col < count; col++) {
      if (qr.isDark(row, col)) path += `M${col} ${row}h1v1h-1z`;
    }
  }
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", `0 0 ${count} ${count}`);
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", `QR code linking to ${text}`);
  svg.setAttribute("shape-rendering", "crispEdges");
  const shape = document.createElementNS(ns, "path");
  shape.setAttribute("d", path);
  shape.setAttribute("fill", "#0a0a0a");
  svg.append(shape);
  container.replaceChildren(svg);
}

async function copyText(text, input) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Clipboard API can be blocked (non-secure origin, permissions). Fall back to selecting the text.
    if (input) {
      input.focus();
      input.select();
      try {
        return document.execCommand("copy");
      } catch {
        return false;
      }
    }
    return false;
  }
}

function downloadContact() {
  const blob = new Blob([buildVCard(profile, pageUrl())], { type: "text/vcard;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${fullName.replace(/\s+/g, "-")}.vcf`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast("Contact downloaded");
}

export function initShare() {
  const dialog = document.getElementById("shareDialog");
  if (!dialog) return;

  const urlField = document.getElementById("shareUrl");
  const qrBox = document.getElementById("qrCode");
  const nativeShare = document.getElementById("nativeShare");
  let qrFor = "";

  function open() {
    const url = pageUrl();
    urlField.value = url;
    if (qrFor !== url) {
      renderQr(qrBox, url);
      qrFor = url;
    }
    dialog.showModal();
  }

  document.addEventListener("click", (event) => {
    if (event.target.closest("[data-open-share]")) open();
    if (event.target.closest("[data-close-share]")) dialog.close();
  });

  // Close when the backdrop (outside the dialog box) is clicked.
  dialog.addEventListener("click", (event) => {
    if (event.target !== dialog) return;
    const box = dialog.getBoundingClientRect();
    const inside =
      event.clientX >= box.left && event.clientX <= box.right &&
      event.clientY >= box.top && event.clientY <= box.bottom;
    if (!inside) dialog.close();
  });

  const copyLink = document.getElementById("copyLink");
  const copyLabel = copyLink.querySelector("span");
  let resetCopy;
  copyLink.addEventListener("click", async () => {
    const ok = await copyText(urlField.value, urlField);
    toast(ok ? "Link copied" : "Couldn't copy. The link is selected, so press Ctrl+C or Cmd+C.");
    if (!ok) return;
    // Show a tick on the button for a moment.
    clearTimeout(resetCopy);
    copyLink.setAttribute("data-done", "");
    copyLabel.textContent = "Copied";
    resetCopy = setTimeout(() => {
      copyLink.removeAttribute("data-done");
      copyLabel.textContent = "Copy link";
    }, 2000);
  });

  const copyEmail = async () => {
    const ok = await copyText(profile.email);
    toast(ok ? "Email copied" : `Couldn't copy. The email is ${profile.email}`);
  };
  document.getElementById("copyEmail").addEventListener("click", copyEmail);
  document.addEventListener("click", (event) => {
    if (event.target.closest("[data-copy-email]")) copyEmail();
  });

  document.getElementById("saveContact").addEventListener("click", downloadContact);

  // The system share sheet exists mostly on phones; only show the button where it works.
  const shareData = { title: `${fullName} | ${profile.role}`, text: profile.summary };
  if (navigator.share) {
    document.getElementById("nativeShareItem").hidden = false;
    nativeShare.addEventListener("click", async () => {
      try {
        await navigator.share({ ...shareData, url: pageUrl() });
      } catch (error) {
        if (error.name !== "AbortError") toast("Couldn't open the share menu. Copy the link instead.");
      }
    });
  }
}
