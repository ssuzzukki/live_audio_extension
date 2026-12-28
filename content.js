(() => {
  if (window.__liveAudioContentInitialized) return;
  window.__liveAudioContentInitialized = true;

  const { DEFAULT_SETTINGS, STORAGE_KEY, normalizeSettings, VideoLiveProcessor } =
    window.LiveAudioEngine;
  const { THEME_STORAGE_KEY, THEMES, DEFAULT_THEME_ID, getTheme, applyTheme, loadThemeId, saveThemeId } =
    window.LiveAudioThemes;

  const processors = new WeakMap();
  const boundVideos = new WeakSet();
  let currentSettings = { ...DEFAULT_SETTINGS };
  let currentThemeId = DEFAULT_THEME_ID;
  let activeVideo = null;
  let activeControlsWrap = null;
  let popoverOpen = false;
  let observerTimer = null;
  let persistTimer = null;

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

  function loadSettings() {
    return new Promise((resolve) => {
      chrome.storage.local.get(STORAGE_KEY, (data) => {
        resolve(normalizeSettings(data?.[STORAGE_KEY]));
      });
    });
  }

  function persistSettingsSoon() {
    if (persistTimer) {
      window.clearTimeout(persistTimer);
    }
    persistTimer = window.setTimeout(() => {
      persistTimer = null;
      chrome.storage.local.set({ [STORAGE_KEY]: currentSettings });
    }, 80);
  }

  function saveSettings(partial, immediatePersist = false) {
    currentSettings = normalizeSettings({ ...currentSettings, ...partial });
    applyToActiveVideo();
    syncUI();
    if (immediatePersist) {
      if (persistTimer) {
        window.clearTimeout(persistTimer);
        persistTimer = null;
      }
      chrome.storage.local.set({ [STORAGE_KEY]: currentSettings });
    } else {
      persistSettingsSoon();
    }
  }

  function bindVideoListeners(video) {
    if (boundVideos.has(video)) return;
    boundVideos.add(video);
    video.addEventListener("playing", () => {
      if (currentSettings.enabled) {
        const processor = getOrCreateProcessor(video);
        processor.applySettings(currentSettings);
        processor.resumeIfNeeded();
      }
    });
  }

  function getOrCreateProcessor(video) {
    let processor = processors.get(video);
    if (!processor) {
      processor = new VideoLiveProcessor(video, currentSettings);
      processor.onStateError = (message) => {
        showStatusNotice(message);
      };
      processors.set(video, processor);
    }
    return processor;
  }

  function applyToActiveVideo(fromUserGesture = false) {
    const video = findPlayerVideo();
    if (!video) return;

    activeVideo = video;
    bindVideoListeners(video);
    const existing = processors.get(video);

    // Avoid attaching AudioContext until LIVE is actually enabled (or already attached).
    if (!currentSettings.enabled && !existing) return;

    // On initial page load before any user click, wait for playback to start before attaching.
    if (!fromUserGesture && !existing && currentSettings.enabled && video.paused) {
      return;
    }

    const processor = getOrCreateProcessor(video);
    processor.applySettings(currentSettings);
    if (fromUserGesture && currentSettings.enabled) {
      processor.resumeIfNeeded();
    }
  }

  function findPlayer() {
    return document.querySelector("#movie_player");
  }

  function findPlayerVideo() {
    const player = findPlayer();
    if (!player) return null;
    return player.querySelector("video.html5-main-video") || player.querySelector("video");
  }

  function showStatusNotice(message) {
    const notice = document.querySelector(".yt-live-notice");
    if (!notice) return;
    notice.textContent = message;
    notice.hidden = false;
  }

  function clearStatusNotice() {
    const notice = document.querySelector(".yt-live-notice");
    if (!notice) return;
    notice.textContent = "";
    notice.hidden = true;
  }

  function createControlUI() {
    const wrap = document.createElement("div");
    wrap.className = "yt-live-control-wrap";

    const toggleBtn = document.createElement("button");
    toggleBtn.type = "button";
    toggleBtn.className = "yt-live-toggle-btn";
    toggleBtn.title = "ライブ会場音響 ON / OFF (Alt+L)";
    toggleBtn.setAttribute("aria-pressed", "false");
    toggleBtn.innerHTML = `
      <span class="yt-live-dot" aria-hidden="true"></span>
      <span class="yt-live-label">LIVE</span>
    `;

    toggleBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      clearStatusNotice();
      const nextEnabled = !currentSettings.enabled;
      currentSettings = normalizeSettings({ ...currentSettings, enabled: nextEnabled });
      applyToActiveVideo(true);
      syncUI();
      chrome.storage.local.set({ [STORAGE_KEY]: currentSettings });
    });

    const panelBtn = document.createElement("button");
    panelBtn.type = "button";
    panelBtn.className = "yt-live-panel-btn";
    panelBtn.title = "ライブ音響を調整";
    panelBtn.setAttribute("aria-label", "ライブ音響を調整");
    panelBtn.setAttribute("aria-expanded", "false");
    panelBtn.innerHTML = `
      <svg viewBox="0 0 16 16" width="12" height="12" fill="none" aria-hidden="true">
        <path d="M4 9.5L8 5.5L12 9.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>
    `;

    panelBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      setPopoverOpen(!popoverOpen);
    });

    wrap.appendChild(toggleBtn);
    wrap.appendChild(panelBtn);
    return wrap;
  }

  function updateSliderFill(input, def, value) {
    const pct = ((value - def.min) / (def.max - def.min)) * 100;
    input.style.setProperty("--fill", `${Math.min(100, Math.max(0, pct))}%`);
  }

  function createPopoverUI() {
    const popover = document.createElement("div");
    popover.className = "yt-live-popover";
    popover.hidden = true;

    // Prevent YouTube shortcuts (space/k/arrow/f) while tweaking sliders.
    popover.addEventListener("click", (e) => e.stopPropagation());
    popover.addEventListener("keydown", (e) => e.stopPropagation());

    const header = document.createElement("div");
    header.className = "yt-live-popover-header";
    header.innerHTML = `
      <div class="yt-live-popover-title">
        <span class="yt-live-dot" aria-hidden="true"></span>
        <span>ライブ会場</span>
      </div>
      <span class="yt-live-status-pill">OFF</span>
    `;
    popover.appendChild(header);

    const notice = document.createElement("p");
    notice.className = "yt-live-notice";
    notice.hidden = true;
    popover.appendChild(notice);

    const slidersWrap = document.createElement("div");
    slidersWrap.className = "yt-live-sliders";

    for (const def of SLIDERS) {
      const row = document.createElement("label");
      row.className = "yt-live-slider-row";

      const meta = document.createElement("div");
      meta.className = "yt-live-slider-meta";

      const name = document.createElement("span");
      name.textContent = def.label;

      const valueEl = document.createElement("span");
      valueEl.className = "yt-live-slider-value";
      valueEl.dataset.key = def.key;
      valueEl.textContent = def.format(currentSettings[def.key]);

      meta.appendChild(name);
      meta.appendChild(valueEl);

      const input = document.createElement("input");
      input.type = "range";
      input.className = "yt-live-range";
      input.min = String(def.min);
      input.max = String(def.max);
      input.step = String(def.step);
      input.value = String(currentSettings[def.key]);
      input.dataset.key = def.key;
      updateSliderFill(input, def, currentSettings[def.key]);

      input.addEventListener("input", () => {
        const val = Number(input.value);
        valueEl.textContent = def.format(val);
        updateSliderFill(input, def, val);
        saveSettings({ [def.key]: val });
      });

      row.appendChild(meta);
      row.appendChild(input);
      slidersWrap.appendChild(row);
    }

    popover.appendChild(slidersWrap);

    const footer = document.createElement("div");
    footer.className = "yt-live-popover-footer";

    const themeSelect = document.createElement("select");
    themeSelect.className = "yt-live-theme-select";
    themeSelect.title = "カラーテーマ切替";
    themeSelect.setAttribute("aria-label", "カラーテーマ");
    for (const theme of THEMES) {
      const opt = document.createElement("option");
      opt.value = theme.id;
      opt.textContent = theme.label;
      themeSelect.appendChild(opt);
    }
    themeSelect.value = currentThemeId;
    themeSelect.addEventListener("change", () => {
      currentThemeId = saveThemeId(themeSelect.value);
      syncUI();
    });

    const resetBtn = document.createElement("button");
    resetBtn.type = "button";
    resetBtn.className = "yt-live-reset-btn";
    resetBtn.title = "音響設定をリセット (Alt+L で ON/OFF)";
    resetBtn.textContent = "リセット";
    resetBtn.addEventListener("click", () => {
      clearStatusNotice();
      saveSettings(
        {
          distance: DEFAULT_SETTINGS.distance,
          reverb: DEFAULT_SETTINGS.reverb,
          width: DEFAULT_SETTINGS.width,
          bass: DEFAULT_SETTINGS.bass,
          volume: DEFAULT_SETTINGS.volume,
        },
        true
      );
    });

    footer.appendChild(themeSelect);
    footer.appendChild(resetBtn);
    popover.appendChild(footer);

    return popover;
  }

  function setPopoverOpen(open) {
    popoverOpen = Boolean(open);
    const popover = document.querySelector(".yt-live-popover");
    const panelBtn = document.querySelector(".yt-live-panel-btn");
    if (popover) {
      popover.hidden = !popoverOpen;
    }
    if (panelBtn) {
      panelBtn.setAttribute("aria-expanded", String(popoverOpen));
      panelBtn.classList.toggle("is-open", popoverOpen);
    }
  }

  function syncUI() {
    const enabled = currentSettings.enabled;

    const toggleBtn = document.querySelector(".yt-live-toggle-btn");
    if (toggleBtn) {
      toggleBtn.classList.toggle("is-active", enabled);
      toggleBtn.setAttribute("aria-pressed", String(enabled));
    }

    const wrap = document.querySelector(".yt-live-control-wrap");
    if (wrap) {
      wrap.classList.toggle("is-active", enabled);
      applyTheme(wrap, currentThemeId);
    }

    const popover = document.querySelector(".yt-live-popover");
    if (popover) {
      popover.classList.toggle("is-active", enabled);
      applyTheme(popover, currentThemeId);
      const pill = popover.querySelector(".yt-live-status-pill");
      if (pill) {
        pill.textContent = enabled ? "ON" : "OFF";
      }

      const themeSelect = popover.querySelector(".yt-live-theme-select");
      if (themeSelect && themeSelect.value !== currentThemeId) {
        themeSelect.value = currentThemeId;
      }

      for (const def of SLIDERS) {
        const input = popover.querySelector(`input.yt-live-range[data-key="${def.key}"]`);
        const valueEl = popover.querySelector(`.yt-live-slider-value[data-key="${def.key}"]`);
        const val = currentSettings[def.key];
        if (input) {
          if (document.activeElement !== input && Number(input.value) !== val) {
            input.value = String(val);
          }
          updateSliderFill(input, def, Number(input.value));
        }
        if (valueEl) {
          valueEl.textContent = def.format(val);
        }
      }
    }
  }

  function ensureInjected() {
    const player = findPlayer();
    const rightControls = player?.querySelector(".ytp-right-controls");
    if (!player || !rightControls) return;

    if (!rightControls.querySelector(".yt-live-control-wrap")) {
      activeControlsWrap = createControlUI();
      rightControls.insertBefore(activeControlsWrap, rightControls.firstChild);
    }

    if (!player.querySelector(".yt-live-popover")) {
      const popover = createPopoverUI();
      player.appendChild(popover);
    }

    const video = findPlayerVideo();
    if (video && video !== activeVideo) {
      activeVideo = video;
      applyToActiveVideo(false);
    }

    syncUI();
  }

  function scheduleEnsureInjected() {
    if (observerTimer) return;
    observerTimer = window.setTimeout(() => {
      observerTimer = null;
      ensureInjected();
    }, 200);
  }

  function isEditableTarget(target) {
    if (!target || !(target instanceof Element)) return false;
    const tag = target.tagName;
    return (
      tag === "INPUT" ||
      tag === "TEXTAREA" ||
      tag === "SELECT" ||
      target.isContentEditable
    );
  }

  function bindGlobalListeners() {
    document.addEventListener("click", (e) => {
      if (!popoverOpen) return;
      const target = e.target;
      if (target instanceof Element) {
        if (target.closest(".yt-live-popover") || target.closest(".yt-live-control-wrap")) {
          return;
        }
      }
      setPopoverOpen(false);
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && popoverOpen) {
        setPopoverOpen(false);
        return;
      }

      if (e.altKey && !e.ctrlKey && !e.metaKey && e.code === "KeyL") {
        if (isEditableTarget(e.target)) return;
        if (!findPlayerVideo()) return;
        e.preventDefault();
        clearStatusNotice();
        currentSettings = normalizeSettings({
          ...currentSettings,
          enabled: !currentSettings.enabled,
        });
        applyToActiveVideo(true);
        syncUI();
        chrome.storage.local.set({ [STORAGE_KEY]: currentSettings });
      }
    });

    window.addEventListener("yt-navigate-finish", () => {
      setPopoverOpen(false);
      scheduleEnsureInjected();
    });

    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName !== "local") return;
      if (changes[STORAGE_KEY]) {
        currentSettings = normalizeSettings(changes[STORAGE_KEY].newValue);
        applyToActiveVideo(false);
      }
      if (changes[THEME_STORAGE_KEY]) {
        currentThemeId = getTheme(changes[THEME_STORAGE_KEY].newValue).id;
      }
      if (changes[STORAGE_KEY] || changes[THEME_STORAGE_KEY]) {
        syncUI();
      }
    });

    const observer = new MutationObserver(() => {
      scheduleEnsureInjected();
    });
    observer.observe(document.documentElement, { childList: true, subtree: true });
  }

  async function init() {
    [currentSettings, currentThemeId] = await Promise.all([
      loadSettings(),
      loadThemeId(),
    ]);
    bindGlobalListeners();
    ensureInjected();
  }

  init();
})();
