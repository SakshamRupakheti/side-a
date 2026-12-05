import rows from "./resonance-catalog.json" with { type: "json" };
import type { Candidate } from "./resonance.ts";
export const library: Candidate[] = rows;
export const byUrl = new Map(library.map((item) => [item.url, item]));
export const byId = new Map(library.map((item) => [item.id, item]));
