import { useEffect, useMemo, useState } from "react";
import Head from "../components/Head";
import { McPixelButton } from "../components/mc-ui";
import { Link, useSearchParams } from "react-router";
import Star from "../components/Star";
import { useTitle } from "../hooks/useTitle";
import { useLiveJson } from "../hooks/useLiveJson";
import OnlineDot from "../components/OnlineDot";
import { searchMetrics, type Kind, type Meta } from "../../worker/metrics";
import { presenceLines, shortId, usePresence } from "../hooks/usePresence";

type Row = {
	uuid: string;
	name: string;
	rank: number;
	skin: string | null;
	whitelisted: boolean;
	values: number[];
	positions: Record<string, number>;
};
type Board = { version: number; columns: Meta[]; rows: Row[] };
type PickerTarget = { index: number | null };

const MAX_COLUMNS = 5;

// Same rule as the Worker uses in isKey. A bad key in the URL is dropped here.
const KEY_PATTERN = /^[a-z0-9_]+:[a-z0-9_.:/-]{1,100}$/i;

function parseColumns(raw: string | null): string[] | null {
	if (!raw) return null;
	const keys = [...new Set(raw.split(","))]
		.filter((k) => KEY_PATTERN.test(k))
		.slice(0, MAX_COLUMNS);
	return keys.length > 0 ? keys : null;
}

const formatTicks = (ticks: number) => {
	const minutes = Math.floor(ticks / 20 / 60);
	return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
};

function formatMetric(kind: Kind, value: number, possible = 0) {
	if (kind === "time") return formatTicks(value);
	if (kind === "distance") return `${(value / 100000).toFixed(2)} km`;
	if (kind === "tenths") return (value / 10).toFixed(1);
	if (kind === "date") return value > 0 ? new Date(value).toLocaleString() : "-";
		if (kind === "score") {
		const percent = possible ? Math.round((value / possible) * 100) : 0;
		return `${value} of ${possible} (${percent}%)`;
	}
	return value.toLocaleString();
}

// Columns where the lowest value is the best. The first click sorts from low to high.
const LOW_FIRST = new Set(["total:first_joined", "total:afk_time"]);
// For these columns, 0 means "no data". Those rows sort last.
const ZERO_IS_MISSING = new Set(["total:first_joined"]);

const defaultDir = (key: string | null): "asc" | "desc" =>
	key === "rank" || (key !== null && LOW_FIRST.has(key)) ? "asc" : "desc";

// All statistic keys of the server. The page asks for them one time, when the picker opens.
let keysCache: Promise<string[]> | null = null;
function loadKeys(): Promise<string[]> {
	keysCache ??= fetch("/api/stats/search")
		.then((res) => {
			if (!res.ok) throw new Error("Bad response");
			return res.json() as Promise<{ keys: string[] }>;
		})
		.then((data) => data.keys)
		.catch(() => {
			keysCache = null;
			return [];
		});
	return keysCache;
}

function Picker({
	title,
	onPick,
	onClose,
}: {
	title: string;
	onPick: (key: string) => void;
	onClose: () => void;
}) {
	const [query, setQuery] = useState("");
	const [keys, setKeys] = useState<string[] | null>(null);

	useEffect(() => {
		let stale = false;
		void loadKeys().then((list) => {
			if (!stale) setKeys(list);
		});
		return () => {
			stale = true;
		};
	}, []);

	const results = useMemo(() => searchMetrics(keys ?? [], query), [keys, query]);

	return (
		<div className="lb-picker">
			<div className="lb-picker-head">
				<strong>{title}</strong>
				<McPixelButton size="xs" danger onClick={onClose}>
					Close
				</McPixelButton>
			</div>
			<input
				type="search"
				autoFocus
				placeholder="Search: diamond, zombie, crafted, jump..."
				value={query}
				onChange={(e) => setQuery(e.target.value)}
			/>
			<ul className="lb-results">
				{results.map((m) => (
					<li key={m.key}>
						<button onClick={() => onPick(m.key)}>
							<span>{m.label}</span>
							<span className="lb-group">{m.group}</span>
						</button>
					</li>
				))}
			</ul>
			{query !== "" && results.length >= 100 && (
				<p className="lb-group">Only the first 100 results show. Type more to narrow them.</p>
			)}
			{query !== "" && results.length === 0 && (
				<p className="lb-group">{keys ? "No statistic found." : "Loading statistics..."}</p>
			)}
		</div>
	);
}

