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
	const drag = useRef<{ px: number; py: number; ox: number; oy: number; moved: boolean } | null>(
		null,
	);

	useEffect(() => {
		fetch("/advancements.json")
			.then((res) => {
				if (!res.ok) throw new Error("Bad response");
				return res.json() as Promise<Defs>;
			})
			.then(setDefs)
			.catch(() => setFailed(true));
	}, []);

	useEffect(() => {
		fetch("/api/leaderboard")
			.then((res) => res.json() as Promise<{ rows: { name: string; whitelisted: boolean }[] }>)
			.then((data) =>
				setNames(data.rows.filter((r) => r.whitelisted).map((r) => r.name).sort()),
			)
			.catch(() => setNames([]));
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

	if (failed) return <p>The advancement list is not available.</p>;
	if (!defs) return <p>Loading advancements...</p>;

	const ids = Object.keys(defs.items);
	const total = ids.length;
	const countOf = (done: Done) => ids.filter((id) => id in done).length;
	const percent = (n: number) => Math.round((n / total) * 100);
	const myCount = countOf(me);

	const tabId = tab ?? defs.tabs[0]?.id ?? "";
	const offset = offsets[tabId] ?? START;
	const tabIds = ids.filter((id) => defs.items[id].tab === tabId && visible.has(id));
	const selected = picked && tabIds.includes(picked) ? defs.items[picked] : null;

	const onDown = (e: ReactPointerEvent<HTMLDivElement>) => {
		drag.current = { px: e.clientX, py: e.clientY, ox: offset.x, oy: offset.y, moved: false };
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
		setOffsets((o) => ({ ...o, [tabId]: { x: d.ox + dx, y: d.oy + dy } }));
	};
	const onUp = () => {
		drag.current = null;
	};

	const center = () =>
		setOffsets((o) => Object.fromEntries(Object.entries(o).filter(([k]) => k !== tabId)));

	const groups = them
		? [
				{ label: `Only ${profile.name} has`, mark: "me" as Mark },
				{ label: `Only ${active?.name ?? ""} has`, mark: "other" as Mark },
				{ label: "Neither has", mark: "none" as Mark },
			]
		: [{ label: "Left to unlock", mark: "none" as Mark }];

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
					{active.name}: {countOf(them)} of {total} ({percent(countOf(them))}%)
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
					const own = ids.filter((id) => defs.items[id].tab === t.id);
					return (
						<McPixelButton
							key={t.id}
							size="sm"
							active={t.id === tabId}
							onClick={() => setTab(t.id)}
						>
							<span className={iconClass(t.icon)} aria-hidden="true"></span>
							{t.title} {own.filter((id) => id in me).length}/{own.length}
						</McPixelButton>
					);
				})}
			</div>

			<div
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
				<div className="adv-layer" style={{ transform: `translate(${offset.x}px, ${offset.y}px)` }}>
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

			{groups.map((g) => {
				const list = ids.filter((id) => visible.has(id) && markOf(id, me, them) === g.mark);
				return (
					<details key={g.label}>
						<summary>
							{g.label} ({list.length})
						</summary>
						<ul className="adv-list">
							{list.map((id) => {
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
					</details>
				);
			})}
		</section>
	);
}

export default Advancements;