"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const read = (p) => fs.readFileSync(path.join(__dirname, "..", p), "utf8");

test("phone layout is loaded only by the home page and only acts below 641px", () => {
  const js = read("assets/js/phone-home.js");
  assert.match(read("dashboard.html"), /assets\/js\/phone-home\.js\?v=[^"]+" defer/);
  assert.doesNotMatch(read("investment-workspace.html"), /phone-home\.js/);
  assert.match(js, /matchMedia\("\(max-width: 640px\)"\)/);
  assert.match(js, /if \(!phone\.matches\) return clear\(\)/);
});

test("the clamp and jump bar styles stay inside the phone media query", () => {
  const css = read("assets/css/shell.css");
  const block = css.slice(css.indexOf("(phone-home.js)"));
  const media = block.indexOf("@media (max-width: 640px)");
  assert.ok(media > 0);
  assert.match(block.slice(0, media), /\.phone-more, \.phone-jump \{ display: none; \}/);
  assert.doesNotMatch(block.slice(0, media), /max-height/);
  assert.match(block.slice(media), /\.phone-clamp \{ max-height: 640px/);
});

test("every short label points at a heading the home page has, except the private one", () => {
  const html = read("dashboard.html");
  const ids = [...read("assets/js/phone-home.js").matchAll(/"([a-z-]+-heading)":/g)].map((m) => m[1]);
  assert.ok(ids.length > 5);
  for (const id of ids.filter((x) => !x.startsWith("private-"))) assert.ok(html.includes(`aria-labelledby="${id}"`), id);
});
