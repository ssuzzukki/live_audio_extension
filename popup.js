(() => {
  const STORAGE_KEY = "liveAudioSettings";
  const DEFAULT_SETTINGS = Object.freeze({
    enabled: false,
    distance: 0.50,
    reverb: 0.40,
    width: 0.85,
    bass: 0.48,
    volume: 0.95,
  });

  const SLIDERS = [
    { key: "distance", label: "距離", min: 0, max: 1, step: 0.01, format: (v) => `${Math.round(v * 100)}%` },
    { key: "reverb", label: "残響", min: 0, max: 1, step: 0.01, format: (v) => `${Math.round(v * 100)}%` },
    { key: "width", label: "広がり", min: 0, max: 1, step: 0.01, format: (v) => `${Math.round(v * 100)}%` },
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
    { key: "volume", label: "音量", min: 0.2, max: 1.4, step: 0.01, format: (v) => `${Math.round(v * 100)}%` },
  ];

  function normalize(raw = {}) {
    const clamp = (value, min, max, fallback) => {
      const n = Number(value);
      return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
    };
    return {
      enabled: Boolean(raw.enabled),
      distance: clamp(raw.distance, 0, 1, DEFAULT_SETTINGS.distance),
      reverb: clamp(raw.reverb, 0, 1, DEFAULT_SETTINGS.reverb),
      width: clamp(raw.width, 0, 1, DEFAULT_SETTINGS.width),
      bass: clamp(raw.bass, 0, 1, DEFAULT_SETTINGS.bass),
      volume: clamp(raw.volume, 0.2, 1.4, DEFAULT_SETTINGS.volume),
    };
  }

  const { THEME_STORAGE_KEY, THEMES, DEFAULT_THEME_ID, getTheme, applyTheme, loadThemeId, saveThemeId } =
    window.LiveAudioThemes;

  let settings = { ...DEFAULT_SETTINGS };
  let themeId = DEFAULT_THEME_ID;
  let persistTimer = null;

  const toggleBtn = document.getElementById("toggle-btn");
  const slidersEl = document.getElementById("sliders");
  const themeSelect = document.getElementById("theme-select");
  const resetBtn = document.getElementById("reset-btn");

  for (const theme of THEMES) {
    const opt = document.createElement("option");
    opt.value = theme.id;
    opt.textContent = theme.label;
    themeSelect.appendChild(opt);
  }

  const inputs = new Map();
  const valueEls = new Map();

  function updateSliderFill(input, def, value) {
    const pct = ((value - def.min) / (def.max - def.min)) * 100;
    input.style.setProperty("--fill", `${Math.min(100, Math.max(0, pct))}%`);
  }

  for (const def of SLIDERS) {
    const row = document.createElement("label");
    row.className = "row";

    const meta = document.createElement("div");
    meta.className = "meta";

    const name = document.createElement("span");
    name.textContent = def.label;

    const val = document.createElement("span");
    val.className = "value";
    val.textContent = def.format(settings[def.key]);

    meta.appendChild(name);
    meta.appendChild(val);

    const input = document.createElement("input");
    input.type = "range";
    input.min = String(def.min);
    input.max = String(def.max);
    input.step = String(def.step);
    input.value = String(settings[def.key]);
    updateSliderFill(input, def, settings[def.key]);

    input.addEventListener("input", () => {
      const next = Number(input.value);
      val.textContent = def.format(next);
      updateSliderFill(input, def, next);
      save({ [def.key]: next }, false);
    });

    row.appendChild(meta);
    row.appendChild(input);
    slidersEl.appendChild(row);

    inputs.set(def.key, input);
    valueEls.set(def.key, val);
  }

  function render() {
    document.body.classList.toggle("is-active", settings.enabled);
    toggleBtn.textContent = settings.enabled ? "LIVE ON" : "LIVE OFF";
    applyTheme(document.documentElement, themeId);
    if (themeSelect.value !== themeId) {
      themeSelect.value = themeId;
    }

    for (const def of SLIDERS) {
      const input = inputs.get(def.key);
      const valEl = valueEls.get(def.key);
      const v = settings[def.key];
      if (input) {
        if (document.activeElement !== input) input.value = String(v);
        updateSliderFill(input, def, Number(input.value));
      }
      if (valEl) valEl.textContent = def.format(v);
    }
  }

  function save(partial, immediatePersist = true) {
    settings = normalize({ ...settings, ...partial });
    render();
    if (immediatePersist) {
      if (persistTimer) {
        window.clearTimeout(persistTimer);
        persistTimer = null;
      }
      chrome.storage.local.set({ [STORAGE_KEY]: settings });
      return;
    }
    if (persistTimer) {
      window.clearTimeout(persistTimer);
    }
    persistTimer = window.setTimeout(() => {
      persistTimer = null;
      chrome.storage.local.set({ [STORAGE_KEY]: settings });
    }, 80);
  }

  toggleBtn.addEventListener("click", () => {
    save({ enabled: !settings.enabled });
  });

  resetBtn.addEventListener("click", () => {
    save({
      distance: DEFAULT_SETTINGS.distance,
      reverb: DEFAULT_SETTINGS.reverb,
      width: DEFAULT_SETTINGS.width,
      bass: DEFAULT_SETTINGS.bass,
      volume: DEFAULT_SETTINGS.volume,
    });
  });

  themeSelect.addEventListener("change", () => {
    themeId = saveThemeId(themeSelect.value);
    render();
  });

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local") return;
    if (changes[STORAGE_KEY]) {
      settings = normalize(changes[STORAGE_KEY].newValue);
    }
    if (changes[THEME_STORAGE_KEY]) {
      themeId = getTheme(changes[THEME_STORAGE_KEY].newValue).id;
    }
    if (changes[STORAGE_KEY] || changes[THEME_STORAGE_KEY]) {
      render();
    }
  });

  Promise.all([
    new Promise((resolve) => {
      chrome.storage.local.get(STORAGE_KEY, (data) => {
        resolve(normalize(data?.[STORAGE_KEY]));
      });
    }),
    loadThemeId(),
  ]).then(([loadedSettings, loadedThemeId]) => {
    settings = loadedSettings;
    themeId = loadedThemeId;
    render();
  });
})();
