(() => {
  if (window.LiveAudioSettings) return;

  const STORAGE_KEY = "liveAudioSettings";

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
    const num = Number(value);
    if (!Number.isFinite(num)) return fallback;
    return Math.min(max, Math.max(min, num));
  }

  function normalizeSettings(raw = {}) {
    return {
      enabled: Boolean(raw.enabled),
      distance: clamp(raw.distance, 0, 1, DEFAULT_SETTINGS.distance),
      reverb: clamp(raw.reverb, 0, 1, DEFAULT_SETTINGS.reverb),
      width: clamp(raw.width, 0, 1, DEFAULT_SETTINGS.width),
      bass: clamp(raw.bass, 0, 1, DEFAULT_SETTINGS.bass),
      volume: clamp(raw.volume, 0.2, 1.4, DEFAULT_SETTINGS.volume),
    };
  }

  function updateSliderFill(input, def, value) {
    const pct = ((value - def.min) / (def.max - def.min)) * 100;
    input.style.setProperty("--fill", `${Math.min(100, Math.max(0, pct))}%`);
  }

  window.LiveAudioSettings = {
    STORAGE_KEY,
    DEFAULT_SETTINGS,
    SLIDERS,
    clamp,
    normalizeSettings,
    updateSliderFill,
  };
})();
