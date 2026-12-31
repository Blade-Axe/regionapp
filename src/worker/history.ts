import type { Flat } from "./metrics";

// The rules for the daily history, the activity feed, and the online time of the server.
// The Durable Object (mc-status.ts) stores the data. The pages use the types and the keys.

const DAY_MS = 86_400_000;
// The number of a day since 1 January 1970, in UTC.
export const dayOf = (ms: number) => Math.floor(ms / DAY_MS);
export const dayStart = (day: number) => day * DAY_MS;

// The statistics that the history keeps. A row stores the values in this order.
// Add a new key at the end only. Then the old rows stay correct.
export const HISTORY_KEYS = [
	"custom:play_time",
	"total:active_time",
	"custom:deaths",
	"custom:mob_kills",
	"total:mined",
	"total:crafted",
	"total:distance",
	"total:advancements",
] as const;
export type HistoryKey = (typeof HISTORY_KEYS)[number];

// Data from before the AFK tracking has no active time. All play time counts as active then.
export const activeTime = (flat: Flat) => flat["total:active_time"] ?? flat["custom:play_time"] ?? 0;

export function historyRow(flat: Flat, advancements: number): number[] {
	return HISTORY_KEYS.map((key) => {
		if (key === "total:advancements") return advancements;
		if (key === "total:active_time") return activeTime(flat);
		return flat[key] ?? 0;
	});
}

export type HistoryAnswer = {
	since: number; // when the site started to keep the history
	// The totals at the end of the day, oldest day first. The order of the values is the one of
	// HISTORY_KEYS. The answer for one statistic ("?stat=") has only one value.
	rows: [day: number, values: number[]][];
};

// All statistics that changed, each with its change. A day changes only a small part of them.
export function gainsBetween(before: Flat, after: Flat): Flat {
	const gains: Flat = {};
	const isNewPlayer = Object.keys(before).length === 0;
	for (const [key, value] of Object.entries(after)) {
		// Old data can miss a total. Then the old value is not known.
		if (before[key] === undefined && key.startsWith("total:") && !isNewPlayer) continue;
		const gain = value - (before[key] ?? 0);
		if (gain !== 0) gains[key] = gain;
	}
	return gains;
}

export type FeedEvent = { at: number; uuid: string; name: string } & (
	| { type: "join"; end?: number } // "end" is there after the player left
	| { type: "new" }
	| { type: "advancement"; id: string }
	| { type: "milestone"; key: string; value: number }
);

export const FEED_SIZE = 100;
// A player who comes back within this time continues the same visit.
const SAME_VISIT_MS = 10 * 60_000;

// Changes the list. "joined" and "left" are the changes of the player list of the server.
export function updateVisits(
	feed: FeedEvent[],
	joined: { uuid: string; name: string }[],
	left: string[],
	at: number,
	serverWasOnline: boolean,
): boolean {
	let changed = false;
	const lastVisit = (uuid: string) =>
		feed.filter((e) => e.type === "join" && e.uuid === uuid).pop() as
			| Extract<FeedEvent, { type: "join" }>
			| undefined;

	for (const uuid of left) {
		const visit = lastVisit(uuid);
		if (visit && visit.end === undefined) {
			visit.end = Math.max(at, visit.at);
			changed = true;
		}
	}
	for (const { uuid, name } of joined) {
		const visit = lastVisit(uuid);
		if (visit?.end !== undefined && at - visit.end < SAME_VISIT_MS) {
			delete visit.end;
			changed = true;
		} else if (serverWasOnline) {
			feed.push({ type: "join", at, uuid, name });
			changed = true;
		}
	}
	return changed;
}

// A milestone is 1, 1.5, 2, 3, 4, 5, or 7.5 times a power of ten. "unit" is the size of one hour,
// one kilometre, or one block in the statistics of the game. "min" is the first milestone.
const STEPS = [1, 1.5, 2, 3, 4, 5, 7.5];
const MILESTONES = [
	{ key: "custom:play_time", unit: 72_000, min: 10 },
	{ key: "custom:deaths", unit: 1, min: 100 },
	{ key: "custom:mob_kills", unit: 1, min: 1_000 },
	{ key: "total:mined", unit: 1, min: 10_000 },
	{ key: "total:crafted", unit: 1, min: 10_000 },
	{ key: "total:distance", unit: 100_000, min: 100 },
];

function lastMilestone(value: number, min: number): number {
	if (value < min) return 0;
	const power = 10 ** Math.floor(Math.log10(value));
	return power * (STEPS.filter((step) => step * power <= value).pop() ?? 1);
}

// The milestones that a player passed between two versions of the statistics.
export function passedMilestones(before: Flat, after: Flat): { key: string; value: number }[] {
	return MILESTONES.flatMap(({ key, unit, min }) => {
		// Old data can miss a total. Then the old value is not known.
		if (key.startsWith("total:") && before[key] === undefined) return [];
		const value = lastMilestone((after[key] ?? 0) / unit, min);
		return value > lastMilestone((before[key] ?? 0) / unit, min) ? [{ key, value }] : [];
	});
}

// What the site knows about the server over time. Stored as ONE value.
export type ServerLog = {
	version: number; // the time of the last change of this value or of the feed
	since: number; // when the site started to keep this
	allSince?: number; // when the site started to keep the daily gain of every statistic
	peak: { count: number; at: number } | null;
	peaks: Record<string, number>; // day -> most players online at the same time
	outages: [from: number, to: number | null][]; // "null" is an outage that continues
};

const KEEP_DAYS = 90;

export function newLog(online: boolean, now: number): ServerLog {
	return { version: now, since: now, peak: null, peaks: {}, outages: online ? [] : [[now, null]] };
}

// Changes the log. Returns false when nothing changed, so the object does not write a row.
export function updateLog(log: ServerLog, online: boolean, players: number, at: number): boolean {
	let changed = false;
	const last = log.outages[log.outages.length - 1];
	const offline = last !== undefined && last[1] === null;
	if (online && offline) {
		last[1] = Math.max(at, last[0]);
		changed = true;
	}
	if (!online && !offline) {
		log.outages.push([at, null]);
		changed = true;
	}

	const day = dayOf(at);
	if (players > (log.peaks[day] ?? 0)) {
		log.peaks[day] = players;
		if (players > (log.peak?.count ?? 0)) log.peak = { count: players, at };
		changed = true;
	}

	if (changed) {
		const first = day - KEEP_DAYS;
		log.outages = log.outages.filter(([, to]) => to === null || dayOf(to) >= first);
		for (const key of Object.keys(log.peaks)) if (Number(key) < first) delete log.peaks[key];
	}
	return changed;
}

type Person = { uuid: string; name: string; skin: string | null };

// "Omit" on a list of types keeps only the common fields. This form keeps all fields.
type WithSkin<T> = T extends unknown ? T & { skin: string | null } : never;

export type ActivityAnswer = {
	version: number;
	feed: WithSkin<FeedEvent>[]; // the newest first
	week: (Person & { active: number })[]; // the most active first, in ticks
	server: Omit<ServerLog, "version">;
};

export type RecordsAnswer = {
	version: number;
	players: Person[];
	// statistic -> [value, the players who have it (index in "players")]
	best: Record<string, [value: number, ...holders: number[]]>;
};
