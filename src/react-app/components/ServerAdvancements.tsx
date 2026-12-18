import { useEffect, useState } from "react";
import { Link } from "react-router";
import Head from "./Head";
import { McModal, McPixelButton } from "./mc-ui";

type Item = {
	parent: string | null;
	tab: string;
	title: string;
	description: string;
	icon: string;
	hidden: boolean;
};
type Defs = { tabs: { id: string; title: string; icon: string }[]; items: Record<string, Item> };
type Server = {
	players: { uuid: string; name: string; skin: string | null }[];
	// id -> [index in players, time], first unlock first
	done: Record<string, [number, number][]>;
};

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
    const [showMissing, setShowMissing] = useState(false);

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
	const tabId = tab ?? defs.tabs[0]?.id;
	const shown = ids
		.filter((id) => defs.items[id].tab === tabId && visible(id))
		.sort((a, b) => countOf(b) - countOf(a) || defs.items[a].title.localeCompare(defs.items[b].title));
	const selected = picked ? defs.items[picked] : null;
	const holders = picked ? (server.done[picked] ?? []) : [];
    const holderSet = new Set(holders.map(([index]) => index));
    const missing = server.players.filter((_, index) => !holderSet.has(index));

	return (
		<section>
			<h2>Server advancements</h2>
			<p className="lb-note">
				Total unlocks: {unlocks.toLocaleString()} of {(ids.length * total).toLocaleString()} (
				{percentOf(unlocks, ids.length * total)}%). Select a box to see who has what.
			</p>

			<div className="adv-tabs">
				{defs.tabs.map((t) => (
					<McPixelButton key={t.id} size="sm" active={t.id === tabId} onClick={() => setTab(t.id)}>
                        <span className={iconClass(t.icon)} aria-hidden="true"></span>
						{t.title}
					</McPixelButton>
				))}
			</div>

			<div className="srv-grid">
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
							onClick={() => setPicked(id)}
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

			<McModal open={picked !== null} title={selected?.title ?? ""} onClose={() => setPicked(null)}>
				<div>{selected?.description}</div>
				<div className="lb-group">
					{holders.length} of {total} players ({percentOf(holders.length, total)}%)
				</div>
				<ul className="srv-players">
					{holders.map(([index, time]) => {
						const player = server.players[index];
						return (
							<li key={player.uuid} className="lb-player">
								<Head src={player.skin ? `/api/skin/${player.skin}` : null} />
								<Link to={`/user/${encodeURIComponent(player.name)}`} className="lb-name">
									{player.name}
								</Link>
								<span className="lb-group">
									{time ? new Date(time).toLocaleDateString() : "date unknown"}
								</span>
							</li>
						);
					})}
				</ul>
                {missing.length > 0 && (
                    <McPixelButton size="xs" active={showMissing} onClick={() => setShowMissing((s) => !s)}>
                        {showMissing ? "Hide" : "Show"} players missing it ({missing.length})
                    </McPixelButton>
                )}
                {showMissing && missing.length > 0 && (
                    <ul className="srv-players">
                        {missing.map((player) => (
                            <li key={player.uuid} className="lb-player">
                                <Head src={player.skin ? `/api/skin/${player.skin}` : null} grey />
                                <Link to={`/user/${encodeURIComponent(player.name)}`} className="lb-name">
                                    {player.name}
                                </Link>
                            </li>
                        ))}
                    </ul>
                )}
			</McModal>
		</section>
	);
}

export default ServerAdvancements;