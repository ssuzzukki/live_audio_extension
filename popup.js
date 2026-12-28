(() => {
  const { DEFAULT_SETTINGS, STORAGE_KEY, SLIDERS, normalizeSettings, updateSliderFill } =
    window.LiveAudioSettings;
  const {
    THEME_STORAGE_KEY,
    THEMES,
    DEFAULT_THEME_ID,
    getTheme,
    applyTheme,
    loadThemeId,
    saveThemeId,
  } = window.LiveAudioThemes;

  let settings = { ...DEFAULT_SETTINGS };
  let themeId = DEFAULT_THEME_ID;
  let persistTimer = null;
  let hasPendingPersist = false;
  let lastSentSettingsJson = null;
  let isLoaded = false;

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

  function safeStorageSet(payload) {
    if (Object.prototype.hasOwnProperty.call(payload, STORAGE_KEY)) {
      lastSentSettingsJson = JSON.stringify(payload[STORAGE_KEY]);
    }
    try {
      chrome.storage.local.set(payload, () => {
        if (chrome.runtime?.lastError) {
          console.warn("[Like-a-Live] Storage save failed:", chrome.runtime.lastError.message);
        }
      });
    } catch {
      // Ignore context-invalidated errors.
    }
  }

  function clearPersistTimer() {
    if (persistTimer) {
      window.clearTimeout(persistTimer);
      persistTimer = null;
    }
    hasPendingPersist = false;
  }

  function flushPersist() {
    if (!hasPendingPersist) return;
    clearPersistTimer();
    safeStorageSet({ [STORAGE_KEY]: settings });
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
    if (!isLoaded) return;
    settings = normalizeSettings({ ...settings, ...partial });
    render();
    if (immediatePersist) {
      clearPersistTimer();
      safeStorageSet({ [STORAGE_KEY]: settings });
      return;
    }
    hasPendingPersist = true;
    if (persistTimer) {
      window.clearTimeout(persistTimer);
    }
    persistTimer = window.setTimeout(() => {
      persistTimer = null;
      hasPendingPersist = false;
      safeStorageSet({ [STORAGE_KEY]: settings });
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
    if (!isLoaded) return;
    themeId = saveThemeId(themeSelect.value);
    render();
  });

  window.addEventListener("pagehide", flushPersist);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      flushPersist();
    }
  });

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local") return;
    let shouldRender = false;
    if (changes[STORAGE_KEY]) {
      const nextSettings = normalizeSettings(changes[STORAGE_KEY].newValue);
      const nextJson = JSON.stringify(nextSettings);
      if (nextJson === lastSentSettingsJson) {
        lastSentSettingsJson = null;
      } else if (!hasPendingPersist) {
        settings = nextSettings;
        shouldRender = true;
      }
    }
    if (changes[THEME_STORAGE_KEY]) {
      themeId = getTheme(changes[THEME_STORAGE_KEY].newValue).id;
      shouldRender = true;
    }
    if (shouldRender) {
      render();
    }
  });

  Promise.all([
    new Promise((resolve) => {
      try {
        chrome.storage.local.get(STORAGE_KEY, (data) => {
          if (chrome.runtime?.lastError) {
            resolve({ ...DEFAULT_SETTINGS });
            return;
          }
          resolve(normalizeSettings(data?.[STORAGE_KEY]));
        });
      } catch {
        resolve({ ...DEFAULT_SETTINGS });
      }
    }),
    loadThemeId(),
  ]).then(([loadedSettings, loadedThemeId]) => {
    settings = loadedSettings;
    themeId = loadedThemeId;
    isLoaded = true;
    render();
  });
})();
