import { DurableObject } from "cloudflare:workers";
import { parseAdvancements, type Done } from "./advancements";
import type { Armour } from "./armour";
import type { PlayerPreview } from "./preview";
import { fromHex, gridPicture, headPixels, toHex } from "./head";
import {
	describe,
	flatten,
	isBuiltin,
	isKey,
	nest,
	searchMetrics,
	type Flat,
	type Groups,
	type Meta,
} from "./metrics";

export type CategoryRank = {
	position: number; // 1 is best
	players: number; // players in the comparison
	held: number; // statistics this player has in the category
	possible: number; // statistics in the category on the server
	average: number; // average points of the held statistics, 0 to 1
	score: number; // average x completion, 0 to 1
};

type Standing = {
	uuid: string;
	name: string;
	place: number;
	averagePosition: number;
	categories: Record<string, CategoryRank>;
};

export type McPlayer = { name: string; uuid: string; skin: string | null; afk?: boolean; afkSince?: number; };

export type McState = {
	online: boolean;
	motd: string;
	motdHtml: string;
	version: string;
	days: number;
	players: { online: number; max: number; list: McPlayer[] };
};

export const EMPTY: McState = {
	online: false,
	motd: "",
	motdHtml: "",
	version: "",
	days: 0,
	players: { online: 0, max: 0, list: [] },
};

export type IngestRow = {
	uuid: string;
	name?: string;
	stats?: string | { stats?: Groups };
	whitelisted?: boolean;
	advancements?: string | Record<string, unknown>;
	first?: number;
	last?: number;
	lastJoined?: number;
	afk?: number;
};

// The picture with all heads. Stored as ONE value.
type Grid = {
	key: string;
	complete: boolean; // false when a skin did not load
	png: Uint8Array<ArrayBuffer>;
	heads: Record<string, string>; // skin hash to the pixels of the head
};
// The free plan allows 50 downloads for each request. A next request loads the other skins.
const MAX_SKIN_DOWNLOADS = 40;

// The server is offline when the plugin sends nothing for this long.
// Use at least 3 times the heartbeat of the plugin.
const OFFLINE_AFTER_MS = 240_000;

export class McStatus extends DurableObject<Env> {
	// These two lists live in memory. Each one is also stored as ONE value.
	// A cold start reads 2 rows. The old code read one row for every statistic name.
	private catalog = new Set<string>();
	private skins = new Map<string, string>();
	// Players who are not on the whitelist. Stored as ONE value.
	private unlisted = new Set<string>();
	// When each player joined for the first time (ms). Stored as ONE value.
	private firstJoined = new Map<string, number>();
	// When each player was last seen (ms). Stored as ONE value.
	private lastSeen = new Map<string, number>();
	// When each player last logged in
	private lastJoined = new Map<string, number>();
		// A copy of every player row. It is cleared when a row changes.
	private everyone: Map<string, { uuid: string; name: string; flat: Flat }> | null = null;
	private state: McState = EMPTY;
	// The ranking of all players. It is cleared when a row changes.
	private standings: Standing[] | null = null;
	// The last day count that the plugin sent. It stays when the server is offline.
	private lastDays = 0;
	// The time of the last change of the statistics. The pages use it to ask for new data.
	private version = 0;
	// The finished advancements of each player. It is cleared when a row changes.
	private advAll: Map<string, Done> | null = null;

