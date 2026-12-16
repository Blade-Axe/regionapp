export type Done = Record<string, number>;

const STAMP = /^(\d{4}-\d\d-\d\d) (\d\d:\d\d:\d\d) ([+-])(\d\d)(\d\d)$/;

// The game writes "2026-11-24 12:00:00 +0000". Returns the time in ms, or 0.
function toMs(text: string): number {
	const m = STAMP.exec(text);
	if (!m) return 0;
	const ms = Date.parse(`${m[1]}T${m[2]}${m[3]}${m[4]}:${m[5]}`);
	return Number.isNaN(ms) ? 0 : ms;
}

// Reads the advancement file of one player.
// Returns the finished advancements: id -> time of the last criterion.
// Recipe advancements are skipped. The ids are sorted, so equal data gives equal text.
export function parseAdvancements(input: string | Record<string, unknown>): Done {
	let data: Record<string, unknown>;
	if (typeof input === "string") {
		try {
			data = JSON.parse(input) as Record<string, unknown>;
		} catch {
			return {};
		}
	} else if (typeof input === "object" && input !== null) {
		data = input;
	} else {
		return {};
	}

	const done: Done = {};
	for (const [rawId, entry] of Object.entries(data)) {
		const id = rawId.replace(/^minecraft:/, "");
		if (id.startsWith("recipes/") || !/^[a-z0-9_.:/-]{1,100}$/.test(id)) continue;
		if (typeof entry === "number" && Number.isFinite(entry) && entry >= 0) {
			done[id] = Math.floor(entry);
			continue;
		}
		if (typeof entry !== "object" || entry === null) continue;
		const { done: finished, criteria } = entry as {
			done?: boolean;
			criteria?: Record<string, unknown>;
		};
		if (finished !== true) continue;
		let latest = 0;
		for (const value of Object.values(criteria ?? {})) {
			if (typeof value === "string") latest = Math.max(latest, toMs(value));
		}
		done[id] = latest;
	}
	return Object.fromEntries(Object.entries(done).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
}