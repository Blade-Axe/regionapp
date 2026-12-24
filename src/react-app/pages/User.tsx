import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router";
import Head from "../components/Head";
import Star from "../components/Star";
import { useTitle } from "../hooks/useTitle";
import Advancements, { type AdvProfile } from "../components/Advancements";
import { preloadAdvancements } from "../hooks/useAdvancements";
import { useFavicon } from "../hooks/useFavicon";
import OnlineDot from "../components/OnlineDot";
import { presenceLines, shortId, usePresence } from "../hooks/usePresence";
import ArmourView from "../components/ArmourView";
import type { Armour } from "../../worker/armour";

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

const CATEGORY_NAMES: Record<string, string> = {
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

// These groups show first. Other groups follow in the order of the server.
const ORDER = ["total", "custom"];
const OPEN = ["total"];

const formatTicks = (ticks: number) => {
	const minutes = Math.floor(ticks / 20 / 60);
	return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
};

const km = (cm: number) => `${(cm / 100000).toFixed(2)} km`;

function formatValue(category: string, key: string, value: number) {
	if (category === "total" && key.endsWith("_time")) return formatTicks(value);
	if (category === "total" && key === "distance") return km(value);
	if (category === "custom") {
		if (key.endsWith("_one_cm")) return km(value);
		if (key.includes("time") || key === "play_one_minute") return formatTicks(value);
		if (key.startsWith("damage_")) return (value / 10).toFixed(1);
	}
	return value.toLocaleString();
}

const pretty = (key: string) => {
	const text = key.replace(/_/g, " ");
	return (text.charAt(0).toUpperCase() + text.slice(1)).replace(/^Afk/, "AFK");
};

// Builds the link to the leaderboard with one column. The key is "category:id".
const statLink = (category: string, key: string) =>
	`/stats?${new URLSearchParams({ columns: `${category}:${key}` }).toString()}`;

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
				#{entry.rank} globally
			</button>
			{show && (
				<div ref={popRef} className="rank-pop" role="tooltip">
					{entry.above ? (
						<>
							<div>Above {player}:</div>
							<div className="lb-player">
								<Link to={`/user/${encodeURIComponent(entry.above.name)}`} className="lb-name lb-link">
									<Head src={entry.above.skin ? `/api/skin/${entry.above.skin}` : null} />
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
	const [profile, setProfile] = useState<Profile | null>(null);
	const [status, setStatus] = useState<"loading" | "ok" | "missing" | "error">("loading");
    const [sortMode, setSortMode] = useState<"value" | "rank">("value");
	const [showStats, setShowStats] = useState(false);
	const presence = usePresence();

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
		if (!name) return;
		let stale = false;
		preloadAdvancements();

		fetch(`/api/users/${encodeURIComponent(name)}`)
			.then((res) => {
				if (res.status === 404) return null;
				if (!res.ok) throw new Error("Bad response");
				return res.json() as Promise<Profile>;
			})
			.then((data) => {
				if (stale) return;
				setProfile(data);
				setStatus(data ? "ok" : "missing");
			})
			.catch(() => {
				if (!stale) setStatus("error");
			});

		return () => {
			stale = true;
		};
	}, [name]);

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
	const statusLabel = !presence.ready ? "Status unknown" : online ? (afk ? "AFK" : "Online") : "Offline";

	const categories = Object.keys(profile.stats).sort((a, b) => {
		const ia = ORDER.indexOf(a);
		const ib = ORDER.indexOf(b);
		return (ia === -1 ? ORDER.length : ia) - (ib === -1 ? ORDER.length : ib);
	});

	return (
		<>
			<div className="lb-player" style={{ justifyContent: "center" }}>
				<Head
					src={profile.skin ? `/api/skin/${profile.skin}` : null}
					grey={!profile.whitelisted}
				/>
				<h1 className="lb-title">
					{profile.name}
					<Star uuid={profile.uuid} />
				</h1>
			</div>
			<p>
				<Link to="/stats">Back to the leaderboard</Link>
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
					<details key={category} open={OPEN.includes(category)}>
						<summary>
							{CATEGORY_NAMES[category] ?? pretty(category)} ({entries.length})
							{rank && (
								<span className="lb-group">
									{" "}
									|{" "}
									<Link to={statLink("score", category)} className="lb-group lb-rank-link">
										Rank #{rank.position} of {rank.players} | {rank.held} of {rank.possible} stats (
										{Math.round((rank.held / rank.possible) * 100)}%)
									</Link>
								</span>
							)}
						</summary>
						<table className={`lb user-table${profile.whitelisted ? "" : " struck"}`}>
							<tbody>
								{entries.map(([key, entry]) => (
									<tr key={key}>
										<Rank
											entry={entry}
											category={category}
											statKey={key}
											player={profile.name}
										/>
										<td>
											<Link to={statLink(category, key)}>{pretty(key)}</Link>
										</td>
										<td>{formatValue(category, key, entry.value)}</td>
									</tr>
								))}
							</tbody>
						</table>
					</details>
				);
			})}
		</>
	);
}

export default User;