	constructor(ctx: DurableObjectState, env: Env) {
		super(ctx, env);

		ctx.storage.sql.exec(`
			CREATE TABLE IF NOT EXISTS player_flat (
				uuid TEXT PRIMARY KEY,
				name TEXT NOT NULL,
				flat TEXT NOT NULL,
				updated INTEGER NOT NULL
			)
		`);

		ctx.storage.sql.exec(`
			CREATE TABLE IF NOT EXISTS player_adv (
				uuid TEXT PRIMARY KEY,
				done TEXT NOT NULL,
				updated INTEGER NOT NULL
			)
		`);

		ctx.blockConcurrencyWhile(async () => {
			const [catalog, skins, unlisted, lastDays, state, firstJoined, lastSeen, lastJoined, version] = await Promise.all([
				ctx.storage.get<string[]>("catalog"),
				ctx.storage.get<Record<string, string>>("skins"),
				ctx.storage.get<string[]>("unlisted"),
				ctx.storage.get<number>("lastDays"),
				ctx.storage.get<McState>("state"),
				ctx.storage.get<Record<string, number>>("firstJoined"),
				ctx.storage.get<Record<string, number>>("lastSeen"),
				ctx.storage.get<Record<string, number>>("lastJoined"),
				ctx.storage.get<number>("version"),
			]);
			this.version = version ?? 0;
			this.state = state ?? EMPTY;
			this.catalog = new Set(catalog ?? []);
			this.skins = new Map(Object.entries(skins ?? {}));
			this.unlisted = new Set(unlisted ?? []);
			this.firstJoined = new Map(Object.entries(firstJoined ?? {}));
			this.lastSeen = new Map(Object.entries(lastSeen ?? {}));
			this.lastJoined = new Map(Object.entries(lastJoined ?? {}));
			this.lastDays = lastDays ?? 0;
		});
	}

