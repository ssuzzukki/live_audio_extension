(() => {
  const globalObj = typeof window !== "undefined" ? window : globalThis;
  if (globalObj.LiveAudioSettings && typeof module === "undefined") return;

  const STORAGE_KEY = "liveAudioSettings";
  const SCHEMA_VERSION_KEY = "liveAudioSchemaVersion";
  const SETTINGS_SCHEMA_VERSION = 1;

  const DEFAULT_SETTINGS = Object.freeze({
    enabled: false,
    distance: 0.50, // 0.0 (front) - 1.0 (back)
    reverb: 0.40,   // 0.0 - 1.0 (subtle, clean gymnasium tail)
    width: 0.85,    // 0.0 - 1.0 (wide enveloping space)
    bass: 0.48,     // 0.0 - 1.0 (-2 dB to +8 dB)
    volume: 0.95,   // 0.2 - 1.4
  });

  const SLIDERS = Object.freeze([
    {
      key: "distance",
      label: "距離",
      min: 0,
      max: 1,
      step: 0.01,
      format: (v) => `${Math.round(v * 100)}%`,
    },
    {
      key: "reverb",
      label: "残響",
      min: 0,
      max: 1,
      step: 0.01,
      format: (v) => `${Math.round(v * 100)}%`,
    },
    {
      key: "width",
      label: "広がり",
      min: 0,
      max: 1,
      step: 0.01,
      format: (v) => `${Math.round(v * 100)}%`,
    },
    {
      key: "bass",
      label: "低音",
      min: 0,
      max: 1,
      step: 0.01,
      format: (v) => {
        const db = -2 + v * 10;
        return `${db >= 0 ? "+" : ""}${db.toFixed(1)} dB`;
      },
    },
    {
      key: "volume",
      label: "音量",
      min: 0.2,
      max: 1.4,
      step: 0.01,
      format: (v) => `${Math.round(v * 100)}%`,
    },
  ]);

  function clamp(value, min, max, fallback) {
    if (value === null || value === undefined || value === "") return fallback;
    const num = Number(value);
    if (!Number.isFinite(num)) return fallback;
    return Math.min(max, Math.max(min, num));
  }

  function normalizeSettings(raw) {
    const src = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
    return {
      enabled: Boolean(src.enabled),
      distance: clamp(src.distance, 0, 1, DEFAULT_SETTINGS.distance),
      reverb: clamp(src.reverb, 0, 1, DEFAULT_SETTINGS.reverb),
      width: clamp(src.width, 0, 1, DEFAULT_SETTINGS.width),
      bass: clamp(src.bass, 0, 1, DEFAULT_SETTINGS.bass),
      volume: clamp(src.volume, 0.2, 1.4, DEFAULT_SETTINGS.volume),
    };
  }

  // Migrates stored settings safely and drops obsolete keys (e.g. legacy `pan`).
  function migrateSettingsRecord(raw) {
    const hadObsoleteKeys =
      Boolean(raw) &&
      typeof raw === "object" &&
      !Array.isArray(raw) &&
      Object.keys(raw).some((key) => !(key in DEFAULT_SETTINGS));
    return {
      schemaVersion: SETTINGS_SCHEMA_VERSION,
      settings: normalizeSettings(raw),
      migrated: hadObsoleteKeys,
    };
  }

  function updateSliderFill(input, def, value) {
    const span = def.max - def.min;
    const rawPct = span > 0 ? ((value - def.min) / span) * 100 : 0;
    const pct = Math.round(Math.min(100, Math.max(0, rawPct)) * 100) / 100;
    input.style.setProperty("--fill", `${pct}%`);
  }

  const api = {
    STORAGE_KEY,
    SCHEMA_VERSION_KEY,
    SETTINGS_SCHEMA_VERSION,
    DEFAULT_SETTINGS,
    SLIDERS,
    clamp,
    normalizeSettings,
    migrateSettingsRecord,
    updateSliderFill,
  };

  if (typeof window !== "undefined") {
    window.LiveAudioSettings = api;
  }
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})();
