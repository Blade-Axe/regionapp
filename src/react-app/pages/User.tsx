import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router";
import Head from "../components/Head";
import Star from "../components/Star";
import { useTitle } from "../hooks/useTitle";
import Advancements, { type AdvProfile } from "../components/Advancements";
import { preloadAdvancements } from "../hooks/useAdvancements";
import { useLiveJson } from "../hooks/useLiveJson";
import { useFavicon } from "../hooks/useFavicon";
import OnlineDot from "../components/OnlineDot";
import { presenceLines, shortId, usePresence } from "../hooks/usePresence";
import ArmourView from "../components/ArmourView";
import type { Armour } from "../../worker/armour";
import { locatorColour } from "../../worker/locator";
import Progress from "../components/Progress";
import StatGroup from "../components/StatGroup";
import { CATEGORY_NAMES, formatValue, pretty, sortCategories, statLink } from "../format";

type Entry = {
	value: number;
	rank: number;
	above: { name: string; value: number; uuid: string; skin: string | null } | null;
};
type CategoryRank = {
	position: number;
	players: number;
	held: number;
	possible: number;
	average: number;
	score: number;
};
type Ranking = {
	place: number;
	players: number;
	averagePosition: number;
	categories: Record<string, CategoryRank>;
};
type Profile = {
	version: number;
	uuid: string;
	name: string;
	skin: string | null;
	stats: Record<string, Record<string, Entry>>;
	ranking: Ranking | null; // new line
	whitelisted: boolean;
	advancements: AdvProfile["advancements"];
	firstJoined: number | null;
	lastSeen: number | null;
	lastJoined: number | null;
	armour: Armour | null;
};

const OPEN = ["total"];

const STEVE = "/skins/steve.png";

function Rank({
	entry,
	category,
	statKey,
	player,
}: {
	entry: Entry;
	category: string;
	statKey: string;
	player: string;
}) {
	const [hover, setHover] = useState(false);
	const [pinned, setPinned] = useState(false);
	const ref = useRef<HTMLTableCellElement>(null);
	const show = hover || pinned;

	const popRef = useRef<HTMLDivElement>(null);

	// Opens the box upward when it does not fit below the button.
	useLayoutEffect(() => {
		const cell = ref.current;
		const pop = popRef.current;
		if (!show || !cell || !pop) return;
		pop.classList.remove("up");
		const box = pop.getBoundingClientRect();
		const navBottom = document.querySelector(".nav")?.getBoundingClientRect().bottom ?? 0;
		const roomAbove = cell.getBoundingClientRect().top - navBottom;
		if (box.bottom > window.innerHeight && roomAbove > box.height + 4) {
			pop.classList.add("up");
		}
	}, [show]);

	// A pinned box closes on a click outside of it or on Escape.
	useEffect(() => {
		if (!pinned) return;
		const onPointerDown = (e: MouseEvent) => {
			if (!ref.current?.contains(e.target as Node)) setPinned(false);
		};
		const onKeyDown = (e: KeyboardEvent) => {
			if (e.key === "Escape") setPinned(false);
		};
		document.addEventListener("mousedown", onPointerDown);
		document.addEventListener("keydown", onKeyDown);
		return () => {
			document.removeEventListener("mousedown", onPointerDown);
			document.removeEventListener("keydown", onKeyDown);
		};
	}, [pinned]);

	const medal = entry.rank <= 3 ? ` rank-${entry.rank}` : "";

	return (
		<td className="rank-cell" ref={ref}>
			<button
				type="button"
				className={`rank${medal}`}
				aria-expanded={show}
				onClick={() => setPinned((p) => !p)}
				onMouseEnter={() => setHover(true)}
				onMouseLeave={() => setHover(false)}
			>
				#{entry.rank}
				<span className="rank-word"> globally</span>
			</button>
			{show && (
				<div ref={popRef} className="rank-pop" role="tooltip">
					{entry.above ? (
						<>
							<div>Above {player}:</div>
							<div className="lb-player">
								<Link to={`/user/${encodeURIComponent(entry.above.name)}`} className="lb-name lb-link">
									<Head skin={entry.above.skin} />
									{entry.above.name} <Star uuid={entry.above.uuid} />
								</Link>
							</div>
							<div>
								{entry.above.name} has{" "}
								{formatValue(category, statKey, entry.above.value)}.
							</div>
							<div>
								Gap:{" "}
								{formatValue(category, statKey, Math.abs(entry.above.value - entry.value))}
							</div>
						</>
					) : (
						<div>No player is above {player}. This is the best value on the server.</div>
					)}
				</div>
			)}
		</td>
	);
}