	async ingestStats(rows: IngestRow[]): Promise<string[]> {
		if (rows.length === 0) return [];
		const sql = this.ctx.storage.sql;
		let rowChanged = false;
		let catalogAdded = false;
		let whitelistChanged = false;
		let firstChanged = false;
		let lastChanged = false;
		let lastJoinedChanged = false;

		this.ctx.storage.transactionSync(() => {
			const statRows = rows.filter((r) => r.stats !== undefined || r.name !== undefined);
			if (statRows.length > 0) {
				const uuids = statRows.map((r) => r.uuid);
				const placeholders = uuids.map(() => "?").join(",");
				const existing = new Map(
					sql
						.exec<{ uuid: string; name: string; flat: string }>(
							`SELECT uuid, name, flat FROM player_flat WHERE uuid IN (${placeholders})`,
							...uuids,
						)
						.toArray()
						.map((r) => [r.uuid, r]),
				);

				for (const row of statRows) {
					const old = existing.get(row.uuid);
					const name = String(row.name ?? old?.name ?? row.uuid.slice(0, 8)).slice(0, 32);

					let flat: Flat;
					let json: string;
					if (row.stats !== undefined) {
						try {
							const parsed =
								typeof row.stats === "string"
									? (JSON.parse(row.stats) as { stats?: Groups })
									: row.stats;
							flat = flatten(parsed.stats ?? {}, Number(row.afk) || 0);
							json = JSON.stringify(flat);
						} catch {
							continue;
						}
					} else if (old) {
						if (old.name === name) continue;
						json = old.flat;
						flat = JSON.parse(old.flat) as Flat;
					} else {
						continue;
					}

					if (old && old.name === name && old.flat === json) continue;

					sql.exec(
						`INSERT INTO player_flat (uuid, name, flat, updated)
						 VALUES (?, ?, ?, ?)
						 ON CONFLICT(uuid) DO UPDATE SET
							name = excluded.name,
							flat = excluded.flat,
							updated = excluded.updated`,
						row.uuid,
						name,
						json,
						Date.now(),
					);
					rowChanged = true;

					if (this.everyone) {
						this.everyone.set(row.uuid, { uuid: row.uuid, name, flat });
					}
					this.standings = null;

					for (const key of Object.keys(flat)) {
						if (
							this.catalog.has(key) ||
							isBuiltin(key) ||
							key.startsWith("total:") ||
							!isKey(key)
						) {
							continue;
						}
						this.catalog.add(key);
						catalogAdded = true;
					}
				}
			}

			const advRows = rows.filter((r) => r.advancements !== undefined);
			if (advRows.length > 0) {
				const uuids = advRows.map((r) => r.uuid);
				const placeholders = uuids.map(() => "?").join(",");
				const existing = new Map(
					sql
						.exec<{ uuid: string; done: string }>(
							`SELECT uuid, done FROM player_adv WHERE uuid IN (${placeholders})`,
							...uuids,
						)
						.toArray()
						.map((r) => [r.uuid, r.done]),
				);

				for (const row of advRows) {
					const done = parseAdvancements(row.advancements!);
					const json = JSON.stringify(done);
					if (existing.get(row.uuid) === json) continue;

					sql.exec(
						`INSERT INTO player_adv (uuid, done, updated) VALUES (?, ?, ?)
						ON CONFLICT(uuid) DO UPDATE SET done = excluded.done, updated = excluded.updated`,
						row.uuid,
						json,
						Date.now(),
					);
					rowChanged = true;
					if (this.advAll) {
						this.advAll.set(row.uuid, done);
					}
					this.standings = null;
				}
			}

			for (const row of rows) {
				const first = Math.floor(Number(row.first));
				if (!Number.isFinite(first) || first <= 0) continue;
				const id = row.uuid.replace(/-/g, "").toLowerCase();
				if (this.firstJoined.get(id) !== first) {
					this.firstJoined.set(id, first);
					firstChanged = true;
				}
			}

			for (const row of rows) {
				const last = Math.floor(Number(row.last));
				if (!Number.isFinite(last) || last <= 0) continue;
				const id = row.uuid.replace(/-/g, "").toLowerCase();
				if (this.lastSeen.get(id) !== last) {
					this.lastSeen.set(id, last);
					lastChanged = true;
				}
			}

			for (const row of rows) {
				const lastJoined = Math.floor(Number(row.lastJoined));
				if (!Number.isFinite(lastJoined) || lastJoined <= 0) continue;
				const id = row.uuid.replace(/-/g, "").toLowerCase();
				if (this.lastJoined.get(id) !== lastJoined) {
					this.lastJoined.set(id, lastJoined);
					lastJoinedChanged = true;
				}
			}

			for (const row of rows) {
				if (row.whitelisted === undefined) continue;
				const id = row.uuid.replace(/-/g, "").toLowerCase();
				if (row.whitelisted && this.unlisted.delete(id)) whitelistChanged = true;
				if (!row.whitelisted && !this.unlisted.has(id)) {
					this.unlisted.add(id);
					whitelistChanged = true;
				}
			}
		});

		const puts: Promise<void>[] = [];
		if (catalogAdded) {
			puts.push(this.ctx.storage.put("catalog", [...this.catalog].sort()));
		}
		if (whitelistChanged) {
			this.standings = null; // Note: this.everyone is intentionally kept intact.
			puts.push(this.ctx.storage.put("unlisted", [...this.unlisted]));
		}
		if (firstChanged) {
			puts.push(this.ctx.storage.put("firstJoined", Object.fromEntries(this.firstJoined)));
		}
		if (lastChanged) {
			puts.push(this.ctx.storage.put("lastSeen", Object.fromEntries(this.lastSeen)));
		}
		if (lastJoinedChanged) {
			puts.push(this.ctx.storage.put("lastJoined", Object.fromEntries(this.lastJoined)));
		}
		const changed = rowChanged || puts.length > 0;
		if (changed) puts.push(this.newVersion());
		if (puts.length > 0) await Promise.all(puts);
		// The message has the new version. The open pages then load the new statistics.
		if (changed) this.broadcast(this.state);

		return this.missingSkins(rows.map((r) => r.uuid));
	}

	private newVersion(): Promise<void> {
		this.version = Math.max(Date.now(), this.version + 1);
		return this.ctx.storage.put("version", this.version);
	}

	async heartbeat(): Promise<boolean> {
		if (!this.state.online) return false;
		await this.ctx.storage.setAlarm(Date.now() + OFFLINE_AFTER_MS);
		return true;
	}

	async saveSkins(skins: Record<string, string>): Promise<void> {
		let changed = false;
		for (const [uuid, hash] of Object.entries(skins)) {
			if (this.skins.get(uuid) !== hash) {
				this.skins.set(uuid, hash);
				changed = true;
			}
		}
		if (changed) {
			await Promise.all([
				this.ctx.storage.put("skins", Object.fromEntries(this.skins)),
				this.newVersion(),
			]);
		}
	}

