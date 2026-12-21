import {
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
	type PointerEvent as ReactPointerEvent,
} from "react";
import { Link, useSearchParams } from "react-router";
import { McPixelButton } from "./mc-ui";
import {
	loadDefs,
	loadNames,
	tabBackground,
	useAdvancementBackgrounds,
	type AdvDefs,
} from "../hooks/useAdvancements";

type Done = Record<string, number>;
type Mark = "me" | "other" | "both" | "none";
type View = { x: number; y: number; zoom: number };
type Bounds = { minX: number; maxX: number; minY: number; maxY: number };

export type AdvProfile = {
	name: string;
	advancements: { done: Done; rank: number; players: number };
};

const STEP_X = 64;
const STEP_Y = 52;
const NODE = 40;
const HEIGHT = 420;
const BG_TILE = 32;
const MIN_ZOOM = 0.5;
const MAX_ZOOM = 2;
const START: View = { x: 0, y: HEIGHT / 2 - NODE / 2, zoom: 1 };

const clampZoom = (z: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));

function clampView(v: View, bounds: Bounds | null, viewWidth: number): View {
	const zoom = clampZoom(v.zoom);
	if (!bounds || viewWidth === 0) return { x: v.x, y: v.y, zoom };
	const minX = viewWidth / 2 - bounds.maxX * zoom;
	const maxX = viewWidth / 2 - bounds.minX * zoom;
	const minY = HEIGHT / 2 - bounds.maxY * zoom;
	const maxY = HEIGHT / 2 - bounds.minY * zoom;
	return {
		x: Math.min(maxX, Math.max(minX, v.x)),
		y: Math.min(maxY, Math.max(minY, v.y)),
		zoom,
	};
}

const iconClass = (icon: string) => `mc mc-${icon.replace(/_/g, "-")} mc-xl`;

const markOf = (id: string, me: Done, other: Done | null): Mark => {
	const a = id in me;
	const b = other !== null && id in other;
	if (a && b) return "both";
	return a ? "me" : b ? "other" : "none";
};

const day = (ms: number | undefined) =>
	ms ? new Date(ms).toLocaleString() : "date unknown";

