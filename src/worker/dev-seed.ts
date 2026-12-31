import type { McStatus } from "./mc-status";
import { legacyToHtml, stripCodes } from "./motd";
import type { ArmourItem } from "./armour";
import { flatten, type Flat, type Groups } from "./metrics";
import { dayOf, dayStart, gainsBetween, historyRow, type FeedEvent, type ServerLog } from "./history";

type Seed = { uuid: string; name: string; hours: number };

// The first three are real accounts, so the head fallback can find a skin.
// The others have made-up ids and keep a gray square.
const NAMES: [string, string, number][] = [
	["069a79f4-44e9-4726-a5be-fca90e38aaf5", "Notch", 410],
	["61699b2e-d327-4a01-9f1e-0ea8c3f06bc6", "Dinnerbone", 320],
	["853c80ef-3c37-49fd-aa49-938b674adae6", "jeb_", 255],
	["", "Alex", 190],
	["", "Steve", 160],
	["", "DanTDM", 140],
	["", "BladeAxe", 120],
	["", "UKAstronaut", 95],
	["", "AKA_gamersensi", 70],
	["", "ScreenSniper342", 45],
	["", "Izooc", 20],
	["", "Adisimus", 2],
];

const PLAYERS: Seed[] = NAMES.map(([uuid, name, hours], i) => ({
	uuid: uuid || `00000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`,
	name,
	hours,
}));

// Builds the same text that the game writes in a statistics file.
function statsFor(p: Seed, n: number): string {
	const h = p.hours;
	return JSON.stringify({
		stats: {
			"minecraft:custom": {
				"minecraft:play_time": h * 72000,
				"minecraft:deaths": Math.round(h / 8) + n,
				"minecraft:mob_kills": h * 12 + n * 37,
				"minecraft:jump": h * 900 + n * 113,
				"minecraft:walk_one_cm": h * 150000 + n * 7000,
				"minecraft:fly_one_cm": h * 20000 * (n % 3),
				"minecraft:damage_dealt": h * 4000 + n * 91,
				"minecraft:fish_caught": Math.round(h / 4) + n,
			},
			"minecraft:mined": {
				"minecraft:stone": h * 40 + n * 5,
				"minecraft:diamond_ore": Math.round(h / 3) + n,
				"minecraft:oak_log": h * 9 + n,
			},
			"minecraft:crafted": {
				"minecraft:stick": h * 6 + n,
				"minecraft:torch": h * 3 + n,
			},
			"minecraft:used": { "minecraft:diamond_pickaxe": h * 25 + n },
			"minecraft:killed": {
				"minecraft:zombie": h * 4 + n,
				"minecraft:creeper": Math.round(h / 2) + n,
			},
			"minecraft:killed_by": { "minecraft:zombie": Math.round(h / 20) + n },
		},
	});
}