	// One stored value for each player. A start of the object reads none of them.
	async saveArmour(armour: Record<string, Armour>): Promise<void> {
		const entries = Object.entries(armour);
		if (entries.length === 0) return;
		const old = await this.ctx.storage.get<Armour>(entries.map(([id]) => `armour:${id}`));
		const changed: Record<string, Armour> = {};
		for (const [id, value] of entries) {
			const key = `armour:${id}`;
			if (JSON.stringify(old.get(key)) !== JSON.stringify(value)) changed[key] = value;
		}
		if (Object.keys(changed).length > 0) await this.ctx.storage.put(changed);
	}

	// Sets last joined and last seen from the change of the live player list.
	// The lists in memory change at once. The stored values follow.
	private trackPresence(before: McState, after: McState): Promise<unknown> {
		const now = Date.now();
		const idsOf = (s: McState) =>
			new Set(s.players.list.map((p) => p.uuid.replace(/-/g, "").toLowerCase()));
		const was = idsOf(before);
		const is = idsOf(after);

		let joined = false;
		// A join counts only when the server was online before.
		if (before.online) {
			for (const id of is) {
				if (!was.has(id)) {
					this.lastJoined.set(id, now);
					joined = true;
				}
			}
		}
		let left = false;
		for (const id of was) {
			if (!is.has(id)) {
				this.lastSeen.set(id, now);
				left = true;
			}
		}

		const puts: Promise<void>[] = [];
		if (joined) puts.push(this.ctx.storage.put("lastJoined", Object.fromEntries(this.lastJoined)));
		if (left) puts.push(this.ctx.storage.put("lastSeen", Object.fromEntries(this.lastSeen)));
		return Promise.all(puts);
	}

	// The text that goes to the pages. It holds the state and the two time lists.
	// "version" is the game version. "dataVersion" is the version of the statistics.
	private message(state: McState): string {
		return JSON.stringify({
			...state,
			dataVersion: this.version,
			lastSeen: Object.fromEntries(this.lastSeen),
			lastJoined: Object.fromEntries(this.lastJoined),
		});
	}

	// Reads all rows one time. Later calls use the copy in memory.
	private loadAdv(): Map<string, Done> {
		if (!this.advAll) {
			this.advAll = new Map(
				this.ctx.storage.sql
					.exec<{ uuid: string; done: string }>("SELECT uuid, done FROM player_adv")
					.toArray()
					.map((r): [string, Done] => [r.uuid, JSON.parse(r.done) as Done]),
			);
		}
		return this.advAll;
	}

	// Returns the players of this list that have no stored skin.
	missingSkins(uuids: string[]): string[] {
		return uuids.filter((u) => !this.skins.has(u.replace(/-/g, "").toLowerCase()));
	}

	// Adds the number of possible statistics to each category column.
	private getColumns(keys: string[]): Meta[] {
		const categories = this.loadStandings()[0]?.categories;
		return keys.map((key) => {
			const meta = describe(key);
			if (!key.startsWith("score:")) return meta;
			return { ...meta, possible: categories?.[key.slice(6)]?.possible ?? 0 };
		});
	}

	// This method and the other page methods return JSON text. The Worker does not parse it again.
	getLeaderboard(columns: string[]): string {
		const standings = new Map(this.loadStandings().map((s) => [s.uuid, s]));
		const adv = this.loadAdv();
		const rows = this.loadEveryone().map((p) => {
			const id = p.uuid.replace(/-/g, "").toLowerCase();
			const standing = standings.get(p.uuid);
			return {
				uuid: p.uuid,
				name: p.name,
				rank: standing?.place ?? 0,
				positions: Object.fromEntries(
					columns
						.filter((key) => key.startsWith("score:"))
						.map((key) => [key, standing?.categories[key.slice(6)]?.position ?? 0]),
				),
				values: columns.map((key) => {
					if (key === "total:last_seen") return this.lastSeen.get(id) ?? 0;
					if (key === "total:first_joined") return this.firstJoined.get(id) ?? 0;
					if (key === "total:last_joined") return this.lastJoined.get(id) ?? 0;
					if (key === "total:advancements") return Object.keys(adv.get(p.uuid) ?? {}).length;
					if (key.startsWith("score:")) return standing?.categories[key.slice(6)]?.held ?? 0;
					return p.flat[key] ?? 0;
				}),
				skin: this.skins.get(id) ?? null,
				whitelisted: !this.unlisted.has(id),
			};
		});
		return JSON.stringify({ version: this.version, columns: this.getColumns(columns), rows });
	}

