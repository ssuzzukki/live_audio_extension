(() => {
  const globalObj = typeof window !== "undefined" ? window : globalThis;
  if (globalObj.LiveAudioThemes && typeof module === "undefined") return;

  const THEME_STORAGE_KEY = "liveAudioTheme";

  // カラーテーマ一覧（primary = ボタン・ランプ・枠・つまみ, accent = スライダー塗り・ホバー）
  // 任意で primaryHover / primaryLight / primaryText / accentGradient を指定できます。
  const THEMES = Object.freeze([
    {
      id: "theme1",
      label: "テーマ1",
      primary: "#00c2a5",
      primaryHover: "#10dbb9",
      primaryLight: "#69f5de",
      primaryText: "#ffffff",
      accent: "#d4145a",
    },
    { id: "theme2", label: "テーマ2", primary: "#eab308", primaryText: "#ffffff", accent: "#f5f5f5" },
    { id: "theme3", label: "テーマ3", primary: "#f97316", primaryText: "#ffffff", accent: "#facc15" },
    {
      id: "theme4",
      label: "テーマ4",
      primary: "#ec4899",
      accent: "#c9a24b",
      accentGradient:
        "linear-gradient(90deg, #9a7426 0%, #c9a24b 32%, #dfc06c 52%, #b08834 76%, #cca652 100%)",
    },
    { id: "theme5", label: "テーマ5", primary: "#ef233c", accent: "#a82032" },
    { id: "theme6", label: "テーマ6", primary: "#2563eb", accent: "#facc15" },
  ]);

  const DEFAULT_THEME_ID = THEMES[0].id;
  const SAFE_GRADIENT_PATTERN = /^linear-gradient\([\d\s,#a-fA-F%deg.()+-]+\)$/;

  function isContextInvalidatedError(err) {
    const msg = String(err?.message || err || "");
    return msg.includes("Extension context invalidated");
  }

  function isSafeCssGradient(value) {
    if (typeof value !== "string") return false;
    const trimmed = value.trim();
    if (!SAFE_GRADIENT_PATTERN.test(trimmed)) return false;
    const lower = trimmed.toLowerCase();
    return !lower.includes("url(") && !lower.includes("expression(");
  }

  function parseHex(hex) {
    const clean = String(hex || "").trim().replace(/^#/, "");
    const full =
      clean.length === 3
        ? clean
            .split("")
            .map((c) => c + c)
            .join("")
        : clean;
    if (!/^[0-9a-fA-F]{6}$/.test(full)) {
      return [0, 194, 165];
    }
    return [
      parseInt(full.slice(0, 2), 16),
      parseInt(full.slice(2, 4), 16),
      parseInt(full.slice(4, 6), 16),
    ];
  }

  function mixHex(hex, targetHex, ratio) {
    const [r1, g1, b1] = parseHex(hex);
    const [r2, g2, b2] = parseHex(targetHex);
    const r = Math.round(r1 + (r2 - r1) * ratio);
    const g = Math.round(g1 + (g2 - g1) * ratio);
    const b = Math.round(b1 + (b2 - b1) * ratio);
    return `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
  }

  function toRgbString(hex) {
    return parseHex(hex).join(", ");
  }

  function relativeLuminance(hex) {
    const [r, g, b] = parseHex(hex).map((v) => {
      const c = v / 255;
      return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }

  function pickReadableTextColor(bgHex) {
    const lum = relativeLuminance(bgHex);
    const contrastWithWhite = 1.05 / (lum + 0.05);
    return contrastWithWhite >= 3.0 ? "#ffffff" : "#111827";
  }

  function getTheme(themeId) {
    return THEMES.find((t) => t.id === themeId) || THEMES[0];
  }

  function applyTheme(element, themeId) {
    if (!element) return;
    const theme = getTheme(themeId);
    const primary = theme.primary;
    const primaryHover = theme.primaryHover || mixHex(primary, "#ffffff", 0.14);
    const primaryLight = theme.primaryLight || mixHex(primary, "#ffffff", 0.42);
    const primaryText = theme.primaryText || pickReadableTextColor(primary);
    const accent = theme.accent;

    element.style.setProperty("--live-primary", primary);
    element.style.setProperty("--live-primary-rgb", toRgbString(primary));
    element.style.setProperty("--live-primary-hover", primaryHover);
    element.style.setProperty("--live-primary-light", primaryLight);
    element.style.setProperty("--live-primary-text", primaryText);
    element.style.setProperty("--live-accent", accent);
    element.style.setProperty("--live-accent-rgb", toRgbString(accent));
    if (theme.accentGradient && isSafeCssGradient(theme.accentGradient)) {
      element.style.setProperty("--live-accent-gradient", theme.accentGradient);
    } else {
      element.style.removeProperty("--live-accent-gradient");
    }
  }

  function loadThemeId() {
    return new Promise((resolve) => {
      try {
        chrome.storage.local.get(THEME_STORAGE_KEY, (data) => {
          if (chrome.runtime?.lastError) {
            console.warn("[Like-a-Live] Theme load failed:", chrome.runtime.lastError.message);
            resolve(DEFAULT_THEME_ID);
            return;
          }
          resolve(getTheme(data?.[THEME_STORAGE_KEY]).id);
        });
      } catch (err) {
        if (!isContextInvalidatedError(err)) {
          console.warn("[Like-a-Live] Theme load threw:", err);
        }
        resolve(DEFAULT_THEME_ID);
      }
    });
  }

  function saveThemeId(themeId, onError) {
    const validId = getTheme(themeId).id;
    try {
      chrome.storage.local.set({ [THEME_STORAGE_KEY]: validId }, () => {
        if (chrome.runtime?.lastError) {
          console.warn("[Like-a-Live] Theme save failed:", chrome.runtime.lastError.message);
          onError?.(chrome.runtime.lastError.message);
        }
      });
    } catch (err) {
      if (!isContextInvalidatedError(err)) {
        console.warn("[Like-a-Live] Theme save threw:", err);
        onError?.(String(err?.message || err));
      }
    }
    return validId;
  }

  const api = {
    THEME_STORAGE_KEY,
    THEMES,
    DEFAULT_THEME_ID,
    isSafeCssGradient,
    parseHex,
    mixHex,
    relativeLuminance,
    pickReadableTextColor,
    getTheme,
    applyTheme,
    loadThemeId,
    saveThemeId,
  };

  if (typeof window !== "undefined") {
    window.LiveAudioThemes = api;
  }
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})();
