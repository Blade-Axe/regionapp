export type Kind = "time" | "distance" | "tenths" | "count" | "date" | "score";
export type Groups = Record<string, Record<string, number>>;
export type Flat = Record<string, number>;
export type Meta = { key: string; label: string; group: string; kind: Kind; possible?: number };

const NAMES: Record<string, string> = {
	jump: "Jumps",
	drop: "Items dropped",
	deaths: "Deaths",
	mob_kills: "Mobs killed",
	player_kills: "Players killed",
	leave_game: "Times left the game",
	enchant_item: "Items enchanted",
	fish_caught: "Fish caught",
	target_hit: "Targets hit",
	play_record: "Music discs played",
};

const nameOf = (id: string) => {
	const text = (NAMES[id] ?? id).replace(/_/g, " ");
	return text.charAt(0).toUpperCase() + text.slice(1);
};

const TIME = [
	"play_time",
	"total_world_time",
	"sneak_time",
	"time_since_death",
	"time_since_rest",
];

const DISTANCE: [string, string][] = [
	["walk", "Walked"],
	["sprint", "Sprinted"],
	["crouch", "Crouched"],
	["swim", "Swum"],
	["walk_on_water", "Walked on water"],
	["walk_under_water", "Walked under water"],
	["fall", "Fallen"],
	["climb", "Climbed"],
	["fly", "Flown"],
	["aviate", "Flown with elytra"],
	["boat", "By boat"],
	["minecart", "By minecart"],
	["horse", "By horse"],
	["pig", "By pig"],
	["strider", "By strider"],
	["nautilus", "By nautilus"],
];

const COMBAT = ["deaths", "mob_kills", "player_kills"];

const DAMAGE = [
	"damage_dealt",
	"damage_dealt_absorbed",
	"damage_dealt_resisted",
	"damage_taken",
	"damage_blocked_by_shield",
	"damage_absorbed",
	"damage_resisted",
];

const ACTIVITY = [
	"jump",
	"drop",
	"leave_game",
	"animals_bred",
	"fish_caught",
	"talked_to_villager",
	"traded_with_villager",
	"target_hit",
	"sleep_in_bed",
	"raid_trigger",
	"raid_win",
	"bell_ring",
	"enchant_item",
	"play_noteblock",
	"tune_noteblock",
	"pot_flower",
	"eat_cake_slice",
	"play_record",
];

const STATIONS = [
	"open_chest",
	"open_enderchest",
	"open_barrel",
	"open_shulker_box",
	"trigger_trapped_chest",
	"inspect_dropper",
	"inspect_hopper",
	"inspect_dispenser",
	"fill_cauldron",
	"use_cauldron",
	"clean_armor",
	"clean_banner",
	"clean_shulker_box",
	"interact_with_furnace",
	"interact_with_blast_furnace",
	"interact_with_smoker",
	"interact_with_crafting_table",
	"interact_with_brewingstand",
	"interact_with_beacon",
	"interact_with_campfire",
	"interact_with_cartography_table",
	"interact_with_lectern",
	"interact_with_loom",
	"interact_with_stonecutter",
	"interact_with_anvil",
	"interact_with_grindstone",
	"interact_with_smithing_table",
];

const strip = (id: string) => id.replace(/^minecraft:/, "");
const cap = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

const CATEGORIES: Record<string, string> = {
	mined: "Mined",
	broken: "Broken",
	crafted: "Crafted",
	used: "Used",
	picked_up: "Picked up",
	dropped: "Dropped",
	killed: "Killed",
	killed_by: "Killed by",
};

const GROUPS: Record<string, string> = {
	mined: "Blocks mined",
	broken: "Items broken",
	crafted: "Items crafted",
	used: "Items used",
	picked_up: "Items picked up",
	dropped: "Items dropped",
	killed: "Mobs killed",
	killed_by: "Killed by mobs",
};

const TOTALS: [string, string][] = [
	["mined", "Blocks mined"],
	["crafted", "Items crafted"],
	["used", "Items used"],
	["broken", "Items broken"],
	["picked_up", "Items picked up"],
	["killed_by", "Times killed by mobs"],
];

const custom = (
	id: string,
	group: string,
	kind: Kind,
	label = nameOf(id),
): Meta => ({ key: `custom:${id}`, label, group, kind });

// One score statistic for each category that has a rank on the user page.
const RANKED: [string, string][] = [["custom", "General"], ...Object.entries(GROUPS)];

