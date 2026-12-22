import { useEffect, useState } from "react";
import { Link } from "react-router";
import Head from "./Head";
import McSelect from "./McSelect";
import { McModal, McPixelButton } from "./mc-ui";
import { tabBackground, useAdvancementBackgrounds } from "../hooks/useAdvancements";

type Item = {
	parent: string | null;
	tab: string;
	title: string;
	description: string;
	icon: string;
	hidden: boolean;
	frame?: string;
};
type Defs = { tabs: { id: string; title: string; icon: string }[]; items: Record<string, Item> };
type Server = {
	players: { uuid: string; name: string; skin: string | null }[];
	// id -> [index in players, time], first unlock first
	done: Record<string, [number, number][]>;
};
type PlayerFilter = "unlocked" | "missing" | "all";

async function getJson<T>(url: string): Promise<T> {
	const res = await fetch(url);
	if (!res.ok) throw new Error("Bad response");
	return res.json() as Promise<T>;
}

const iconClass = (icon: string) => `mc mc-${icon.replace(/_/g, "-")} mc-xl`;

// Rounds down, so 100% shows only when all players have it.
const percentOf = (n: number, total: number) => (total ? Math.floor((n / total) * 100) : 0);

function ServerAdvancements() {
	const [data, setData] = useState<{ defs: Defs; server: Server } | null>(null);
	const [failed, setFailed] = useState(false);
	const [tab, setTab] = useState<string | null>(null);
	const [picked, setPicked] = useState<string | null>(null);
	const [playerFilter, setPlayerFilter] = useState<PlayerFilter>("unlocked");
	useAdvancementBackgrounds();

	useEffect(() => {
		Promise.all([getJson<Defs>("/advancements.json"), getJson<Server>("/api/advancements")])
			.then(([defs, server]) => setData({ defs, server }))
			.catch(() => setFailed(true));
	}, []);

	if (failed) return <p>Server advancements are not available.</p>;
	if (!data) return <p>Loading advancements...</p>;

	const { defs, server } = data;
	const total = server.players.length;
	const countOf = (id: string) => server.done[id]?.length ?? 0;

	// A hidden advancement shows only after a player has it. The same applies to its children.
	const visible = (id: string): boolean => {
		const item = defs.items[id];
		if (item.hidden && countOf(id) === 0) return false;
		return !item.parent || !defs.items[item.parent] || visible(item.parent);
	};

	const ids = Object.keys(defs.items);
	const unlocks = ids.reduce((sum, id) => sum + countOf(id), 0);

	const tabStats: Record<string, { unlocks: number; possible: number }> = {};
	for (const t of defs.tabs) tabStats[t.id] = { unlocks: 0, possible: 0 };
	for (const id of ids) {
		const stat = tabStats[defs.items[id].tab];
		if (!stat) continue;
		stat.unlocks += countOf(id);
		stat.possible += total;
	}

	const tabId = tab ?? defs.tabs[0]?.id ?? "";
	const activeTabDef = defs.tabs.find((t) => t.id === tabId);
	const activeTabStat = tabStats[tabId] ?? { unlocks: 0, possible: 0 };

	const shown = ids
		.filter((id) => defs.items[id].tab === tabId && visible(id))
		.sort((a, b) => countOf(b) - countOf(a) || defs.items[a].title.localeCompare(defs.items[b].title));
	const selected = picked ? defs.items[picked] : null;
	const holders = picked ? (server.done[picked] ?? []) : [];
	const holderSet = new Set(holders.map(([index]) => index));
	const missing = server.players.filter((_, index) => !holderSet.has(index));
	const pickedPercent = percentOf(holders.length, total);
	const iconState =
		total > 0 && holders.length === total
			? "both"
			: holders.length > 0
				? "me"
				: "none";

	const hasFilter = holders.length > 0 && missing.length > 0;
	const filterOptions = [
		{ value: "unlocked", label: `Unlocked (${holders.length})` },
		{ value: "missing", label: `Missing (${missing.length})` },
		{ value: "all", label: `All (${total})` },
	];

	const showHolders =
		holders.length > 0 && (!hasFilter || playerFilter === "unlocked" || playerFilter === "all");
	const showMissing =
		missing.length > 0 && (!hasFilter || playerFilter === "missing" || playerFilter === "all");

	const openAdvancement = (id: string) => {
		setPicked(id);
		setPlayerFilter("unlocked");
	};

	const closeAdvancement = () => {
		setPicked(null);
		setPlayerFilter("unlocked");
	};

	return (
		<section>
			<h2>Server advancements</h2>
			<p className="lb-note">
				Total unlocks: {unlocks.toLocaleString()} of {(ids.length * total).toLocaleString()} (
				{percentOf(unlocks, ids.length * total)}%). Select a box to see who has what.
			</p>

			<div className="advancements-board">
				<div className="adv-tabs" role="tablist" aria-label="Advancement categories">
					{defs.tabs.map((t) => {
						const stat = tabStats[t.id] ?? { unlocks: 0, possible: 0 };
						const isActive = t.id === tabId;
						const label = `${t.title} (${percentOf(stat.unlocks, stat.possible)}%)`;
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
							{activeTabStat.unlocks.toLocaleString()}/{activeTabStat.possible.toLocaleString()} (
							{percentOf(activeTabStat.unlocks, activeTabStat.possible)}%)
						</span>
					</div>

					<div className="srv-grid" role="tabpanel" aria-label={activeTabDef?.title} style={{ backgroundImage: `url("${tabBackground(tabId)}")` }}>
						{shown.map((id) => {
							const item = defs.items[id];
							const count = countOf(id);
							const percent = percentOf(count, total);
							return (
								<button
									key={id}
									type="button"
									className={`srv-box${total > 0 && count === total ? " full" : ""}`}
									style={{ backgroundSize: `100% ${percent}%` }}
									onClick={() => openAdvancement(id)}
								>
									<span className={iconClass(item.icon)} aria-hidden="true"></span>
									<span>{item.title}</span>
									<span>
										{percent}% ({count}/{total})
									</span>
								</button>
							);
						})}
					</div>
				</div>
			</div>

		<McModal
				open={picked !== null}
				title={selected?.title ?? ""}
				onClose={closeAdvancement}
				footer={
					<McPixelButton size="sm" onClick={closeAdvancement}>
						Close
					</McPixelButton>
				}
			>
				{selected && (
					<div
						className="srv-modal-hero"
						style={{ backgroundImage: `url("${tabBackground(selected.tab)}")` }}
					>
						<div className="srv-modal-hero-inner">
							<div className="srv-modal-top">
								<div
									className={`adv-node srv-modal-icon adv-${selected.frame ?? "task"} adv-${iconState}`}
									aria-hidden="true"
								>
									<span className={iconClass(selected.icon)}></span>
								</div>
								<p className="srv-modal-desc">{selected.description}</p>
							</div>
							<div
								className="srv-modal-progress"
								style={{ backgroundSize: `${pickedPercent}% 100%` }}
							>
								{holders.length} of {total} players ({pickedPercent}%)
							</div>
						</div>
					</div>
				)}

				{hasFilter && (
					<McSelect
						label="Show"
						value={playerFilter}
						options={filterOptions}
						onChange={(next) => setPlayerFilter(next as PlayerFilter)}
					/>
				)}

				{(showHolders || showMissing) && (
					<ul className={`srv-players${hasFilter ? "" : " is-spaced"}`}>
						{showHolders &&
							holders.map(([index, time], pos) => {
								const player = server.players[index];
								return (
									<li key={player.uuid} className="srv-player-row">
										<Link
											to={`/user/${encodeURIComponent(player.name)}`}
											className="lb-name lb-link"
										>
											<Head src={player.skin ? `/api/skin/${player.skin}` : null} />
											<span>{player.name}</span>
										</Link>
										<span className="srv-player-meta">
											{pos === 0 && time > 0 && holders.length > 1 && (
												<span className="rank rank-1" title="First on the server">
													1st
												</span>
											)}
											<span className="lb-group">
												{time ? new Date(time).toLocaleDateString() : "date unknown"}
											</span>
										</span>
									</li>
								);
							})}
						{showMissing &&
							missing.map((player) => (
								<li key={player.uuid} className="srv-player-row is-missing">
									<Link
										to={`/user/${encodeURIComponent(player.name)}`}
										className="lb-name lb-link"
									>
										<Head src={player.skin ? `/api/skin/${player.skin}` : null} grey />
										<span>{player.name}</span>
									</Link>
									<span className="srv-player-meta lb-group">locked</span>
								</li>
							))}
					</ul>
				)}
			</McModal>
		</section>
	);
}

export default ServerAdvancements;