	// Both read the list in memory. They do not read any database rows.
	getCatalog(): string {
		return JSON.stringify({ keys: [...this.catalog] });
	}

	searchCatalog(query: string): string {
		return JSON.stringify({ results: searchMetrics(this.catalog, query) });
	}

	getPlayer(uuid: string): string | null {
		const row = this.ctx.storage.sql
			.exec<{ name: string; flat: string }>(
				"SELECT name, flat FROM player_flat WHERE uuid = ?",
				uuid,
			)
			.toArray()[0];
		return row
			? JSON.stringify({ name: row.name, stats: nest(JSON.parse(row.flat) as Flat) })
			: null;
	}

	// Reads all rows one time. Later calls use the copy in memory.
	private loadEveryoneMap() {
		if (!this.everyone) {
			this.everyone = new Map(
				this.ctx.storage.sql
					.exec<{ uuid: string; name: string; flat: string }>(
						"SELECT uuid, name, flat FROM player_flat",
					)
					.toArray()
					.map((r) => [
						r.uuid,
						{ uuid: r.uuid, name: r.name, flat: JSON.parse(r.flat) as Flat },
					]),
			);
		}
		return this.everyone;
	}

	private loadEveryone() {
		return [...this.loadEveryoneMap().values()];
	}

	// Builds the category ranks and the server rank for all players.
	// The result stays in memory until a player row changes.
	private loadStandings(): Standing[] {
		if (this.standings) return this.standings;
		const all = this.loadEveryone().filter(
			(p) => !this.unlisted.has(p.uuid.replace(/-/g, "").toLowerCase()),
		);
		const n = all.length;

		// Step 1. Group the values of each statistic. Skip zero values and totals.
		const byKey = new Map<string, { index: number; value: number }[]>();
		all.forEach((player, index) => {
			for (const [key, value] of Object.entries(player.flat)) {
				if (value <= 0 || key.startsWith("total:")) continue;
				const list = byKey.get(key) ?? [];
				list.push({ index, value });
				byKey.set(key, list);
			}
		});

		// Advancements are one more category. A finished advancement counts as a statistic with value 1.
		const adv = this.loadAdv();
		all.forEach((player, index) => {
			for (const id of Object.keys(adv.get(player.uuid) ?? {})) {
				const key = `advancement:${id}`;
				const list = byKey.get(key) ?? [];
				list.push({ index, value: 1 });
				byKey.set(key, list);
			}
		});

		// Step 2. Give points for each statistic. Rank 1 gets 1 point.
		const possible: Record<string, number> = {};
		const sums: Record<string, { points: number; held: number }>[] = all.map(() => ({}));
		for (const [key, list] of byKey) {
			const category = key.slice(0, key.indexOf(":"));
			possible[category] = (possible[category] ?? 0) + 1;
			list.sort((a, b) => b.value - a.value);
			let rank = 1;
			list.forEach((entry, i) => {
				if (i > 0 && entry.value < list[i - 1].value) rank = i + 1;
				const cell = (sums[entry.index][category] ??= { points: 0, held: 0 });
				cell.points += (n - rank + 1) / n;
				cell.held++;
			});
		}

		// Step 3. Make the score of each player in each category.
		const categories = Object.keys(possible);
		const scores = all.map((_, i) => {
			const out: Record<string, { held: number; average: number; score: number }> = {};
			for (const c of categories) {
				const cell = sums[i][c];
				out[c] = {
					held: cell?.held ?? 0,
					average: cell ? cell.points / cell.held : 0,
					score: cell ? cell.points / possible[c] : 0,
				};
			}
			return out;
		});

		// Step 4. Rank the players in each category. Equal scores share a position.
		const positions: Record<string, number>[] = all.map(() => ({}));
		for (const c of categories) {
			const order = all.map((_, i) => i).sort((a, b) => scores[b][c].score - scores[a][c].score);
			let rank = 1;
			order.forEach((index, i) => {
				if (i > 0 && scores[index][c].score < scores[order[i - 1]][c].score) rank = i + 1;
				positions[index][c] = rank;
			});
		}

		// Step 5. The server rank uses the average position. A tie uses the sum of scores.
		const rows = all.map((player, i) => ({
			uuid: player.uuid,
			name: player.name,
			place: 0,
			averagePosition:
				categories.reduce((sum, c) => sum + positions[i][c], 0) / (categories.length || 1),
			sumScore: categories.reduce((sum, c) => sum + scores[i][c].score, 0),
			categories: Object.fromEntries(
				categories.map((c): [string, CategoryRank] => [
					c,
					{
						position: positions[i][c],
						players: n,
						possible: possible[c],
						...scores[i][c],
					},
				]),
			),
		}));
		rows.sort(
			(a, b) =>
				a.averagePosition - b.averagePosition ||
				b.sumScore - a.sumScore ||
				a.name.localeCompare(b.name),
		);
		rows.forEach((row, i) => (row.place = i + 1));

		this.standings = rows;
		return rows;
	}

