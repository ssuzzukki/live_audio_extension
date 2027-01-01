import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
const {
  DEFAULT_SETTINGS,
  SLIDERS,
  SETTINGS_SCHEMA_VERSION,
  clamp,
  normalizeSettings,
  migrateSettingsRecord,
  updateSliderFill,
} = require("../settings.js");

test("clamp handles valid, out-of-range, and invalid inputs", () => {
  assert.equal(clamp(0.5, 0, 1, 0.2), 0.5);
  assert.equal(clamp(-3, 0, 1, 0.2), 0);
  assert.equal(clamp(99, 0, 1, 0.2), 1);
  assert.equal(clamp("0.75", 0, 1, 0.2), 0.75);
  assert.equal(clamp(null, 0, 1, 0.2), 0.2);
  assert.equal(clamp(undefined, 0, 1, 0.2), 0.2);
  assert.equal(clamp("", 0, 1, 0.2), 0.2);
  assert.equal(clamp(NaN, 0, 1, 0.2), 0.2);
  assert.equal(clamp(Infinity, 0, 1, 0.2), 0.2);
});

test("normalizeSettings handles null, undefined, arrays, and invalid values safely", () => {
  assert.deepEqual(normalizeSettings(null), DEFAULT_SETTINGS);
  assert.deepEqual(normalizeSettings(undefined), DEFAULT_SETTINGS);
  assert.deepEqual(normalizeSettings([]), DEFAULT_SETTINGS);
  assert.deepEqual(normalizeSettings("bad"), DEFAULT_SETTINGS);

  const normalized = normalizeSettings({
    enabled: 1,
    distance: 2.5,
    reverb: -1,
    width: "not-a-number",
    bass: null,
    volume: 9,
  });
  assert.deepEqual(normalized, {
    enabled: true,
    distance: 1,
    reverb: 0,
    width: DEFAULT_SETTINGS.width,
    bass: DEFAULT_SETTINGS.bass,
    volume: 1.4,
  });
});

test("normalizeSettings is idempotent", () => {
  const sample = {
    enabled: true,
    distance: 0.33,
    reverb: 0.72,
    width: 0.1,
    bass: 0.9,
    volume: 1.15,
  };
  assert.deepEqual(normalizeSettings(normalizeSettings(sample)), normalizeSettings(sample));
});

test("DEFAULT_SETTINGS values lie inside SLIDERS bounds", () => {
  for (const def of SLIDERS) {
    const val = DEFAULT_SETTINGS[def.key];
    assert.ok(val >= def.min && val <= def.max, `${def.key} default ${val} out of [${def.min}, ${def.max}]`);
    assert.equal(typeof def.format(val), "string");
  }
});

test("migrateSettingsRecord strips legacy keys like pan", () => {
  const result = migrateSettingsRecord({
    enabled: true,
    distance: 0.4,
    pan: 0.6,
  });
  assert.equal(result.schemaVersion, SETTINGS_SCHEMA_VERSION);
  assert.equal(result.migrated, true);
  assert.ok(!("pan" in result.settings));
  assert.equal(result.settings.distance, 0.4);

  const clean = migrateSettingsRecord({ ...DEFAULT_SETTINGS });
  assert.equal(clean.migrated, false);
});

test("updateSliderFill clamps percentage to 0%-100%", () => {
  const props = new Map();
  const fakeInput = { style: { setProperty: (k, v) => props.set(k, v) } };
  updateSliderFill(fakeInput, { min: 0.2, max: 1.4 }, 0.8);
  assert.equal(props.get("--fill"), "50%");

  updateSliderFill(fakeInput, { min: 0, max: 1 }, -2);
  assert.equal(props.get("--fill"), "0%");

  updateSliderFill(fakeInput, { min: 0, max: 1 }, 5);
  assert.equal(props.get("--fill"), "100%");
});
