import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
const {
  THEMES,
  DEFAULT_THEME_ID,
  isSafeCssGradient,
  parseHex,
  mixHex,
  relativeLuminance,
  pickReadableTextColor,
  getTheme,
  applyTheme,
} = require("../themes.js");

test("THEMES have unique ids, labels, and valid colors", () => {
  const ids = new Set();
  for (const theme of THEMES) {
    assert.ok(!ids.has(theme.id), `Duplicate theme id: ${theme.id}`);
    ids.add(theme.id);
    assert.ok(theme.label.length > 0);
    assert.match(theme.primary, /^#[0-9a-fA-F]{6}$/);
    assert.match(theme.accent, /^#[0-9a-fA-F]{6}$/);
    if (theme.accentGradient) {
      assert.ok(isSafeCssGradient(theme.accentGradient), `Unsafe gradient in ${theme.id}`);
    }
  }
  assert.equal(getTheme("unknown").id, DEFAULT_THEME_ID);
});

test("parseHex supports 3-digit, 6-digit, and fallback values", () => {
  assert.deepEqual(parseHex("#fff"), [255, 255, 255]);
  assert.deepEqual(parseHex("00c2a5"), [0, 194, 165]);
  assert.deepEqual(parseHex("invalid"), [0, 194, 165]);
});

test("mixHex interpolates cleanly", () => {
  assert.equal(mixHex("#000000", "#ffffff", 0), "#000000");
  assert.equal(mixHex("#000000", "#ffffff", 1), "#ffffff");
  assert.equal(mixHex("#000000", "#ffffff", 0.5), "#808080");
});

test("relativeLuminance and pickReadableTextColor select readable foregrounds", () => {
  assert.equal(relativeLuminance("#000000"), 0);
  assert.ok(Math.abs(relativeLuminance("#ffffff") - 1) < 1e-6);
  assert.equal(pickReadableTextColor("#eab308"), "#111827");
  assert.equal(pickReadableTextColor("#2563eb"), "#ffffff");
});

test("isSafeCssGradient rejects dangerous CSS values", () => {
  assert.ok(isSafeCssGradient("linear-gradient(90deg, #9a7426 0%, #c9a24b 100%)"));
  assert.equal(isSafeCssGradient("url(https://evil.example/x.png)"), false);
  assert.equal(isSafeCssGradient("linear-gradient(red, blue); color: red"), false);
  assert.equal(isSafeCssGradient("linear-gradient(url(a), #fff)"), false);
});

test("applyTheme sets CSS variables and toggles accentGradient", () => {
  const props = new Map();
  const fakeEl = {
    style: {
      setProperty: (k, v) => props.set(k, v),
      removeProperty: (k) => props.delete(k),
    },
  };

  applyTheme(fakeEl, "theme4");
  assert.equal(props.get("--live-primary"), "#ec4899");
  assert.ok(props.has("--live-accent-gradient"));

  applyTheme(fakeEl, "theme1");
  assert.equal(props.get("--live-primary"), "#00c2a5");
  assert.equal(props.has("--live-accent-gradient"), false);
});
