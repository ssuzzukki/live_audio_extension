(() => {
  const globalObj = typeof window !== "undefined" ? window : globalThis;
  if (globalObj.LiveAudioStorageSync && typeof module === "undefined") return;

  const MAX_RECENT_ECHOES = 8;

  function isContextInvalidatedError(err) {
    const msg = String(err?.message || err || "");
    return msg.includes("Extension context invalidated");
  }

  function getDefaultStorage() {
    if (typeof chrome !== "undefined" && chrome?.storage?.local) {
      return chrome.storage.local;
    }
    return null;
  }

  function createStorageSyncController({
    storage = getDefaultStorage(),
    storageKey,
    schemaVersionKey = null,
    schemaVersion = null,
    themeStorageKey,
    normalizeSettings,
    migrateSettingsRecord,
    getTheme,
    onExternalSettings,
    onExternalTheme,
    onStorageError,
    debounceMs = 80,
    setTimeoutFn = (fn, ms) => setTimeout(fn, ms),
    clearTimeoutFn = (id) => clearTimeout(id),
  }) {
    let persistTimer = null;
    let hasPendingPersist = false;
    let latestPendingSettings = null;
    const recentSentJsons = [];

    function recordSentSettings(value) {
      const json = JSON.stringify(value);
      recentSentJsons.push(json);
      if (recentSentJsons.length > MAX_RECENT_ECHOES) {
        recentSentJsons.shift();
      }
    }

    function consumeSentEcho(json) {
      const idx = recentSentJsons.indexOf(json);
      if (idx === -1) return false;
      recentSentJsons.splice(idx, 1);
      return true;
    }

    function safeSet(payload) {
      if (!storage) return false;
      if (Object.prototype.hasOwnProperty.call(payload, storageKey)) {
        recordSentSettings(payload[storageKey]);
      }
      try {
        storage.set(payload, () => {
          const runtimeErr =
            typeof chrome !== "undefined" ? chrome.runtime?.lastError : null;
          if (runtimeErr) {
            console.warn("[Like-a-Live] Storage save failed:", runtimeErr.message);
            onStorageError?.(runtimeErr.message);
          }
        });
        return true;
      } catch (err) {
        if (!isContextInvalidatedError(err)) {
          console.warn("[Like-a-Live] Storage save threw:", err);
          onStorageError?.(String(err?.message || err));
        }
        return false;
      }
    }

    function loadSettings(fallback) {
      return new Promise((resolve) => {
        if (!storage) {
          resolve(normalizeSettings(fallback));
          return;
        }
        const keys = schemaVersionKey ? [storageKey, schemaVersionKey] : storageKey;
        try {
          storage.get(keys, (data) => {
            const runtimeErr =
              typeof chrome !== "undefined" ? chrome.runtime?.lastError : null;
            if (runtimeErr) {
              console.warn("[Like-a-Live] Storage load failed:", runtimeErr.message);
              resolve(normalizeSettings(fallback));
              return;
            }
            const raw = data?.[storageKey];
            const storedVersion = schemaVersionKey ? data?.[schemaVersionKey] : schemaVersion;
            const needsVersionWrite =
              Boolean(schemaVersionKey) &&
              schemaVersion !== null &&
              storedVersion !== schemaVersion;

            if (typeof migrateSettingsRecord === "function") {
              const result = migrateSettingsRecord(raw);
              if (result.migrated || needsVersionWrite) {
                const payload = { [storageKey]: result.settings };
                if (schemaVersionKey && schemaVersion !== null) {
                  payload[schemaVersionKey] = schemaVersion;
                }
                safeSet(payload);
              }
              resolve(result.settings);
              return;
            }
            const normalized = normalizeSettings(raw);
            if (needsVersionWrite) {
              safeSet({ [storageKey]: normalized, [schemaVersionKey]: schemaVersion });
            }
            resolve(normalized);
          });
        } catch (err) {
          if (!isContextInvalidatedError(err)) {
            console.warn("[Like-a-Live] Storage load threw:", err);
          }
          resolve(normalizeSettings(fallback));
        }
      });
    }

    function saveTheme(themeId) {
      const validId = getTheme(themeId).id;
      if (themeStorageKey) {
        safeSet({ [themeStorageKey]: validId });
      }
      return validId;
    }

    function clearTimer() {
      if (persistTimer !== null) {
        clearTimeoutFn(persistTimer);
        persistTimer = null;
      }
      hasPendingPersist = false;
      latestPendingSettings = null;
    }

    function persistNow(settings) {
      clearTimer();
      return safeSet({ [storageKey]: normalizeSettings(settings) });
    }

    function schedulePersist(settings) {
      hasPendingPersist = true;
      latestPendingSettings = normalizeSettings(settings);
      if (persistTimer !== null) {
        clearTimeoutFn(persistTimer);
      }
      persistTimer = setTimeoutFn(() => {
        const snapshot = latestPendingSettings;
        persistTimer = null;
        hasPendingPersist = false;
        latestPendingSettings = null;
        if (snapshot) {
          safeSet({ [storageKey]: snapshot });
        }
      }, debounceMs);
    }

    function flush(fallbackSettings) {
      if (!hasPendingPersist) return false;
      const snapshot = latestPendingSettings || normalizeSettings(fallbackSettings);
      clearTimer();
      return safeSet({ [storageKey]: snapshot });
    }

    function handleStorageChanged(changes, areaName) {
      if (areaName !== "local" || !changes) return false;
      let changed = false;

      if (changes[storageKey]) {
        const nextSettings = normalizeSettings(changes[storageKey].newValue);
        const nextJson = JSON.stringify(nextSettings);
        if (consumeSentEcho(nextJson)) {
          // Ignore echoes of writes originating from this same controller.
        } else if (!hasPendingPersist) {
          onExternalSettings?.(nextSettings);
          changed = true;
        }
      }

      if (themeStorageKey && changes[themeStorageKey]) {
        const nextThemeId = getTheme(changes[themeStorageKey].newValue).id;
        onExternalTheme?.(nextThemeId);
        changed = true;
      }

      return changed;
    }

    return {
      loadSettings,
      safeSet,
      saveTheme,
      persistNow,
      schedulePersist,
      flush,
      clearTimer,
      handleStorageChanged,
      getPendingState: () => hasPendingPersist,
    };
  }

  function populateThemeSelect(selectEl, themes, selectedId) {
    selectEl.textContent = "";
    for (const theme of themes) {
      const opt = document.createElement("option");
      opt.value = theme.id;
      opt.textContent = theme.label;
      selectEl.appendChild(opt);
    }
    selectEl.value = selectedId;
  }

  const api = {
    MAX_RECENT_ECHOES,
    isContextInvalidatedError,
    createStorageSyncController,
    populateThemeSelect,
  };

  if (typeof window !== "undefined") {
    window.LiveAudioStorageSync = api;
  }
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})();
