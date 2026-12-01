import type { Settings } from "./types";
import { DEFAULT_OVERLAYS } from "./overlayDefaults";
import { sanitizeOptions } from "./options";

const KEY = "mirage-lab:settings:v1";

export function loadSettings(): Settings | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<Settings>;
    const overlays = { ...DEFAULT_OVERLAYS };
    if (parsed.overlays && typeof parsed.overlays === "object") {
      for (const key of Object.keys(overlays) as (keyof typeof overlays)[]) {
        const value = parsed.overlays[key];
        if (typeof value === "boolean") overlays[key] = value;
      }
    }
    return {
      storePreviews: parsed.storePreviews !== false,
      options: sanitizeOptions(parsed.options),
      overlays,
      cadence: typeof parsed.cadence === "number" ? Math.min(10, Math.max(1, Math.round(parsed.cadence))) : 3,
    };
  } catch {
    return null;
  }
}

export function saveSettings(settings: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    /* private mode or a full quota — settings just will not persist */
  }
}
