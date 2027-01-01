(() => {
  const {
    DEFAULT_SETTINGS,
    STORAGE_KEY,
    SCHEMA_VERSION_KEY,
    SETTINGS_SCHEMA_VERSION,
    SLIDERS,
    normalizeSettings,
    migrateSettingsRecord,
    updateSliderFill,
  } = window.LiveAudioSettings;
  const {
    THEME_STORAGE_KEY,
    THEMES,
    DEFAULT_THEME_ID,
    getTheme,
    applyTheme,
    loadThemeId,
  } = window.LiveAudioThemes;
  const { createStorageSyncController, populateThemeSelect } = window.LiveAudioStorageSync;

  let settings = { ...DEFAULT_SETTINGS };
  let themeId = DEFAULT_THEME_ID;
  let isLoaded = false;

  const toggleBtn = document.getElementById("toggle-btn");
  const slidersEl = document.getElementById("sliders");
  const themeSelect = document.getElementById("theme-select");
  const resetBtn = document.getElementById("reset-btn");

  populateThemeSelect(themeSelect, THEMES, themeId);

  const inputs = new Map();
  const valueEls = new Map();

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
      if (!isLoaded) return;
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

  const storageSync = createStorageSyncController({
    storageKey: STORAGE_KEY,
    schemaVersionKey: SCHEMA_VERSION_KEY,
    schemaVersion: SETTINGS_SCHEMA_VERSION,
    themeStorageKey: THEME_STORAGE_KEY,
    normalizeSettings,
    migrateSettingsRecord,
    getTheme,
    onExternalSettings: (nextSettings) => {
      settings = nextSettings;
    },
    onExternalTheme: (nextThemeId) => {
      themeId = nextThemeId;
    },
  });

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
        const isFocused = document.activeElement === input;
        if (!isFocused) input.value = String(v);
        const displayedVal = isFocused ? Number(input.value) : v;
        updateSliderFill(input, def, displayedVal);
        if (valEl) valEl.textContent = def.format(displayedVal);
      } else if (valEl) {
        valEl.textContent = def.format(v);
      }
    }
  }

  function save(partial, immediatePersist = true) {
    if (!isLoaded) return;
    settings = normalizeSettings({ ...settings, ...partial });
    render();
    if (immediatePersist) {
      storageSync.persistNow(settings);
    } else {
      storageSync.schedulePersist(settings);
    }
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
    if (!isLoaded) return;
    themeId = storageSync.saveTheme(themeSelect.value);
    render();
  });

  window.addEventListener("pagehide", () => {
    storageSync.flush(settings);
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      storageSync.flush(settings);
    }
  });

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (storageSync.handleStorageChanged(changes, areaName)) {
      render();
    }
  });

  Promise.all([storageSync.loadSettings(DEFAULT_SETTINGS), loadThemeId()]).then(
    ([loadedSettings, loadedThemeId]) => {
      settings = loadedSettings;
      themeId = loadedThemeId;
      isLoaded = true;
      render();
    }
  );
})();