	// The three best players. The page uses this list to draw the stars.
	getTop(): string {
		const top = this.loadStandings()
			.slice(0, 3)
			.map((s) => ({ uuid: s.uuid.replace(/-/g, "").toLowerCase(), name: s.name }));
		return JSON.stringify({ top });
	}

	// Adds up the statistics of all players, also the players who are not whitelisted.
	getServerTotals(): string {
		const KEYS = [
			"custom:play_time",
			"custom:deaths",
			"custom:mob_kills",
			"custom:player_kills",
			"total:distance",
			"total:mined",
			"total:crafted",
			"total:used",
			"total:broken",
			"total:picked_up",
			"total:killed_by",
		];
		const players = this.loadEveryone();
		const totals: Record<string, number> = {};
		for (const key of KEYS) {
			totals[key] = players.reduce((sum, p) => sum + (p.flat[key] ?? 0), 0);
		}
		return JSON.stringify({ players: players.length, days: this.lastDays, totals });
	}

	// For each advancement: the whitelisted players who have it.
	getServerAdvancements(): string {
		const short = (uuid: string) => uuid.replace(/-/g, "").toLowerCase();
		const adv = this.loadAdv();
		const players = this.loadEveryone()
			.filter((p) => !this.unlisted.has(short(p.uuid)))
			.sort((a, b) => a.name.localeCompare(b.name));

		const done: Record<string, [number, number][]> = {};
		players.forEach((player, index) => {
			for (const [id, time] of Object.entries(adv.get(player.uuid) ?? {})) {
				(done[id] ??= []).push([index, time]);
			}
		});
		for (const list of Object.values(done)) list.sort((a, b) => a[1] - b[1]);

		return JSON.stringify({
			players: players.map((p) => ({
				uuid: p.uuid,
				name: p.name,
				skin: this.skins.get(short(p.uuid)) ?? null,
			})),
			done,
		});
	}

	// The names of the whitelisted players, for the compare list.
	getNames(): string {
		const names = this.loadEveryone()
			.filter((p) => !this.unlisted.has(p.uuid.replace(/-/g, "").toLowerCase()))
			.map((p) => p.name)
			.sort((a, b) => a.localeCompare(b));
		return JSON.stringify({ names });
	}

