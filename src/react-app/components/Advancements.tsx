import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { useSearchParams } from "react-router";
import { McPixelButton } from "./mc-ui";

type Item = {
	parent: string | null;
	tab: string;
	title: string;
	description: string;
	icon: string;
	frame: string;
	hidden: boolean;
	x: number;
	y: number;
};
type Defs = {
	tabs: { id: string; title: string; icon: string }[];
	items: Record<string, Item>;
};
type Done = Record<string, number>;
type Mark = "me" | "other" | "both" | "none";
type Offset = { x: number; y: number };

export type AdvProfile = {
	name: string;
	advancements: { done: Done; rank: number; players: number };
};

const STEP_X = 64;
const STEP_Y = 52;
const NODE = 40;
const HEIGHT = 420;
const START: Offset = { x: 24, y: HEIGHT / 2 - NODE / 2 };

const iconClass = (icon: string) => `mc mc-${icon.replace(/_/g, "-")} mc-xl`;

const markOf = (id: string, me: Done, other: Done | null): Mark => {
	const a = id in me;
	const b = other !== null && id in other;
	if (a && b) return "both";
	return a ? "me" : b ? "other" : "none";
};

const day = (ms: number | undefined) =>
	ms ? new Date(ms).toLocaleDateString() : "date unknown";

let defsCache: Promise<Defs> | null = null;
function loadDefs(): Promise<Defs> {
	if (!defsCache) {
		defsCache = fetch("/advancements.json")
			.then((res) => {
				if (!res.ok) throw new Error("Bad response");
				return res.json() as Promise<Defs>;
			})
			.catch((err) => {
				defsCache = null;
				throw err;
			});
	}
	return defsCache;
}

let namesCache: Promise<string[]> | null = null;
let namesLoadedAt = 0;
function loadNames(): Promise<string[]> {
	if (!namesCache || Date.now() - namesLoadedAt > 60_000) {
		namesLoadedAt = Date.now();
		namesCache = fetch("/api/names")
			.then((res) => {
				if (!res.ok) throw new Error("Bad response");
				return res.json() as Promise<{ names: string[] }>;
			})
			.then((data) => data.names)
			.catch(() => {
				namesLoadedAt = 0;
				return [];
			});
	}
	return namesCache;
}

