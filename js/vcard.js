// Builds a vCard 3.0 file (RFC 2426) that phones and address books can import.

// Escape characters that have meaning in vCard values.
export function escapeValue(value) {
  return String(value)
    .replace(/\\/g, "\\\\")
    .replace(/\n/g, "\\n")
    .replace(/,/g, "\\,")
    .replace(/;/g, "\\;");
}

export function buildVCard(profile, pageUrl) {
  const e = escapeValue;
  const lines = [
    "BEGIN:VCARD",
    "VERSION:3.0",
    `N:${e(profile.lastName)};${e(profile.firstName)};;;`,
    `FN:${e(`${profile.firstName} ${profile.lastName}`)}`,
    `TITLE:${e(profile.currentPosition)}`,
    `ORG:${e(profile.company)}`,
    `EMAIL;TYPE=INTERNET:${profile.email}`,
    `ADR;TYPE=WORK:;;;${e(profile.city)};${e(profile.region)};;${e(profile.country)}`,
    `URL:${pageUrl}`,
    `item1.URL:${profile.links.github}`,
    "item1.X-ABLabel:GitHub",
    `item2.URL:${profile.links.linkedin}`,
    "item2.X-ABLabel:LinkedIn",
    `NOTE:${e(profile.summary)}`,
    "END:VCARD",
  ];
  // vCard requires CRLF line endings.
  return lines.join("\r\n") + "\r\n";
}
