import { isId, normalizeId } from "./skins";

const SLOTS = ["head", "chest", "legs", "feet"] as const;
export type Slot = (typeof SLOTS)[number];
export type Armour = Partial<Record<Slot, { id: string; name: string; glint?: boolean }>>;

// Reads uuid -> slot -> item. Drops bad values.
export function parseArmour(raw: unknown): Record<string, Armour> {
	const out: Record<string, Armour> = {};
	if (typeof raw !== "object" || raw === null) return out;
	for (const [rawId, value] of Object.entries(raw).slice(0, 100)) {
		const uuid = normalizeId(rawId);
		if (!isId(uuid) || typeof value !== "object" || value === null) continue;
		const armour: Armour = {};
		for (const slot of SLOTS) {
			const item = (value as Record<string, { id?: unknown; name?: unknown; glint?: unknown } | undefined>)[slot];
			const id = String(item?.id ?? "");
			if (!/^[a-z0-9_]{1,64}$/.test(id)) continue;
			armour[slot] = { id, name: String(item?.name ?? "").slice(0, 100), glint: item?.glint === true };
		}
		out[uuid] = armour;
	}
	return out;
}