function Stats() {
	useTitle("The Region - Stats");
	const [params, setParams] = useSearchParams();
	const raw = params.get("columns");
	// The array stays the same until the URL text changes. The fetch effect needs this.
	const custom = useMemo(() => parseColumns(raw), [raw]);
	const [dirChoice, setDirChoice] = useState<"desc" | "asc" | null>(null);
	const [sort, setSort] = useState<string | null>(null);
	const [picker, setPicker] = useState<PickerTarget | null>(null);
	const [showUnlisted, setShowUnlisted] = useState(false);
	const presence = usePresence();

	const query = custom ? `?${new URLSearchParams({ columns: custom.join(",") }).toString()}` : "";
	const { data: board = null, failed } = useLiveJson<Board>(
		`/api/leaderboard${query}`,
		presence.version,
	);

	// The sort key is a choice of the visitor. If it is not a column, use the first column.
	const sortKey =
		sort === "rank"
			? "rank"
			: board && sort && board.columns.some((c) => c.key === sort)
				? sort
				: (board?.columns[0]?.key ?? null);

	const dir = dirChoice ?? defaultDir(sortKey);

	const liveRows = useMemo(() => {
		if (!board) return [];
		const seenAt = board.columns.findIndex((c) => c.key === "total:last_seen");
		const joinedAt = board.columns.findIndex((c) => c.key === "total:last_joined");
		if (!presence.ready || (seenAt === -1 && joinedAt === -1)) return board.rows;
		return board.rows.map((row) => {
			const id = shortId(row.uuid);
			const values = [...row.values];
			if (seenAt !== -1) {
				values[seenAt] = presence.online.has(id)
					? Number.MAX_SAFE_INTEGER
					: (presence.lastSeen[id] ?? values[seenAt]);
			}
			if (joinedAt !== -1) {
				values[joinedAt] = presence.lastJoined[id] ?? values[joinedAt];
			}
			return { ...row, values };
		});
	}, [board, presence]);

	// The browser sorts the rows. A click on a header makes no request.
	const sortedRows = useMemo(() => {
		if (!board || !sortKey) return [];
		if (sortKey === "rank") {
			const sign = dir === "asc" ? 1 : -1;
			return [...liveRows].sort((a, b) => {
				if (a.rank === 0 && b.rank === 0) return a.name.localeCompare(b.name);
				if (a.rank === 0) return 1;
				if (b.rank === 0) return -1;
				return sign * (a.rank - b.rank) || a.name.localeCompare(b.name);
			});
		}
		const index = board.columns.findIndex((c) => c.key === sortKey);
		const sign = dir === "desc" ? 1 : -1;
		const isScore = sortKey.startsWith("score:");
		// A score column sorts by the category position. Position 0 means no position.
		const valueOf = (r: Row) => {
			if (isScore) {
				const place = r.positions[sortKey];
				return place ? -place : -Infinity;
			}
			const v = r.values[index];
			return v === 0 && ZERO_IS_MISSING.has(sortKey) ? Infinity : v;
		};
		return [...liveRows].sort((a, b) => {
			const x = valueOf(a);
			const y = valueOf(b);
			if (x === y) return a.name.localeCompare(b.name);
			return sign * (y > x ? 1 : -1);
		});
	}, [board, liveRows, sortKey, dir]);

	const sortBy = (key: string) => {
		if (key === sortKey) {
			setDirChoice(dir === "desc" ? "asc" : "desc");
		} else {
			setSort(key);
			setDirChoice(null);
		}
	};

	const updateColumns = (next: string[] | null) => {
		if (!next || (sort && sort !== "rank" && !next.includes(sort))) {
			setSort(null);
			setDirChoice(null);
		}
		setParams(next ? { columns: next.join(",") } : {});
	};

	const lowIsBest = sortKey === "rank" || (sortKey !== null && LOW_FIRST.has(sortKey));
	const bestFirst = lowIsBest ? dir === "asc" : dir === "desc";
	const listedCount = sortedRows.filter((r) => r.whitelisted).length;

	const listedRanks = useMemo(() => {
		const map = new Map<string, number>();
		let rank = 0;
		for (const row of sortedRows) {
			if (row.whitelisted) {
				rank++;
				map.set(row.uuid, bestFirst ? rank : listedCount - rank + 1);
			}
		}
		return map;
	}, [sortedRows, bestFirst, listedCount]);

	const visibleRows = useMemo(
		() => (showUnlisted ? sortedRows : sortedRows.filter((r) => r.whitelisted)),
		[sortedRows, showUnlisted],
	);

	const pick = (key: string) => {
		if (board && picker) {
			const current = board.columns.map((c) => c.key);
			if (!current.includes(key)) {
				updateColumns(
					picker.index === null
						? [...current, key]
						: current.map((k, i) => (i === picker.index ? key : k)),
				);
			}
		}
		setPicker(null);
	};

	const remove = (index: number) => {
		if (!board) return;
		updateColumns(board.columns.map((c) => c.key).filter((_, i) => i !== index));
	};

	if (failed && !board) return <p>Leaderboard is not available.</p>;
	if (!board) return <p>Loading leaderboard...</p>;

	return (
		<>
			<h1 className="lb-title">Statistics</h1>

			<div className="lb-actions">
				<McPixelButton
					size="sm"
					onClick={() => setPicker({ index: null })}
					disabled={board.columns.length >= MAX_COLUMNS}
				>
					Add column
				</McPixelButton>
				<McPixelButton
					size="sm"
					danger
					onClick={() => updateColumns(null)}
					disabled={custom === null}
				>
					Reset columns
				</McPixelButton>
				{board.rows.some((r) => !r.whitelisted) && (
					<McPixelButton
						size="sm"
						danger
						active={showUnlisted}
						onClick={() => setShowUnlisted((s) => !s)}
					>
						<span className="lb-toggle-btn">
							<i
								className={`hn ${showUnlisted ? "hn-eye-cross" : "hn-eye"} lb-toggle-icon`}
								aria-hidden="true"
							></i>
							<span>
								<span className="lb-toggle-word">
									<span
										className={showUnlisted ? "is-hidden" : undefined}
										aria-hidden={showUnlisted}
									>
										Show
									</span>
									<span
										className={showUnlisted ? undefined : "is-hidden"}
										aria-hidden={!showUnlisted}
									>
										Hide
									</span>
								</span>
							</span>
						</span>
					</McPixelButton>
				)}
			</div>

			{picker && (
				<Picker
					title={
						picker.index === null
							? "Add a column"
							: `Change "${board.columns[picker.index]?.label ?? "column"}"`
					}
					onPick={pick}
					onClose={() => setPicker(null)}
				/>
			)}

{board.rows.length === 0 ? (
				<p>No player data yet.</p>
			) : visibleRows.length === 0 ? (
				<p>No whitelisted player data yet.</p>
			) : (
				<div className="lb-wrap">
					<table className="lb">
						<thead>
							<tr>
								<th>#</th>
								<th
									aria-sort={
										sortKey === "rank" ? (dir === "desc" ? "descending" : "ascending") : "none"
									}
								>
									<McPixelButton
										size="sm"
										active={sortKey === "rank"}
										onClick={() => sortBy("rank")}
									>
										Player
										<span className="sort-mark" aria-hidden="true">
											{sortKey === "rank" ? (
												<i className={`hn ${dir === "desc" ? "hn-angle-down" : "hn-angle-up"}`}></i>
											) : (
												"-"
											)}
										</span>
									</McPixelButton>
								</th>
								{board.columns.map((col, i) => (
									<th
										key={col.key}
										aria-sort={
											sortKey === col.key ? (dir === "desc" ? "descending" : "ascending") : "none"
										}
									>
										<McPixelButton
											size="sm"
											active={sortKey === col.key}
											onClick={() => sortBy(col.key)}
										>
											{col.label}
											<span className="sort-mark" aria-hidden="true">
												{sortKey === col.key ? (
													<i className={`hn ${dir === "desc" ? "hn-angle-down" : "hn-angle-up"}`}></i>
												) : (
													"-"
												)}
											</span>
										</McPixelButton>
										<div className="lb-tools">
											<McPixelButton
												size="xs"
												aria-label={`Change ${col.label}`}
												onClick={() => setPicker({ index: i })}
											>
												Edit
											</McPixelButton>
											{board.columns.length > 1 && (
												<McPixelButton
													size="xs"
													danger
													aria-label={`Remove ${col.label}`}
													onClick={() => remove(i)}
												>
													×
												</McPixelButton>
											)}
										</div>
									</th>
								))}
							</tr>
						</thead>
						<tbody>
							{visibleRows.map((row) => (
								<tr key={row.uuid} className={row.whitelisted ? undefined : "lb-unlisted"}>
									<td>{row.whitelisted ? listedRanks.get(row.uuid) : "-"}</td>
									<td>
										<div className="lb-player">
											<OnlineDot
												online={presence.online.has(shortId(row.uuid))}
												afk={presence.afk.has(shortId(row.uuid))}
												lines={() => presenceLines(presence, row.uuid)}
											/>
											<Link to={`/user/${encodeURIComponent(row.name)}`} className="lb-name lb-link">
												<Head
													skin={row.skin}
													grey={!row.whitelisted}
												/>
												<span>
													{row.name} <Star uuid={row.uuid} />
												</span>
											</Link>
										</div>
									</td>
									{row.values.map((value, i) => {
										const col = board.columns[i];
										const text =
											col.key === "total:last_seen" &&
											presence.online.has(shortId(row.uuid))
												? "Online"
												: formatMetric(col.kind, value, col.possible)
										return (
											<td key={col.key}>
												{row.whitelisted ? text : <s>{text}</s>}
											</td>
										);
									})}
								</tr>
							))}
						</tbody>
					</table>
				</div>
			)}
		</>
	);
}

export default Stats;