function Advancements({ profile }: { profile: AdvProfile }) {
	const [params, setParams] = useSearchParams();
	const vs = params.get("vs");
	const [defs, setDefs] = useState<AdvDefs | null>(null);
	const [failed, setFailed] = useState(false);
	const [names, setNames] = useState<string[]>([]);
	const [other, setOther] = useState<AdvProfile | null>(null);
	const [bad, setBad] = useState<string | null>(null);
	const [tab, setTab] = useState<string | null>(null);
	const [views, setViews] = useState<Record<string, View>>({});
	const [viewWidth, setViewWidth] = useState(0);
	const [picked, setPicked] = useState<string | null>(null);
	const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
	const windowRef = useRef<HTMLDivElement>(null);
	const layerRef = useRef<HTMLDivElement>(null);
	const pointers = useRef<Map<number, { x: number; y: number }>>(new Map());
	const drag = useRef<{
		px: number;
		py: number;
		ox: number;
		oy: number;
		moved: boolean;
	} | null>(null);
	const pinch = useRef<{
		startDist: number;
		startMidX: number;
		startMidY: number;
		startView: View;
	} | null>(null);

	useAdvancementBackgrounds();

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

	useLayoutEffect(() => {
		const el = windowRef.current;
		if (!el) return;
		const update = () => setViewWidth(el.clientWidth);
		update();
		const ro = new ResizeObserver(update);
		ro.observe(el);
		return () => ro.disconnect();
	}, [defs]);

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

	const bounds = useMemo<Bounds | null>(() => {
		if (!defs || tabIds.length === 0) return null;
		let minX = Infinity;
		let maxX = -Infinity;
		let minY = Infinity;
		let maxY = -Infinity;
		for (const id of tabIds) {
			const item = defs.items[id];
			const left = item.x * STEP_X;
			const top = item.y * STEP_Y;
			if (left < minX) minX = left;
			if (left + NODE > maxX) maxX = left + NODE;
			if (top < minY) minY = top;
			if (top + NODE > maxY) maxY = top + NODE;
		}
		return { minX, maxX, minY, maxY };
	}, [defs, tabIds]);

	const defaultView = useMemo<View>(() => {
		if (!bounds || viewWidth === 0) return START;
		const centerX = (bounds.minX + bounds.maxX) / 2;
		const centerY = (bounds.minY + bounds.maxY) / 2;
		return {
			x: Math.round(viewWidth / 2 - centerX),
			y: Math.round(HEIGHT / 2 - centerY),
			zoom: 1,
		};
	}, [bounds, viewWidth]);

	const view = useMemo(
		() => clampView(views[tabId] ?? defaultView, bounds, viewWidth),
		[views, tabId, defaultView, bounds, viewWidth],
	);

	const liveViewRef = useRef<View>(view);
	useLayoutEffect(() => {
		if (!drag.current && !pinch.current) {
			liveViewRef.current = view;
		}
	}, [view]);

	const applyDomView = (v: View) => {
		if (windowRef.current) {
			windowRef.current.style.backgroundPosition = `${v.x}px ${v.y}px`;
			const tile = BG_TILE * v.zoom;
			windowRef.current.style.backgroundSize = `${tile}px ${tile}px`;
		}
		if (layerRef.current) {
			layerRef.current.style.transform = `translate(${v.x}px, ${v.y}px) scale(${v.zoom})`;
		}
	};

	useEffect(() => {
		const el = windowRef.current;
		if (!el) return;
		const onWheel = (e: WheelEvent) => {
			const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
			if (dy === 0) return;
			e.preventDefault();
			const rect = el.getBoundingClientRect();
			const px = e.clientX - rect.left;
			const py = e.clientY - rect.top;
			const cur = liveViewRef.current;
			const sensitivity = e.ctrlKey ? 0.01 : 0.0015;
			const nextZoom = clampZoom(cur.zoom * Math.exp(-dy * sensitivity));
			if (nextZoom === cur.zoom) return;
			const scale = nextZoom / cur.zoom;
			const next = clampView(
				{
					x: px - (px - cur.x) * scale,
					y: py - (py - cur.y) * scale,
					zoom: nextZoom,
				},
				bounds,
				viewWidth,
			);
			liveViewRef.current = next;
			applyDomView(next);
			setViews((prev) => ({ ...prev, [tabId]: next }));
		};
		el.addEventListener("wheel", onWheel, { passive: false });
		return () => el.removeEventListener("wheel", onWheel);
	}, [defs, tabId, bounds, viewWidth]);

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
	const selected = picked && tabIds.includes(picked) ? defs.items[picked] : null;
	const activeTabDef = defs.tabs.find((t) => t.id === tabId);
	const activeTabCount = tabCounts[tabId] ?? { done: 0, total: 0 };

	const onDown = (e: ReactPointerEvent<HTMLDivElement>) => {
		pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
		if (pointers.current.size === 1) {
			const cur = liveViewRef.current;
			drag.current = {
				px: e.clientX,
				py: e.clientY,
				ox: cur.x,
				oy: cur.y,
				moved: false,
			};
		} else if (pointers.current.size === 2) {
			drag.current = null;
			const [p1, p2] = [...pointers.current.values()];
			const rect = e.currentTarget.getBoundingClientRect();
			pinch.current = {
				startDist: Math.max(1, Math.hypot(p2.x - p1.x, p2.y - p1.y)),
				startMidX: (p1.x + p2.x) / 2 - rect.left,
				startMidY: (p1.y + p2.y) / 2 - rect.top,
				startView: liveViewRef.current,
			};
			e.currentTarget.setPointerCapture(e.pointerId);
		}
	};

	const onMove = (e: ReactPointerEvent<HTMLDivElement>) => {
		if (pointers.current.has(e.pointerId)) {
			pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
		}
		const p = pinch.current;
		if (p && pointers.current.size >= 2) {
			const [p1, p2] = [...pointers.current.values()];
			const rect = e.currentTarget.getBoundingClientRect();
			const dist = Math.max(1, Math.hypot(p2.x - p1.x, p2.y - p1.y));
			const midX = (p1.x + p2.x) / 2 - rect.left;
			const midY = (p1.y + p2.y) / 2 - rect.top;
			const nextZoom = clampZoom(p.startView.zoom * (dist / p.startDist));
			const scale = nextZoom / p.startView.zoom;
			const next = clampView(
				{
					x: midX - (p.startMidX - p.startView.x) * scale,
					y: midY - (p.startMidY - p.startView.y) * scale,
					zoom: nextZoom,
				},
				bounds,
				viewWidth,
			);
			liveViewRef.current = next;
			applyDomView(next);
			return;
		}
		const d = drag.current;
		if (!d) return;
		const dx = e.clientX - d.px;
		const dy = e.clientY - d.py;
		if (!d.moved) {
			if (Math.hypot(dx, dy) < 5) return;
			d.moved = true;
			e.currentTarget.setPointerCapture(e.pointerId);
		}
		const next = clampView(
			{ x: d.ox + dx, y: d.oy + dy, zoom: liveViewRef.current.zoom },
			bounds,
			viewWidth,
		);
		liveViewRef.current = next;
		applyDomView(next);
	};

	const onUp = (e: ReactPointerEvent<HTMLDivElement>) => {
		pointers.current.delete(e.pointerId);
		if (pinch.current) {
			if (pointers.current.size < 2) {
				const committed = liveViewRef.current;
				pinch.current = null;
				setViews((prev) => ({ ...prev, [tabId]: committed }));
				if (pointers.current.size === 1) {
					const [remaining] = [...pointers.current.values()];
					drag.current = {
						px: remaining.x,
						py: remaining.y,
						ox: committed.x,
						oy: committed.y,
						moved: true,
					};
				}
			}
			return;
		}
		const d = drag.current;
		drag.current = null;
		if (d?.moved) {
			const committed = liveViewRef.current;
			setViews((prev) => ({ ...prev, [tabId]: committed }));
		}
	};

	const zoomBy = (factor: number) => {
		const cur = liveViewRef.current;
		const nextZoom = clampZoom(cur.zoom * factor);
		if (nextZoom === cur.zoom) return;
		const scale = nextZoom / cur.zoom;
		const cx = viewWidth / 2;
		const cy = HEIGHT / 2;
		const next = clampView(
			{
				x: cx - (cx - cur.x) * scale,
				y: cy - (cy - cur.y) * scale,
				zoom: nextZoom,
			},
			bounds,
			viewWidth,
		);
		liveViewRef.current = next;
		setViews((prev) => ({ ...prev, [tabId]: next }));
	};

	const center = () => {
		liveViewRef.current = defaultView;
		setViews((prev) => Object.fromEntries(Object.entries(prev).filter(([k]) => k !== tabId)));
	};

	return (
		<section>
			<p className="server-rank">
				{profile.name}: {myCount} of {total} ({percent(myCount)}%)
				<span className="lb-group">
					{" "}
					|{" "}
					<Link to="/stats?columns=total:advancements" className="lb-group lb-rank-link">
						Rank #{profile.advancements.rank} of {profile.advancements.players}
					</Link>
				</span>
			</p>
			{active && them && (
				<p className="server-rank">
					{active.name}: {themCount} of {total} ({percent(themCount)}%)
					<span className="lb-group">
						{" "}
						|{" "}
						<Link to="/stats?columns=total:advancements" className="lb-group lb-rank-link">
							Rank #{active.advancements.rank} of {active.advancements.players}
						</Link>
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

			<div className="advancements-board">
				<div className="adv-tabs" role="tablist" aria-label="Advancement categories">
					{defs.tabs.map((t) => {
						const count = tabCounts[t.id] ?? { done: 0, total: 0 };
						const isActive = t.id === tabId;
						const label = `${t.title} (${count.done}/${count.total})`;
						return (
							<button
								key={t.id}
								type="button"
								role="tab"
								aria-selected={isActive}
								aria-label={label}
								title={label}
								className={`adv-tab${isActive ? " active" : ""}`}
								onClick={() => setTab(t.id)}
							>
								<span className={iconClass(t.icon)} aria-hidden="true"></span>
							</button>
						);
					})}
				</div>

				<div className="advancements-frame">
					<div className="advancements-header">
						<span className="advancements-title">{activeTabDef?.title ?? ""}</span>
						<span className="advancements-count">
							{activeTabCount.done}/{activeTabCount.total}
						</span>
					</div>

					<div
						ref={windowRef}
						className="adv-window"
						style={{
							height: HEIGHT,
							backgroundImage: `url("${tabBackground(tabId)}")`,
							backgroundPosition: `${view.x}px ${view.y}px`,
							backgroundSize: `${BG_TILE * view.zoom}px ${BG_TILE * view.zoom}px`,
						}}
						onPointerDown={onDown}
						onPointerMove={onMove}
						onPointerUp={onUp}
						onPointerCancel={onUp}
					>
						<div
							ref={layerRef}
							className="adv-layer"
							style={{
								transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})`,
							}}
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
											key={`${id}-bg`}
											d={`M${x1} ${y1}H${mid}V${y2}H${x2}`}
											className="adv-line-bg"
										/>
									);
								})}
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
				</div>
			</div>

			<div className="adv-actions">
				<McPixelButton
					size="xs"
					aria-label="Zoom out"
					disabled={view.zoom <= MIN_ZOOM}
					onClick={() => zoomBy(1 / 1.25)}
				>
					-
				</McPixelButton>
				<span className="adv-zoom-label">{Math.round(view.zoom * 100)}%</span>
				<McPixelButton
					size="xs"
					aria-label="Zoom in"
					disabled={view.zoom >= MAX_ZOOM}
					onClick={() => zoomBy(1.25)}
				>
					+
				</McPixelButton>
				<McPixelButton size="xs" onClick={center}>
					Center
				</McPixelButton>
				<span className="lb-group">Drag to move, scroll or pinch to zoom.</span>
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