	// All statistics of one player, each with its rank among all players.
	async getProfile(name: string): Promise<string | null> {
		const all = this.loadEveryone();
		const lower = name.toLowerCase();
		const me = all.find((p) => p.name.toLowerCase() === lower);
		if (!me) return null;
		// Players who are not whitelisted do not count in any rank.
		const ranked = all.filter(
			(p) => !this.unlisted.has(p.uuid.replace(/-/g, "").toLowerCase()),
		);

		const adv = this.loadAdv();
		const mine = adv.get(me.uuid) ?? {};
		const mineCount = Object.keys(mine).length;
		const advRank =
			1 + ranked.filter((p) => Object.keys(adv.get(p.uuid) ?? {}).length > mineCount).length;

		type Above = { name: string; value: number; uuid: string; skin: string | null } | null;
		const stats: Record<
			string,
			Record<string, { value: number; rank: number; above: Above }>
		> = {};
		for (const [key, value] of Object.entries(me.flat)) {
			let rank = 1;
			// The nearest player above is the one with the lowest value that is still higher.
			const sign = key === "total:afk_time" ? -1 : 1;
			let above: Above = null;
			for (const other of ranked) {
				const theirs = other.flat[key] ?? 0;
				if (sign * (theirs - value) > 0) {
					rank++;
					if (!above || sign * theirs < sign * above.value) {
						above = {
							name: other.name,
							value: theirs,
							uuid: other.uuid,
							skin: this.skins.get(other.uuid.replace(/-/g, "").toLowerCase()) ?? null,
						};
					}
				}
			}
			const cut = key.indexOf(":");
			const category = key.slice(0, cut);
			(stats[category] ??= {})[key.slice(cut + 1)] = { value, rank, above };
		}

		const standings = this.loadStandings();
		const standing = standings.find((s) => s.uuid === me.uuid);

		return JSON.stringify({
			version: this.version,
			uuid: me.uuid,
			name: me.name,
			skin: this.skins.get(me.uuid.replace(/-/g, "").toLowerCase()) ?? null,
			firstJoined: this.firstJoined.get(me.uuid.replace(/-/g, "").toLowerCase()) ?? null,
			lastSeen: this.lastSeen.get(me.uuid.replace(/-/g, "").toLowerCase()) ?? null,
			lastJoined: this.lastJoined.get(me.uuid.replace(/-/g, "").toLowerCase()) ?? null,
			stats,
			ranking: standing
				? {
						place: standing.place,
						players: standings.length,
						averagePosition: standing.averagePosition,
						categories: standing.categories,
					}
				: null,
			whitelisted: !this.unlisted.has(me.uuid.replace(/-/g, "").toLowerCase()),
			advancements: { done: mine, rank: advRank, players: ranked.length },
			armour:(await this.ctx.storage.get<Armour>(`armour:${me.uuid.replace(/-/g, "").toLowerCase()}`)) ?? null,
		});
	}

	// The few values that a link preview shows.
	getPreview(name: string): string | null {
		const lower = name.toLowerCase();
		const me = this.loadEveryone().find((p) => p.name.toLowerCase() === lower);
		if (!me) return null;
		const id = me.uuid.replace(/-/g, "").toLowerCase();
		const preview: PlayerPreview = {
			uuid: me.uuid,
			name: me.name,
			skin: this.skins.get(id) ?? null,
			whitelisted: !this.unlisted.has(id),
			place: this.loadStandings().find((s) => s.uuid === me.uuid)?.place ?? null,
			hours: Math.floor((me.flat["custom:play_time"] ?? 0) / 72000),
			deaths: me.flat["custom:deaths"] ?? 0,
		};
		return JSON.stringify(preview);
	}

	// The skins of the whitelisted players, in the order of their names.
	private gridSkins(): (string | null)[] {
		const short = (uuid: string) => uuid.replace(/-/g, "").toLowerCase();
		return this.loadEveryone()
			.filter((p) => !this.unlisted.has(short(p.uuid)))
			.sort((a, b) => a.name.localeCompare(b.name))
			.map((p) => this.skins.get(short(p.uuid)) ?? null);
	}

	// A short text that changes when the picture must change. Null when there are no players.
	async getGridKey(): Promise<string | null> {
		const skins = this.gridSkins();
		if (skins.length === 0) return null;
		// Change "1" when the design of the picture changes.
		const text = new TextEncoder().encode(`1,${skins.join(",")}`);
		return toHex(new Uint8Array(await crypto.subtle.digest("SHA-256", text))).slice(0, 16);
	}