// Forty days of made-up history, so the graphs and the feed show something.
function historyFor(now: number) {
	const today = dayOf(now);
	const since = dayStart(today - 40);
	const history: [string, number, number[]][] = [];
	const gains: [string, number, Flat][] = [];
	const starts: [string, Flat][] = [];
	PLAYERS.forEach((p, n) => {
		const { stats } = JSON.parse(statsFor(p, n)) as { stats: Groups };
		const flat = flatten(stats);
		const totals = historyRow(flat, 2);
		const part = (left: number): Flat =>
			Object.fromEntries(Object.entries(flat).map(([key, value]) => [key, Math.round(value * left)]));
		// Goes back in time from the totals of now. The numbers look random but stay the same.
		let left = 1;
		const days: { day: number; flat: Flat }[] = [];
		for (let day = today - 1; day >= today - 40; day--) {
			const roll = (day * 37 + n * 101) % 17;
			if (roll > 11 - n / 2) continue;
			left -= roll / 900;
			history.push([p.uuid, day, totals.map((value) => Math.round(value * left))]);
			days.push({ day, flat: part(left) });
		}
		starts.push([p.uuid, days[0].flat]);
		days.slice(0, -1).forEach(({ day, flat }, i) => {
			gains.push([p.uuid, day, gainsBetween(days[i + 1].flat, flat)]);
		});
	});

	const short = (i: number) => ({ uuid: PLAYERS[i].uuid.replace(/-/g, ""), name: PLAYERS[i].name });
	const ago = (minutes: number) => now - minutes * 60_000;
	const feed: FeedEvent[] = [
		{ type: "join", at: ago(4000), end: ago(3700), ...short(6) },
		{ type: "advancement", at: ago(2900), id: "nether/create_full_beacon", ...short(1) },
		{ type: "advancement", at: ago(2880), id: "adventure/kill_all_mobs", ...short(7) },
		{ type: "milestone", at: ago(1500), key: "total:mined", value: 100_000, ...short(3) },
		{ type: "join", at: ago(900), end: ago(899.5), ...short(4) },
		{ type: "new", at: ago(400), ...short(11) },
		{ type: "join", at: ago(300), end: ago(170), ...short(8) },
		{ type: "milestone", at: ago(160), key: "custom:play_time", value: 400, ...short(0) },
		{ type: "advancement", at: ago(90), id: "story/mine_diamond", ...short(2) },
		{ type: "join", at: ago(65), ...short(0) },
	];
	const log: ServerLog = {
		version: now,
		since,
		allSince: since,
		peak: { count: 9, at: dayStart(today - 12) + 72_000_000 },
		peaks: Object.fromEntries(
			Array.from({ length: 40 }, (_, i) => [today - i, i === 12 ? 9 : (i * 7) % 6]),
		),
		outages: [
			[dayStart(today - 21) + 30_000_000, dayStart(today - 20) + 20_000_000],
			[dayStart(today - 6) + 10_000_000, dayStart(today - 6) + 13_000_000],
			[dayStart(today - 2) + 40_000_000, dayStart(today - 2) + 40_300_000],
		],
	};
	return { history, gains, starts, feed, log };
}

export async function seedDev(stub: DurableObjectStub<McStatus>): Promise<void> {
	// ingestStats skips rows that did not change, so a second call costs little.
	await stub.ingestStats(
		PLAYERS.map((p, i) => ({ uuid: p.uuid, name: p.name, stats: statsFor(p, i) })),
	);

	await stub.ingestStats(
		PLAYERS.map((p, i) => ({
			uuid: p.uuid,
			advancements: {
				"story/root": Date.UTC(2026, 0, 1),
				...(i < 6 ? { "story/mine_stone": Date.UTC(2026, 0, 2) } : {}),
			},
		})),
	);

	await stub.devFill(historyFor(Date.now()));

	const motd = "§aThe Region §7(test data)";
	const online = PLAYERS.slice(0, 4).map((p) => ({
		name: p.name,
		uuid: p.uuid.replace(/-/g, ""),
		skin: null,
	}));
	await stub.setState({
		online: true,
		motd: stripCodes(motd),
		motdHtml: legacyToHtml(motd),
		version: "26.3",
		days: 120,
		players: { online: online.length, max: 20, list: online },
	});

	await stub.ingestStats(
		PLAYERS.map((p, i) => ({ uuid: p.uuid, whitelisted: i !== 5 && i !== 9 })),
	);

	const piece = (
		id: string, glint = false, name = "",
		extra: Pick<ArmourItem, "enchants" | "trim"> = {},
	) => ({ id, name, glint, ...extra });
	// One set for each of the first four players.
	const sets = [
		// Notch: all pieces enchanted.
		{
			head: piece("netherite_helmet", true, "", {
				enchants: [{ id: "protection", level: 4 }, { id: "mending", level: 1 }],
				trim: { pattern: "silence", material: "gold" },
			}),
			chest: piece("netherite_chestplate", true, "", {
				enchants: [{ id: "unbreaking", level: 3 }],
				trim: { pattern: "ward", material: "diamond" },
			}),
			legs: piece("netherite_leggings", true),
			feet: piece("netherite_boots", true),
		},
		// Dinnerbone: a mix, with a custom name.
		{
			head: piece("turtle_helmet"),
			chest: piece("elytra", true, "Sky Wings"),
			legs: piece("diamond_leggings", true),
			feet: piece("leather_boots"),
		},
		// jeb_: two empty slots.
		{ head: piece("golden_helmet", true), chest: piece("iron_chestplate") },
		// Alex: no armour.
		{},
	];
	await stub.saveArmour(
		Object.fromEntries(
			sets.map((set, i) => [PLAYERS[i].uuid.replace(/-/g, "").toLowerCase(), set]),
		),
	);
}