// Live local time in Greater Noida (IST), so visitors know when a reply is likely.
export function initClock() {
  const node = document.getElementById("clock");
  if (!node) return;
  const format = new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" });
  const iso = new Intl.DateTimeFormat("sv-SE", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Kolkata" });

  function tick() {
    const now = new Date();
    node.textContent = `${format.format(now).toUpperCase()} IST`;
    node.dateTime = iso.format(now).replace(" ", "T") + "+05:30";
  }

  tick();
  // Update on the minute boundary, then every minute.
  setTimeout(() => {
    tick();
    setInterval(tick, 60000);
  }, 60000 - (Date.now() % 60000));
}
