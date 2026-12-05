import { byUrl } from "./resonance-library.ts";
import { eligibleProgress } from "./resonance.ts";
import { validProgress, type Progress } from "./playback.ts";
export interface ImportedSignal {
  id: string;
  value: 2 | 4;
  at: number;
}
// Read a first-party account export in the browser. Drop all fields except eligible evidence.
export function previewExport(
  value: unknown,
  email: string,
  now = Date.now(),
): ImportedSignal[] {
  const data = value as {
    version?: number;
    user?: { email?: string };
    playback?: Progress[];
  };
  if (
    !data ||
    data.version !== 1 ||
    !email ||
    data.user?.email !== email ||
    !Array.isArray(data.playback)
  )
    throw Error("Choose a suni. diary export from your signed-in account.");
  const selected = new Map<string, ImportedSignal>();
  for (const p of data.playback.slice(0, 10000)) {
    if (!validProgress(p) || p.updated > now || p.updated <= 0) continue;
    const item = byUrl.get(p.item.url),
      level = eligibleProgress(item, p);
    if (!item || !level) continue;
    const old = selected.get(item.id);
    if (
      !old ||
      level > old.value ||
      (level === old.value && p.updated > old.at)
    )
      selected.set(item.id, {
        id: item.id,
        value: level === 4 ? 4 : 2,
        at: p.updated,
      });
  }
  return [...selected.values()];
}
