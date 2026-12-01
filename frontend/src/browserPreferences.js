const memory = new Map();

export function readPreference(key) {
  if (memory.has(key)) return memory.get(key);
  try { return localStorage.getItem(key); }
  catch { return null; }
}

export function writePreference(key, value) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
    memory.delete(key);
  } catch { memory.set(key, value); }
}

export function readTheme() {
  const value = readPreference("theme");
  return ["dark","light","system"].includes(value) ? value : "dark";
}

export function readCameraPreferences() {
  return {
    overlay: readPreference("attentionai.overlay") !== "false",
    saveHistory: readPreference("attentionai.saveHistory") !== "false",
  };
}

export function resolutionFor(width) {
  return Number.isFinite(width) && width >= 320 && width <= 1280 ? width : 640;
}
