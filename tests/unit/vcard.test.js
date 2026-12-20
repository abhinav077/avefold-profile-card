import { test } from "node:test";
import assert from "node:assert/strict";
import { buildVCard, escapeValue } from "../../js/vcard.js";
import { profile } from "../../js/profile.js";

test("escapeValue escapes vCard special characters", () => {
  assert.equal(escapeValue("a,b;c\\d\ne"), "a\\,b\\;c\\\\d\\ne");
});

test("buildVCard produces a CRLF-separated vCard 3.0", () => {
  const card = buildVCard(profile, "https://example.com/");
  const lines = card.split("\r\n");
  assert.equal(lines[0], "BEGIN:VCARD");
  assert.equal(lines[1], "VERSION:3.0");
  assert.equal(lines.at(-2), "END:VCARD");
  assert.equal(lines.at(-1), "");
  assert.ok(!/[^\r]\n/.test(card), "every newline is CRLF");
});

test("buildVCard includes name, contact details and links", () => {
  const card = buildVCard(profile, "https://example.com/");
  assert.match(card, /^N:Sirohi;Abhinav;;;$/m);
  assert.match(card, /^FN:Abhinav Sirohi\r$/m);
  assert.match(card, /^EMAIL;TYPE=INTERNET:abhinavsirohi077@gmail.com\r$/m);
  assert.match(card, /^ADR;TYPE=WORK:;;;Greater Noida;Uttar Pradesh;;India\r$/m);
  assert.match(card, /^URL:https:\/\/example.com\/\r$/m);
  assert.match(card, /^item2.URL:https:\/\/www.linkedin.com\/in\/abhinav-sirohi-a34b67303\r$/m);
});