	// Gives the stored picture. Makes a new one only when a skin or the whitelist changed.
	async getGrid(): Promise<Omit<Grid, "heads"> | null> {
		const skins = this.gridSkins();
		const key = await this.getGridKey();
		if (!key) return null;
		const old = await this.ctx.storage.get<Grid>("grid");
		if (old?.key === key && old.complete) return { key, complete: true, png: old.png };

		// Only a new skin needs a download. The pixels of the other heads are stored.
		const heads: Record<string, string> = {};
		const missing: string[] = [];
		for (const skin of new Set(skins)) {
			if (!skin) continue;
			const known = old?.heads[skin];
			if (known) heads[skin] = known;
			else missing.push(skin);
		}
		await Promise.all(
			missing.slice(0, MAX_SKIN_DOWNLOADS).map(async (skin) => {
				try {
					const res = await fetch(`https://textures.minecraft.net/texture/${skin}`, {
						signal: AbortSignal.timeout(5000),
					});
					const pixels = await headPixels(new Uint8Array(await res.arrayBuffer()));
					if (pixels) heads[skin] = toHex(pixels);
				} catch (error) {
					console.warn("Skin did not load", skin, error);
				}
			}),
		);

		const complete = skins.every((skin) => !skin || heads[skin]);
		const png = await gridPicture(skins.map((skin) => (skin && heads[skin] ? fromHex(heads[skin]) : null)));
		// Without a new head or a new key, the stored value is already correct.
		if (old?.key !== key || Object.keys(heads).length > Object.keys(old.heads).length) {
			await this.ctx.storage.put<Grid>("grid", { key, complete, png, heads });
		}
		return { key, complete, png };
	}

	async getState(): Promise<McState> {
		return this.state;
	}

	async setState(incoming: McState): Promise<void> {
		const next: McState = {
			...incoming,
			players: {
				...incoming.players,
				list: incoming.players.list.map((p) => ({
					...p,
					skin: this.skins.get(p.uuid) ?? null,
				})),
			},
		};
		if (next.online && next.days > 0 && next.days !== this.lastDays) {
			this.lastDays = next.days;
			await this.ctx.storage.put("lastDays", next.days);
		}

		if (JSON.stringify(this.state) !== JSON.stringify(next)) {
			const puts = this.trackPresence(this.state, next);
			this.state = next;
			await Promise.all([this.ctx.storage.put("state", next), puts]);
			this.broadcast(next);
		}
		if (next.online) {
			await this.ctx.storage.setAlarm(Date.now() + OFFLINE_AFTER_MS);
		} else {
			await this.ctx.storage.deleteAlarm();
		}
	}

	async alarm(): Promise<void> {
		await this.setState(EMPTY);
	}

	// Two requests come here: the stats push of the plugin (POST) and the live WebSocket (GET).
	async fetch(request: Request): Promise<Response> {
		if (request.method === "POST") return this.receiveStats(request);

		const pair = new WebSocketPair();
		const [client, server] = Object.values(pair);
		this.ctx.acceptWebSocket(server);
		server.send(this.message(await this.getState()));
		return new Response(null, { status: 101, webSocket: client });
	}

	// The Worker checks the secret before it sends the request here.
	private async receiveStats(request: Request): Promise<Response> {
		const gzip = request.headers.get("Content-Encoding")?.toLowerCase() === "gzip";
		const source =
			gzip && request.body
				? new Response(request.body.pipeThrough(new DecompressionStream("gzip")))
				: request;
		const body = await source.json<{ players?: IngestRow[] }>();
		const rows = (body.players ?? [])
			.filter((p) => /^[0-9a-f-]{36}$/i.test(p.uuid))
			.slice(0, 50);
		return Response.json({ missing: await this.ingestStats(rows) });
	}

	webSocketClose(ws: WebSocket): void {
		ws.close();
	}

	webSocketError(ws: WebSocket): void {
		ws.close();
	}

	private broadcast(state: McState): void {
		const message = this.message(state);
		for (const ws of this.ctx.getWebSockets()) {
			try {
				ws.send(message);
			} catch {
				// The socket is already closed.
			}
		}
	}
}