function Advancements({ profile }: { profile: AdvProfile }) {
	const [params, setParams] = useSearchParams();
	const vs = params.get("vs");
	const [defs, setDefs] = useState<Defs | null>(null);
	const [failed, setFailed] = useState(false);
	const [names, setNames] = useState<string[]>([]);
	const [other, setOther] = useState<AdvProfile | null>(null);
	const [bad, setBad] = useState<string | null>(null);
	const [tab, setTab] = useState<string | null>(null);
	const [offsets, setOffsets] = useState<Record<string, Offset>>({});
	const [picked, setPicked] = useState<string | null>(null);
	const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
	const windowRef = useRef<HTMLDivElement>(null);
	const layerRef = useRef<HTMLDivElement>(null);
	const drag = useRef<{
		px: number;
		py: number;
		ox: number;
		oy: number;
		x: number;
		y: number;
		moved: boolean;
	} | null>(null);

	useEffect(() => {
		let stale = false;
		loadDefs()
			.then((data) => {
				if (!stale) setDefs(data);
			})
			.catch(() => {
				if (!stale) setFailed(true);
			});
		return () => {
			stale = true;
		};
	}, []);

	useEffect(() => {
		let stale = false;
		void loadNames().then((list) => {
			if (!stale) setNames(list);
		});
		return () => {
			stale = true;
		};
	}, []);

	useEffect(() => {
		if (!vs) return;
		let stale = false;
		fetch(`/api/users/${encodeURIComponent(vs)}`)
			.then((res) => {
				if (res.status === 404) return null;
				if (!res.ok) throw new Error("Bad response");
				return res.json() as Promise<AdvProfile>;
			})
			.then((data) => {
				if (stale) return;
				if (data) setOther(data);
				else setBad(vs);
			})
			.catch(() => {
				if (!stale) setBad(vs);
			});
		return () => {
			stale = true;
		};
	}, [vs]);

	const active =
		vs && other && other.name.toLowerCase() === vs.toLowerCase() ? other : null;
	const me = profile.advancements.done;
	const them = active ? active.advancements.done : null;

	// Hidden advancements show only after a player has finished them.
	// A child of a hidden advancement stays hidden too.
	const visible = useMemo(() => {
		const result = new Set<string>();
		if (!defs) return result;
		const memo = new Map<string, boolean>();
		const check = (id: string): boolean => {
			const known = memo.get(id);
			if (known !== undefined) return known;
			const item = defs.items[id];
			let ok = true;
			if (item.hidden && !(id in me) && !(them && id in them)) ok = false;
			else if (item.parent && defs.items[item.parent]) ok = check(item.parent);
			memo.set(id, ok);
			return ok;
		};
		for (const id of Object.keys(defs.items)) if (check(id)) result.add(id);
		return result;
	}, [defs, me, them]);

	const ids = useMemo(() => (defs ? Object.keys(defs.items) : []), [defs]);
	const total = ids.length;
	const myCount = useMemo(() => ids.filter((id) => id in me).length, [ids, me]);
	const themCount = useMemo(
		() => (them ? ids.filter((id) => id in them).length : 0),
		[ids, them],
	);

	const tabCounts = useMemo(() => {
		const counts: Record<string, { done: number; total: number }> = {};
		if (!defs) return counts;
		for (const t of defs.tabs) counts[t.id] = { done: 0, total: 0 };
		for (const id of ids) {
			const c = counts[defs.items[id].tab];
			if (!c) continue;
			c.total++;
			if (id in me) c.done++;
		}
		return counts;
	}, [defs, ids, me]);

	const tabId = tab ?? defs?.tabs[0]?.id ?? "";
	const tabIds = useMemo(
		() => (defs ? ids.filter((id) => defs.items[id].tab === tabId && visible.has(id)) : []),
		[defs, ids, tabId, visible],
	);

	const grouped = useMemo(() => {
		const specs = them
			? [
					{ label: `Only ${profile.name} has`, mark: "me" as Mark },
					{ label: `Only ${active?.name ?? ""} has`, mark: "other" as Mark },
					{ label: "Neither has", mark: "none" as Mark },
				]
			: [{ label: "Left to unlock", mark: "none" as Mark }];
		return specs.map((g) => ({
			...g,
			list: ids.filter((id) => visible.has(id) && markOf(id, me, them) === g.mark),
		}));
	}, [ids, visible, me, them, profile.name, active?.name]);

	if (failed) return <p>The advancement list is not available.</p>;
	if (!defs) return <p>Loading advancements...</p>;

	const percent = (n: number) => Math.round((n / total) * 100);
	const offset = offsets[tabId] ?? START;
	const selected = picked && tabIds.includes(picked) ? defs.items[picked] : null;

	const onDown = (e: ReactPointerEvent<HTMLDivElement>) => {
		drag.current = {
			px: e.clientX,
			py: e.clientY,
			ox: offset.x,
			oy: offset.y,
			x: offset.x,
			y: offset.y,
			moved: false,
		};
	};
	const onMove = (e: ReactPointerEvent<HTMLDivElement>) => {
		const d = drag.current;
		if (!d) return;
		const dx = e.clientX - d.px;
		const dy = e.clientY - d.py;
		if (!d.moved) {
			if (Math.hypot(dx, dy) < 5) return;
			d.moved = true;
			e.currentTarget.setPointerCapture(e.pointerId);
		}
		d.x = d.ox + dx;
		d.y = d.oy + dy;
		if (windowRef.current) {
			windowRef.current.style.backgroundPosition = `${d.x}px ${d.y}px`;
		}
		if (layerRef.current) {
			layerRef.current.style.transform = `translate(${d.x}px, ${d.y}px)`;
		}
	};
	const onUp = () => {
		const d = drag.current;
		drag.current = null;
		if (d?.moved) {
			const { x, y } = d;
			setOffsets((o) => ({ ...o, [tabId]: { x, y } }));
		}
	};

	const center = () =>
		setOffsets((o) => Object.fromEntries(Object.entries(o).filter(([k]) => k !== tabId)));

	return (
		<section>
			<h2>Advancements</h2>
			<p className="server-rank">
				{profile.name}: {myCount} of {total} ({percent(myCount)}%)
				<span className="lb-group">
					{" "}
					| Rank #{profile.advancements.rank} of {profile.advancements.players}
				</span>
			</p>
			{active && them && (
				<p className="server-rank">
					{active.name}: {themCount} of {total} ({percent(themCount)}%)
					<span className="lb-group">
						{" "}
						| Rank #{active.advancements.rank} of {active.advancements.players}
					</span>
				</p>
			)}

			<label className="lb-select">
				Compare with{" "}
				<select
					value={vs ?? ""}
					onChange={(e) => setParams(e.target.value ? { vs: e.target.value } : {})}
				>
					<option value="">Nobody</option>
					{names
						.filter((n) => n.toLowerCase() !== profile.name.toLowerCase())
						.map((n) => (
							<option key={n} value={n}>
								{n}
							</option>
						))}
				</select>
			</label>
			{vs && bad === vs && <p className="lb-note">No player named {vs} was found.</p>}

			<div className="adv-tabs">
				{defs.tabs.map((t) => {
					const count = tabCounts[t.id] ?? { done: 0, total: 0 };
					return (
						<McPixelButton
							key={t.id}
							size="sm"
							active={t.id === tabId}
							onClick={() => setTab(t.id)}
						>
							<span className={iconClass(t.icon)} aria-hidden="true"></span>
							{t.title} {count.done}/{count.total}
						</McPixelButton>
					);
				})}
			</div>

			<div
				ref={windowRef}
				className="adv-window"
				style={{
					height: HEIGHT,
					backgroundPosition: `${offset.x}px ${offset.y}px`,
				}}
				onPointerDown={onDown}
				onPointerMove={onMove}
				onPointerUp={onUp}
				onPointerCancel={onUp}
			>
				<div
					ref={layerRef}
					className="adv-layer"
					style={{ transform: `translate(${offset.x}px, ${offset.y}px)` }}
				>
					<svg className="adv-lines" width="1" height="1" aria-hidden="true">
						{tabIds.map((id) => {
							const item = defs.items[id];
							const parent = item.parent ? defs.items[item.parent] : undefined;
							if (!parent) return null;
							const x1 = parent.x * STEP_X + NODE / 2;
							const y1 = parent.y * STEP_Y + NODE / 2;
							const x2 = item.x * STEP_X + NODE / 2;
							const y2 = item.y * STEP_Y + NODE / 2;
							const mid = (x1 + x2) / 2;
							return (
								<path
									key={id}
									d={`M${x1} ${y1}H${mid}V${y2}H${x2}`}
									className={`adv-line adv-line-${markOf(id, me, them)}`}
								/>
							);
						})}
					</svg>
					{tabIds.map((id) => {
						const item = defs.items[id];
						const mark = markOf(id, me, them);
						return (
							<button
								key={id}
								type="button"
								className={`adv-node adv-${item.frame} adv-${mark}`}
								style={{ left: item.x * STEP_X, top: item.y * STEP_Y }}
								aria-label={`${item.title}: ${mark === "none" ? "locked" : "unlocked"}`}
								onPointerEnter={() => setPicked(id)}
								onFocus={() => setPicked(id)}
								onClick={() => setPicked(id)}
							>
								<span className={iconClass(item.icon)} aria-hidden="true"></span>
							</button>
						);
					})}
				</div>

				{selected && picked && (
					<div className="adv-info">
						<strong>{selected.title}</strong>
						<div>{selected.description}</div>
						<div className="lb-group">
							{profile.name}: {picked in me ? `unlocked, ${day(me[picked])}` : "locked"}
							{them && active && (
								<>
									{" | "}
									{active.name}: {picked in them ? `unlocked, ${day(them[picked])}` : "locked"}
								</>
							)}
						</div>
					</div>
				)}
			</div>

			<div className="adv-actions">
				<McPixelButton size="xs" onClick={center}>
					Center
				</McPixelButton>
				<span className="lb-group">Drag the window to move it.</span>
			</div>

			<div className="adv-legend">
				{them ? (
					<>
						<span><i className="adv-swatch adv-both"></i> Both</span>
						<span><i className="adv-swatch adv-me"></i> Only {profile.name}</span>
						<span><i className="adv-swatch adv-other"></i> Only {active?.name}</span>
						<span><i className="adv-swatch adv-none"></i> Neither</span>
					</>
				) : (
					<>
						<span><i className="adv-swatch adv-me"></i> Unlocked</span>
						<span><i className="adv-swatch adv-none"></i> Locked</span>
					</>
				)}
			</div>

			{grouped.map((g) => {
				const isOpen = !!openGroups[g.label];
				return (
					<details
						key={g.label}
						open={isOpen}
						onToggle={(e) => {
							const open = e.currentTarget.open;
							setOpenGroups((prev) =>
								prev[g.label] === open ? prev : { ...prev, [g.label]: open },
							);
						}}
					>
						<summary>
							{g.label} ({g.list.length})
						</summary>
						{isOpen && (
							<ul className="adv-list">
								{g.list.map((id) => {
									const item = defs.items[id];
									return (
										<li key={id}>
											<span className={iconClass(item.icon)} aria-hidden="true"></span>{" "}
											<strong>{item.title}</strong>
											<span className="lb-group"> | {item.description}</span>
										</li>
									);
								})}
							</ul>
						)}
					</details>
				);
			})}
		</section>
	);
}

export default Advancements;