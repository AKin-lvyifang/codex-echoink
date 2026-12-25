import type CodexForObsidianPlugin from "../../main";
import { LIFE_PROFILE_KEYS, normalizeLifeSettings, type LifeSettings } from "./settings";

const saving = new WeakMap<CodexForObsidianPlugin, Promise<void>>();

export function saveLifeSettings(plugin: CodexForObsidianPlugin, change: (current: LifeSettings) => LifeSettings, origin: "local" | "mirror" = "local"): Promise<void> {
  const next = (saving.get(plugin) ?? Promise.resolve()).then(async () => {
    const previous = plugin.settings.workbenchLife;
    const current = previous ?? normalizeLifeSettings();
    const candidate = change(current);
    if (candidate === current) return;
    const updated = { ...candidate, profileUpdatedAt: { ...candidate.profileUpdatedAt } };
    if (origin === "local") for (const key of LIFE_PROFILE_KEYS) {
      if (current[key] !== candidate[key]) updated.profileUpdatedAt[key] = Math.max(Date.now(), current.profileUpdatedAt[key] + 1);
    }
    plugin.settings.workbenchLife = updated;
    try { await plugin.persistPiNativeSettings(); }
    catch (error) {
      if (plugin.settings.workbenchLife === updated) plugin.settings.workbenchLife = previous;
      throw error;
    }
    plugin.life?.invalidate?.();
    plugin.notifyHomeSurfacesChanged();
    if (origin === "local") plugin.lifeDeviceMirror?.schedule();
  });
  saving.set(plugin, next.catch(() => {}));
  return next;
}
