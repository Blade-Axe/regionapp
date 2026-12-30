import type { Kind } from "../worker/metrics";

// The text forms of the statistics. More than one page uses them.

export const formatTicks = (ticks: number) => {
	const minutes = Math.floor(ticks / 20 / 60);
	return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
};

const km = (cm: number) => `${(cm / 100000).toFixed(2)} km`;

export function formatMetric(kind: Kind, value: number, possible = 0) {
	if (kind === "time") return formatTicks(value);
	if (kind === "distance") return km(value);
	if (kind === "tenths") return (value / 10).toFixed(1);
	if (kind === "date") return value > 0 ? new Date(value).toLocaleString() : "-";
	if (kind === "score") {
		const percent = possible ? Math.round((value / possible) * 100) : 0;
		return `${value} of ${possible} (${percent}%)`;
	}
	return value.toLocaleString();
}

export const CATEGORY_NAMES: Record<string, string> = {
	total: "Totals",
	custom: "General",
	mined: "Blocks mined",
	broken: "Items broken",
	crafted: "Items crafted",
	used: "Items used",
	picked_up: "Items picked up",
	dropped: "Items dropped",
	killed: "Mobs killed",
	killed_by: "Killed by mobs",
};

// These categories show first. The others follow in the order of the server.
const ORDER = ["total", "custom"];

export const sortCategories = (categories: string[]) =>
	[...categories].sort((a, b) => {
		const ia = ORDER.indexOf(a);
		const ib = ORDER.indexOf(b);
		return (ia === -1 ? ORDER.length : ia) - (ib === -1 ? ORDER.length : ib);
	});

export function formatValue(category: string, key: string, value: number) {
	if (category === "total" && key.endsWith("_time")) return formatTicks(value);
	if (category === "total" && key === "distance") return km(value);
	if (category === "custom") {
		if (key.endsWith("_one_cm")) return km(value);
		if (key.includes("time") || key === "play_one_minute") return formatTicks(value);
		if (key.startsWith("damage_")) return (value / 10).toFixed(1);
	}
	return value.toLocaleString();
}

export const pretty = (key: string) => {
	const text = key.replace(/_/g, " ");
	return (text.charAt(0).toUpperCase() + text.slice(1)).replace(/^Afk/, "AFK");
};

// The link to the leaderboard with one column. The key is "category:id".
export const statLink = (category: string, key: string) =>
	`/stats?${new URLSearchParams({ columns: `${category}:${key}` }).toString()}`;

export const userLink = (name: string) => `/user/${encodeURIComponent(name)}`;

// A length of time in ms, for example "2d 4h", "3h 10m", or "12m".
export function formatSpan(ms: number) {
	const minutes = Math.floor(ms / 60_000);
	if (minutes < 1) return "less than 1m";
	if (minutes < 60) return `${minutes}m`;
	const hours = Math.floor(minutes / 60);
	return hours < 48 ? `${hours}h ${minutes % 60}m` : `${Math.floor(hours / 24)}d ${hours % 24}h`;
}

// How long ago something was, for example "5m ago".
export function formatAgo(at: number, now: number) {
	const ms = Math.max(0, now - at);
	if (ms < 60_000) return "just now";
	if (ms < 3_600_000) return `${Math.floor(ms / 60_000)}m ago`;
	if (ms < 86_400_000) return `${Math.floor(ms / 3_600_000)}h ago`;
	return `${Math.floor(ms / 86_400_000)}d ago`;
}

// A day number of the Worker. The Worker counts the days in UTC.
export const formatDay = (day: number, year = false) =>
	new Date(day * 86_400_000).toLocaleDateString(undefined, {
		day: "numeric",
		month: "short",
		year: year ? "numeric" : undefined,
		timeZone: "UTC",
	});
