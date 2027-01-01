(() => {
  if (window.__liveAudioContentInitialized) return;
  window.__liveAudioContentInitialized = true;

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
  const { VideoLiveProcessor } = window.LiveAudioEngine;
  const {
    THEME_STORAGE_KEY,
    THEMES,
    DEFAULT_THEME_ID,
    getTheme,
    applyTheme,
    loadThemeId,
  } = window.LiveAudioThemes;
  const { createStorageSyncController, populateThemeSelect } = window.LiveAudioStorageSync;

  const SVG_NS = "http://www.w3.org/2000/svg";
  const processors = new WeakMap();
  const boundVideos = new WeakSet();
  let currentSettings = { ...DEFAULT_SETTINGS };
  let currentThemeId = DEFAULT_THEME_ID;
  let activeVideo = null;
  let popoverOpen = false;
  let observer = null;
  let observerTimer = null;

  const storageSync = createStorageSyncController({
    storageKey: STORAGE_KEY,
    schemaVersionKey: SCHEMA_VERSION_KEY,
    schemaVersion: SETTINGS_SCHEMA_VERSION,
    themeStorageKey: THEME_STORAGE_KEY,
    normalizeSettings,
    migrateSettingsRecord,
    getTheme,
    onExternalSettings: (nextSettings) => {
      currentSettings = nextSettings;
      applyToActiveVideo(false);
    },
    onExternalTheme: (nextThemeId) => {
      currentThemeId = nextThemeId;
    },
    onStorageError: (message) => {
      showStatusNotice(`設定の保存に失敗しました: ${message}`);
    },
  });

  function saveSettings(partial, immediatePersist = false, fromUserGesture = false) {
    currentSettings = normalizeSettings({ ...currentSettings, ...partial });
    applyToActiveVideo(fromUserGesture);
    syncUI();
    if (immediatePersist) {
      storageSync.persistNow(currentSettings);
    } else {
      storageSync.schedulePersist(currentSettings);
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

  function disposeProcessorFor(video) {
    if (!video) return;
    const oldProcessor = processors.get(video);
    if (oldProcessor) {
      oldProcessor.dispose();
      processors.delete(video);
    }
  }

  function isWatchLikePage() {
    const path = window.location.pathname;
    return path === "/watch" || path.startsWith("/live/");
  }

  function findPlayer() {
    return document.querySelector("#movie_player");
  }

  function findPlayerVideo() {
    const player = findPlayer();
    if (!player) return null;
    return player.querySelector("video.html5-main-video") || player.querySelector("video");
  }

  function getPlayerElement(selector) {
    return findPlayer()?.querySelector(selector) || null;
  }

  function applyToActiveVideo(fromUserGesture = false) {
    const video = findPlayerVideo();
    if (!video) return;

    if (activeVideo && activeVideo !== video) {
      disposeProcessorFor(activeVideo);
    }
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

  function showStatusNotice(message) {
    const notice = getPlayerElement(".yt-live-notice");
    if (!notice) return;
    notice.textContent = message;
    notice.hidden = false;
    setPopoverOpen(true);
  }

  function clearStatusNotice() {
    const notice = getPlayerElement(".yt-live-notice");
    if (!notice) return;
    notice.textContent = "";
    notice.hidden = true;
  }

  function toggleLiveFromUser() {
    clearStatusNotice();
    saveSettings({ enabled: !currentSettings.enabled }, true, true);
  }

  function createChevronIcon() {
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", "0 0 16 16");
    svg.setAttribute("width", "12");
    svg.setAttribute("height", "12");
    svg.setAttribute("fill", "none");
    svg.setAttribute("aria-hidden", "true");

    const path = document.createElementNS(SVG_NS, "path");
    path.setAttribute("d", "M4 9.5L8 5.5L12 9.5");
    path.setAttribute("stroke", "currentColor");
    path.setAttribute("stroke-width", "1.8");
    path.setAttribute("stroke-linecap", "round");
    path.setAttribute("stroke-linejoin", "round");

    svg.appendChild(path);
    return svg;
  }

  function createControlUI() {
    const wrap = document.createElement("div");
    wrap.className = "yt-live-control-wrap";

    const toggleBtn = document.createElement("button");
    toggleBtn.type = "button";
    toggleBtn.className = "yt-live-toggle-btn";
    toggleBtn.title = "ライブ会場音響 ON / OFF (Alt+L)";
    toggleBtn.setAttribute("aria-pressed", "false");

    const dot = document.createElement("span");
    dot.className = "yt-live-dot";
    dot.setAttribute("aria-hidden", "true");

    const label = document.createElement("span");
    label.className = "yt-live-label";
    label.textContent = "LIVE";

    toggleBtn.appendChild(dot);
    toggleBtn.appendChild(label);

    toggleBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      toggleLiveFromUser();
    });

    const panelBtn = document.createElement("button");
    panelBtn.type = "button";
    panelBtn.className = "yt-live-panel-btn";
    panelBtn.title = "ライブ音響を調整";
    panelBtn.setAttribute("aria-label", "ライブ音響を調整");
    panelBtn.setAttribute("aria-expanded", "false");
    panelBtn.appendChild(createChevronIcon());

    panelBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      setPopoverOpen(!popoverOpen);
    });

    wrap.appendChild(toggleBtn);
    wrap.appendChild(panelBtn);
    return wrap;
  }

  function createPopoverUI() {
    const popover = document.createElement("div");
    popover.className = "yt-live-popover";
    popover.hidden = true;

    // Prevent YouTube player shortcuts and click/fullscreen toggles while interacting with the panel.
    for (const evt of ["click", "dblclick", "mousedown", "pointerdown", "keydown"]) {
      popover.addEventListener(evt, (e) => e.stopPropagation());
    }

    const header = document.createElement("div");
    header.className = "yt-live-popover-header";

    const titleWrap = document.createElement("div");
    titleWrap.className = "yt-live-popover-title";

    const titleDot = document.createElement("span");
    titleDot.className = "yt-live-dot";
    titleDot.setAttribute("aria-hidden", "true");

    const titleText = document.createElement("span");
    titleText.textContent = "ライブ会場";

    titleWrap.appendChild(titleDot);
    titleWrap.appendChild(titleText);

    const statusPill = document.createElement("span");
    statusPill.className = "yt-live-status-pill";
    statusPill.textContent = "OFF";

    header.appendChild(titleWrap);
    header.appendChild(statusPill);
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
    populateThemeSelect(themeSelect, THEMES, currentThemeId);
    themeSelect.addEventListener("change", () => {
      clearStatusNotice();
      currentThemeId = storageSync.saveTheme(themeSelect.value);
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
    const popover = getPlayerElement(".yt-live-popover");
    const panelBtn = getPlayerElement(".yt-live-panel-btn");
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

    const toggleBtn = getPlayerElement(".yt-live-toggle-btn");
    if (toggleBtn) {
      toggleBtn.classList.toggle("is-active", enabled);
      toggleBtn.setAttribute("aria-pressed", String(enabled));
    }

    const wrap = getPlayerElement(".yt-live-control-wrap");
    if (wrap) {
      wrap.classList.toggle("is-active", enabled);
      applyTheme(wrap, currentThemeId);
    }

    const popover = getPlayerElement(".yt-live-popover");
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
          const isFocused = document.activeElement === input;
          if (!isFocused && Number(input.value) !== val) {
            input.value = String(val);
          }
          const displayedVal = isFocused ? Number(input.value) : val;
          updateSliderFill(input, def, displayedVal);
          if (valueEl) {
            valueEl.textContent = def.format(displayedVal);
          }
        } else if (valueEl) {
          valueEl.textContent = def.format(val);
        }
      }
    }
  }

  function ensureInjected() {
    const player = findPlayer();
    const rightControls = player?.querySelector(".ytp-right-controls");
    if (!player || !rightControls) return;

    const hasWrap = Boolean(rightControls.querySelector(".yt-live-control-wrap"));
    const hasPopover = Boolean(player.querySelector(".yt-live-popover"));
    const video = findPlayerVideo();

    // Early return avoids unnecessary DOM writes during heavy YouTube DOM mutations.
    if (hasWrap && hasPopover && video === activeVideo) return;

    if (!hasWrap) {
      rightControls.insertBefore(createControlUI(), rightControls.firstChild);
    }

    if (!hasPopover) {
      player.appendChild(createPopoverUI());
    }

    if (video && video !== activeVideo) {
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

  function updateObserverForRoute() {
    if (!observer) return;
    if (isWatchLikePage()) {
      observer.observe(document.documentElement, { childList: true, subtree: true });
      scheduleEnsureInjected();
    } else {
      observer.disconnect();
      if (observerTimer) {
        window.clearTimeout(observerTimer);
        observerTimer = null;
      }
    }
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
        if (e.repeat) return;
        if (isEditableTarget(e.target)) return;
        if (!findPlayerVideo()) return;
        e.preventDefault();
        toggleLiveFromUser();
      }
    });

    window.addEventListener("yt-navigate-finish", () => {
      setPopoverOpen(false);
      updateObserverForRoute();
    });

    window.addEventListener("pagehide", () => {
      storageSync.flush(currentSettings);
    });
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") {
        storageSync.flush(currentSettings);
      }
    });

    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (storageSync.handleStorageChanged(changes, areaName)) {
        syncUI();
      }
    });

    observer = new MutationObserver(() => {
      scheduleEnsureInjected();
    });
  }

  async function init() {
    [currentSettings, currentThemeId] = await Promise.all([
      storageSync.loadSettings(DEFAULT_SETTINGS),
      loadThemeId(),
    ]);
    bindGlobalListeners();
    updateObserverForRoute();
  }

  init();
})();