function User() {
	const { name } = useParams();
    const [sortMode, setSortMode] = useState<"value" | "rank">("value");
	const [showStats, setShowStats] = useState(false);
	const presence = usePresence();
	const { data, failed } = useLiveJson<Profile>(
		`/api/users/${encodeURIComponent(name ?? "")}`,
		presence.version,
	);
	const profile = data ?? null;
	const status = failed ? "error" : data === undefined ? "loading" : data ? "ok" : "missing";

	useTitle(
		status === "ok" && profile && profile.name.toLowerCase() === name?.toLowerCase()
			? `The Region - ${profile.name}`
			: status === "missing"
				? "The Region - Player not found"
				: name
					? `The Region - ${name}`
					: "The Region",
	);

	const faviconSkin =
	status === "ok" &&
	profile &&
	profile.name.toLowerCase() === name?.toLowerCase()
		? profile.skin
			? `/api/skin/${profile.skin}`
			: "/skins/steve.png"
		: null;
	useFavicon(faviconSkin, faviconSkin === STEVE);

	useEffect(() => {
		preloadAdvancements();
	}, []);

	if (status === "loading") return <p>Loading player...</p>;
	if (status === "error") return <p>Player data is not available.</p>;
	if (status === "missing" || !profile) {
		return (
			<>
				<p>No player named {name} was found.</p>
				<Link to="/stats">Back to the leaderboard</Link>
			</>
		);
	}

	const id = shortId(profile.uuid);
	const online = presence.online.has(id);
	const afk = presence.afk.has(id);
	const lastJoined = presence.lastJoined[id] ?? profile.lastJoined;
	const lastSeen = presence.lastSeen[id] ?? profile.lastSeen;
	const colour = locatorColour(profile.uuid);
	const statusLabel = !presence.ready ? "Status unknown" : online ? (afk ? "AFK" : "Online") : "Offline";

	const categories = sortCategories(Object.keys(profile.stats));

	return (
		<>
			<div className="player-container">
				<div className="player-3d"></div>
			</div>

			<div className="lb-player" style={{ justifyContent: "center" }}>
				<Head
					skin={profile.skin}
					grey={!profile.whitelisted}
				/>
				<h1 className="lb-title">
					{profile.name}
					<Star uuid={profile.uuid} />
				</h1>
			</div>
			<div className="locator-bar" style={{ backgroundColor: colour }} />
			<p className="lb-note">Locator bar colour: {colour.toUpperCase()}</p>
			<p>
				<Link to="/stats">Back to the leaderboard</Link> |{" "}
				<Link to={`/compare?${new URLSearchParams({ a: profile.name }).toString()}`}>
					Compare with another player
				</Link>
			</p>
			<p className="lb-player" style={{ justifyContent: "center" }}>
				<OnlineDot online={online} afk={afk} lines={() => presenceLines(presence, profile.uuid)}/>
				{statusLabel}
			</p>
			{profile.firstJoined && (
				<p className="lb-note">
					First joined: {new Date(profile.firstJoined).toLocaleString()}
				</p>
			)}
			{lastJoined && (
				<p className="lb-note">
					Last joined: {new Date(lastJoined).toLocaleString()}
				</p>
			)}
			{(online || lastSeen) && (
				<p className="lb-note">
					Last seen: {online || !lastSeen ? "now" : new Date(lastSeen).toLocaleString()}
				</p>
			)}
			{!profile.whitelisted && (
				<p className="lb-note">
					This player is not whitelisted.{" "}
					<button onClick={() => setShowStats((s) => !s)}>
						{showStats ? "Hide stats" : "Show stats"}
					</button>
				</p>
			)}
			{profile.ranking && (
				<p className="server-rank">
					Server rank: #{profile.ranking.place} of {profile.ranking.players}
					<span className="lb-group">
						{" "}
						(average category position {profile.ranking.averagePosition.toFixed(1)})
					</span>
				</p>
			)}

			{(profile.whitelisted || showStats) && (
				<ArmourView armour={profile.armour} online={online} />
			)}

			{(profile.whitelisted || showStats) && (
				<Progress
					key={profile.uuid}
					name={profile.name}
					stats={profile.stats}
					advancements={Object.keys(profile.advancements.done).length}
					firstJoined={profile.firstJoined}
					lastSeen={online ? null : lastSeen}
				/>
			)}

			{(profile.whitelisted || showStats) && (
				<details className="adv-fold" open>
					<summary>Advancements</summary>
					<Advancements profile={profile} />
				</details>
			)}

            <div className="user-sort">
				<button
					className={sortMode === "value" ? "active" : ""}
					onClick={() => setSortMode("value")}
				>
					Highest value
				</button>
				<button
					className={sortMode === "rank" ? "active" : ""}
					onClick={() => setSortMode("rank")}
				>
					Best rank
				</button>
			</div>

		    {(profile.whitelisted || showStats) && categories.map((category) => {
				const entries = Object.entries(profile.stats[category]).sort(
					sortMode === "rank"
						? ([, a], [, b]) => a.rank - b.rank || b.value - a.value
						: ([, a], [, b]) => b.value - a.value,
				);
				const rank = profile.ranking?.categories[category];
				return (
					<StatGroup
						key={category}
						rows={entries}
						startOpen={OPEN.includes(category)}
						title={`${CATEGORY_NAMES[category] ?? pretty(category)} (${entries.length.toLocaleString()})`}
						extra={
							rank && (
								<Link to={statLink("score", category)} className="lb-group lb-rank-link">
									Rank #{rank.position} of {rank.players} | {rank.held} of {rank.possible} stats (
									{Math.round((rank.held / rank.possible) * 100)}%)
								</Link>
							)
						}
					>
						{(visible) => (
							<table
								className={`lb user-table record-table${profile.whitelisted ? "" : " struck"}`}
							>
								<tbody>
									{visible.map(([key, entry]) => (
										<tr key={key}>
											<Rank
												entry={entry}
												category={category}
												statKey={key}
												player={profile.name}
											/>
											<td className="stat-name">
												<Link to={statLink(category, key)}>{pretty(key)}</Link>
											</td>
											<td className="end">{formatValue(category, key, entry.value)}</td>
										</tr>
									))}
								</tbody>
							</table>
						)}
					</StatGroup>
				);
			})}
		</>
	);
}

export default User;