export const BUILTIN: Meta[] = [
	...TIME.map((id) => custom(id, "Time", "time")),
	{ key: "total:days", label: "In-game days played", group: "Time", kind: "count" },
	{ key: "total:afk_time", label: "AFK time", group: "Time", kind: "time" },
	{ key: "total:active_time", label: "Active time", group: "Time", kind: "time" },
	{ key: "total:last_seen", label: "Last seen", group: "Time", kind: "date" },
	{ key: "total:first_joined", label: "First joined", group: "Time", kind: "date" },
	{ key: "total:last_joined", label: "Last joined", group: "Time", kind: "date" },
	{ key: "total:distance", label: "Total distance", group: "Travel", kind: "distance" },
	...DISTANCE.map(([id, label]) =>
		custom(`${id}_one_cm`, "Travel", "distance", label),
	),
	...COMBAT.map((id) => custom(id, "Combat", "count")),
	...DAMAGE.map((id) => custom(id, "Combat", "tenths")),
	...ACTIVITY.map((id) => custom(id, "Activity", "count")),
	...STATIONS.map((id) => custom(id, "Containers and stations", "count")),
	...TOTALS.map(([id, label]): Meta => ({
		key: `total:${id}`,
		label,
		group: "Totals",
		kind: "count",
	})),
	{ key: "total:advancements", label: "Advancements", group: "Rankings", kind: "count" },
	...RANKED.map(([id, label]): Meta => ({
		key: `score:${id}`,
		label: `${label} stats`,
		group: "Rankings",
		kind: "score",
	})),
];

const BUILTIN_MAP = new Map(BUILTIN.map((m): [string, Meta] => [m.key, m]));

export const isBuiltin = (key: string) => BUILTIN_MAP.has(key);

export const isKey = (key: string) =>
	/^[a-z0-9_]+:[a-z0-9_.:/-]{1,100}$/i.test(key);

// The five columns that show before a visitor changes anything.
export const DEFAULT_COLUMNS = [
	"custom:play_time",
	"custom:deaths",
	"custom:mob_kills",
	"total:mined",
];

const kindOfCustom = (id: string): Kind => {
	if (id.endsWith("_one_cm")) return "distance";
	if (id.includes("time") || id === "play_one_minute") return "time";
	if (id.startsWith("damage_")) return "tenths";
	return "count";
};

export function describe(key: string): Meta {
	const known = BUILTIN_MAP.get(key);
	if (known) return known;

	const cut = key.indexOf(":");
	const category = key.slice(0, cut);
	const id = key.slice(cut + 1);

	if (category === "custom") {
		return { key, label: nameOf(id), group: "General", kind: kindOfCustom(id) };
	}
	return {
		key,
		label: `${CATEGORIES[category] ?? cap(category)}: ${cap(id.replace(/[_:]/g, " "))}`,
		group: GROUPS[category] ?? cap(category),
		kind: "count",
	};
}

// Finds the statistics that have all words of the query. An empty query gives the built-in list.
// The Worker and the page use the same function.
export function searchMetrics(
	keys: Iterable<string>,
	query: string,
	builtin = BUILTIN,
	limit = 100,
): Meta[] {
	const terms = query.toLowerCase().split(/\s+/).filter(Boolean).slice(0, 4);
	const matchesAll = (text: string) => terms.every((t) => text.includes(t));

	const found = builtin.filter((m) => matchesAll(`${m.key} ${m.label}`.toLowerCase()));
	if (terms.length === 0) return found;

	for (const key of keys) {
		if (found.length >= limit) break;
		if (matchesAll(key.toLowerCase())) found.push(describe(key));
	}
	return found.slice(0, limit);
}

// Turns the nested file of the game into one flat list. Keys look like
// "mined:diamond_ore" or "custom:play_time". Totals start with "total:".
const TOTAL_CATEGORIES = new Set(TOTALS.map(([c]) => c));

export function flatten(groups: Groups, afkTicks = 0): Flat {
	const flat: Flat = {};
	let totalDistance = 0;
	const categoryTotals: Record<string, number> = {};

	for (const [rawCategory, entries] of Object.entries(groups)) {
		const category = strip(rawCategory);
		const trackTotal = TOTAL_CATEGORIES.has(category);
		for (const [rawId, value] of Object.entries(entries)) {
			if (typeof value !== "number") continue;
			const id = strip(rawId);
			flat[`${category}:${id}`] = value;

			if (
				category === "custom" &&
				id.endsWith("_one_cm") &&
				!id.includes("fall") &&
				!id.includes("climb")
			) {
				totalDistance += value;
			}
			if (trackTotal) {
				categoryTotals[category] = (categoryTotals[category] ?? 0) + value;
			}
		}
	}

	if (flat["custom:play_time"] === undefined && flat["custom:play_one_minute"] !== undefined) {
		flat["custom:play_time"] = flat["custom:play_one_minute"];
	}

	flat["total:days"] = Math.floor((flat["custom:play_time"] ?? 0) / 24000);
	flat["total:distance"] = totalDistance;
	for (const [category] of TOTALS) {
		flat[`total:${category}`] = categoryTotals[category] ?? 0;
	}
	const played = flat["custom:play_time"] ?? 0;
	flat["total:afk_time"] = Math.min(Math.max(0, Math.floor(afkTicks)), played);
	flat["total:active_time"] = played - flat["total:afk_time"];
	return flat;
}

// The reverse of flatten. The player detail view uses it.
export function nest(flat: Flat): Groups {
	const groups: Groups = {};
	for (const [key, value] of Object.entries(flat)) {
		const cut = key.indexOf(":");
		const category = key.slice(0, cut);
		if (category === "total") continue;
		const group = groups[category] ?? (groups[category] = {});
		group[key.slice(cut + 1)] = value;
	}
	return groups;
}