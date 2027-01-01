import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
const {
  DEFAULT_SETTINGS,
  STORAGE_KEY,
  SCHEMA_VERSION_KEY,
  SETTINGS_SCHEMA_VERSION,
  normalizeSettings,
  migrateSettingsRecord,
} = require("../settings.js");
const { THEME_STORAGE_KEY, getTheme } = require("../themes.js");
const { isContextInvalidatedError, createStorageSyncController } =
  require("../storage-sync.js");

function createFakeTimers() {
  let nextId = 1;
  const tasks = new Map();
  return {
    setTimeoutFn(fn) {
      const id = nextId++;
      tasks.set(id, fn);
      return id;
    },
    clearTimeoutFn(id) {
      tasks.delete(id);
    },
    runAll() {
      const pending = [...tasks.entries()];
      tasks.clear();
      for (const [, fn] of pending) fn();
    },
    size: () => tasks.size,
  };
}

test("isContextInvalidatedError matches only extension context invalidation", () => {
  assert.equal(isContextInvalidatedError(new Error("Extension context invalidated.")), true);
  assert.equal(isContextInvalidatedError(new Error("Quota exceeded")), false);
});

test("storage sync ignores multiple rapid self-echoes without rolling back", () => {
  const writes = [];
  const externalUpdates = [];
  const timers = createFakeTimers();

  const controller = createStorageSyncController({
    storage: { set: (payload) => writes.push(payload), get: (_, cb) => cb({}) },
    storageKey: STORAGE_KEY,
    themeStorageKey: THEME_STORAGE_KEY,
    normalizeSettings,
    migrateSettingsRecord,
    getTheme,
    onExternalSettings: (s) => externalUpdates.push(s),
    setTimeoutFn: timers.setTimeoutFn,
    clearTimeoutFn: timers.clearTimeoutFn,
  });

  const s1 = { ...DEFAULT_SETTINGS, enabled: true };
  const s2 = { ...DEFAULT_SETTINGS, enabled: false };
  controller.persistNow(s1);
  controller.persistNow(s2);

  // Echoes arrive out of order / sequentially for both writes.
  assert.equal(controller.handleStorageChanged({ [STORAGE_KEY]: { newValue: s1 } }, "local"), false);
  assert.equal(controller.handleStorageChanged({ [STORAGE_KEY]: { newValue: s2 } }, "local"), false);
  assert.equal(externalUpdates.length, 0);

  // Genuine external change from another tab still propagates.
  const s3 = { ...DEFAULT_SETTINGS, reverb: 0.77 };
  assert.equal(controller.handleStorageChanged({ [STORAGE_KEY]: { newValue: s3 } }, "local"), true);
  assert.equal(externalUpdates.length, 1);
  assert.equal(externalUpdates[0].reverb, 0.77);
});

test("schedulePersist protects pending drag from external overwrite and flush commits immediately", () => {
  const writes = [];
  const externalUpdates = [];
  const timers = createFakeTimers();

  const controller = createStorageSyncController({
    storage: { set: (payload) => writes.push(payload), get: (_, cb) => cb({}) },
    storageKey: STORAGE_KEY,
    themeStorageKey: THEME_STORAGE_KEY,
    normalizeSettings,
    migrateSettingsRecord,
    getTheme,
    onExternalSettings: (s) => externalUpdates.push(s),
    setTimeoutFn: timers.setTimeoutFn,
    clearTimeoutFn: timers.clearTimeoutFn,
  });

  const drag = { ...DEFAULT_SETTINGS, distance: 0.8 };
  controller.schedulePersist(drag);
  assert.equal(controller.getPendingState(), true);

  // Stale external change must not overwrite active drag.
  assert.equal(
    controller.handleStorageChanged({ [STORAGE_KEY]: { newValue: { ...DEFAULT_SETTINGS, distance: 0.2 } } }, "local"),
    false
  );
  assert.equal(externalUpdates.length, 0);

  // Flush writes latest pending value immediately and clears timer.
  assert.equal(controller.flush(DEFAULT_SETTINGS), true);
  assert.equal(controller.getPendingState(), false);
  assert.equal(timers.size(), 0);
  assert.equal(writes.length, 1);
  assert.equal(writes[0][STORAGE_KEY].distance, 0.8);
});

test("loadSettings migrates legacy keys and persists cleaned object with schemaVersion", async () => {
  const writes = [];
  const controller = createStorageSyncController({
    storage: {
      set: (payload) => writes.push(payload),
      get: (_, cb) => cb({ [STORAGE_KEY]: { enabled: true, pan: 0.5, reverb: 0.3 } }),
    },
    storageKey: STORAGE_KEY,
    schemaVersionKey: SCHEMA_VERSION_KEY,
    schemaVersion: SETTINGS_SCHEMA_VERSION,
    themeStorageKey: THEME_STORAGE_KEY,
    normalizeSettings,
    migrateSettingsRecord,
    getTheme,
  });

  const loaded = await controller.loadSettings(DEFAULT_SETTINGS);
  assert.equal(loaded.enabled, true);
  assert.equal(loaded.reverb, 0.3);
  assert.ok(!("pan" in loaded));
  assert.equal(writes.length, 1);
  assert.ok(!("pan" in writes[0][STORAGE_KEY]));
  assert.equal(writes[0][SCHEMA_VERSION_KEY], SETTINGS_SCHEMA_VERSION);
});

test("saveTheme persists valid theme id and forwards storage errors", () => {
  const errors = [];
  const writes = [];
  const controller = createStorageSyncController({
    storage: {
      set: (payload) => {
        writes.push(payload);
        throw new Error("Quota exceeded");
      },
      get: (_, cb) => cb({}),
    },
    storageKey: STORAGE_KEY,
    themeStorageKey: THEME_STORAGE_KEY,
    normalizeSettings,
    migrateSettingsRecord,
    getTheme,
    onStorageError: (msg) => errors.push(msg),
  });

  const chosen = controller.saveTheme("theme999");
  assert.equal(chosen, "theme1");
  assert.equal(writes[0][THEME_STORAGE_KEY], "theme1");
  assert.equal(errors.length, 1);
  assert.match(errors[0], /Quota exceeded/);
});
