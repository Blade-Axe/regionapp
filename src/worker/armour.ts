import { isId, normalizeId } from "./skins";

const SLOTS = ["head", "chest", "legs", "feet"] as const;
export type Slot = (typeof SLOTS)[number];
export type ArmourItem = {
	id: string;
	name: string;
	glint?: boolean;
	enchants?: { id: string; level: number }[];
	trim?: { pattern: string; material: string };
};
export type Armour = Partial<Record<Slot, ArmourItem>>;

const ID = /^[a-z0-9_]{1,64}$/;
type RawItem = {
	id?: unknown; name?: unknown; glint?: unknown;
	enchants?: { id?: unknown; level?: unknown }[];
	trim?: { pattern?: unknown; material?: unknown };
};

function parseItem(item: RawItem | undefined): ArmourItem | null {
	const id = String(item?.id ?? "");
	if (!ID.test(id)) return null;
	const enchants = (Array.isArray(item?.enchants) ? item.enchants : [])
		.slice(0, 20)
		.map((e) => ({ id: String(e?.id ?? ""), level: Math.floor(Number(e?.level)) }))
		.filter((e) => ID.test(e.id) && e.level >= 1 && e.level <= 255);
	const pattern = String(item?.trim?.pattern ?? "");
	const material = String(item?.trim?.material ?? "");
	return {
		id,
		name: String(item?.name ?? "").slice(0, 100),
		glint: item?.glint === true,
		...(enchants.length > 0 && { enchants }),
		...(ID.test(pattern) && ID.test(material) && { trim: { pattern, material } }),
	};
}

// Reads uuid -> slot -> item. Drops bad values.
export function parseArmour(raw: unknown): Record<string, Armour> {
	const out: Record<string, Armour> = {};
	if (typeof raw !== "object" || raw === null) return out;
	for (const [rawId, value] of Object.entries(raw).slice(0, 100)) {
		const uuid = normalizeId(rawId);
		if (!isId(uuid) || typeof value !== "object" || value === null) continue;
		const armour: Armour = {};
		for (const slot of SLOTS) {
			const item = parseItem((value as Record<string, RawItem | undefined>)[slot]);
            if (item) armour[slot] = item;
		}
		out[uuid] = armour;
	}
	return out;
}