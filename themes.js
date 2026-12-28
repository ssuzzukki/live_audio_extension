(() => {
  if (window.LiveAudioThemes) return;

  const THEME_STORAGE_KEY = "liveAudioTheme";

  // カラーテーマ一覧（primary = 現在の浅葱色エリア, accent = 現在のマゼンタエリア）
  // 追加するときはここに 1 行足すだけで自動でプルダウン＆CSS変数に反映されます。
  const THEMES = Object.freeze([
    {
      id: "theme1",
      label: "テーマ1",
      primary: "#00c2a5",
      primaryHover: "#10dbb9",
      primaryLight: "#69f5de",
      accent: "#d4145a",
    },
    // { id: "theme2", label: "テーマ2", primary: "#3b82f6", accent: "#f59e0b" },
  ]);

  const DEFAULT_THEME_ID = THEMES[0].id;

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

  function getTheme(themeId) {
    return THEMES.find((t) => t.id === themeId) || THEMES[0];
  }

  function applyTheme(element, themeId) {
    if (!element) return;
    const theme = getTheme(themeId);
    const primary = theme.primary;
    const primaryHover = theme.primaryHover || mixHex(primary, "#ffffff", 0.14);
    const primaryLight = theme.primaryLight || mixHex(primary, "#ffffff", 0.42);
    const accent = theme.accent;

    element.style.setProperty("--live-primary", primary);
    element.style.setProperty("--live-primary-rgb", toRgbString(primary));
    element.style.setProperty("--live-primary-hover", primaryHover);
    element.style.setProperty("--live-primary-light", primaryLight);
    element.style.setProperty("--live-accent", accent);
    element.style.setProperty("--live-accent-rgb", toRgbString(accent));
  }

  function loadThemeId() {
    return new Promise((resolve) => {
      chrome.storage.local.get(THEME_STORAGE_KEY, (data) => {
        resolve(getTheme(data?.[THEME_STORAGE_KEY]).id);
      });
    });
  }

  function saveThemeId(themeId) {
    const validId = getTheme(themeId).id;
    chrome.storage.local.set({ [THEME_STORAGE_KEY]: validId });
    return validId;
  }

  window.LiveAudioThemes = {
    THEME_STORAGE_KEY,
    THEMES,
    DEFAULT_THEME_ID,
    getTheme,
    applyTheme,
    loadThemeId,
    saveThemeId,
  };
})();
