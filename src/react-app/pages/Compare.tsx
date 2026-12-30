import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router";
import Head from "../components/Head";
import McSelect from "../components/McSelect";
import Star from "../components/Star";
import StatGroup from "../components/StatGroup";
import { McPixelButton } from "../components/mc-ui";
import { CATEGORY_NAMES, formatValue, pretty, sortCategories, statLink, userLink } from "../format";
import { loadNames } from "../hooks/useAdvancements";
import { useLiveJson } from "../hooks/useLiveJson";
import { usePresence } from "../hooks/usePresence";
import { useTitle } from "../hooks/useTitle";
import { describe } from "../../worker/metrics";

type Profile = {
	version: number;
	uuid: string;
	name: string;
	skin: string | null;
	whitelisted: boolean;
	stats: Record<string, Record<string, { value: number }>>;
	ranking: { place: number; players: number } | null;
	advancements: { done: Record<string, number> };
};

type Row = { category: string; id: string; label: string; a: number; b: number; lead: "a" | "b" | null };

// The lowest AFK time is the best one, the same as in the leaderboard.
const LOW_IS_BEST = new Set(["total:afk_time"]);

const profileUrl = (name: string | null) => (name ? `/api/users/${encodeURIComponent(name)}` : null);

// The hook keeps the old data until the new data is there. Then the old player must not show.
const isFor = (profile: Profile | null | undefined, name: string | null) =>
	profile && name && profile.name.toLowerCase() === name.toLowerCase() ? profile : null;

function rowsOf(a: Profile, b: Profile): Row[] {
	const rows: Row[] = [];
	const add = (category: string, id: string, label: string, valueA: number, valueB: number) => {
		if (valueA === 0 && valueB === 0) return;
		const better = LOW_IS_BEST.has(`${category}:${id}`) ? valueB - valueA : valueA - valueB;
		rows.push({
			category,
			id,
			label,
			a: valueA,
			b: valueB,
			lead: better > 0 ? "a" : better < 0 ? "b" : null,
		});
	};

	add(
		"total",
		"advancements",
		"Advancements",
		Object.keys(a.advancements.done).length,
		Object.keys(b.advancements.done).length,
	);
	for (const category of new Set([...Object.keys(a.stats), ...Object.keys(b.stats)])) {
		const statsA = a.stats[category] ?? {};
		const statsB = b.stats[category] ?? {};
		for (const id of new Set([...Object.keys(statsA), ...Object.keys(statsB)])) {
			const known = category === "total" || category === "custom";
			const label = known ? describe(`${category}:${id}`).label : pretty(id);
			add(category, id, label, statsA[id]?.value ?? 0, statsB[id]?.value ?? 0);
		}
	}
	return rows.sort((x, y) => x.label.localeCompare(y.label));
}

const count = (rows: Row[], lead: Row["lead"]) => rows.filter((row) => row.lead === lead).length;

function Side({ profile, leads }: { profile: Profile; leads: number }) {
	return (
		<div className="mc-panel compare-side">
			<Link to={userLink(profile.name)} className="lb-name lb-link">
				<Head skin={profile.skin} grey={!profile.whitelisted} />
				<span>
					{profile.name} <Star uuid={profile.uuid} />
				</span>
			</Link>
			<div className="about-big">Leads in {leads.toLocaleString()}</div>
			<div className="about-label">
				{profile.ranking
					? `Server rank #${profile.ranking.place} of ${profile.ranking.players}`
					: "No server rank"}
			</div>
		</div>
	);
}

function Comparison({ a, b }: { a: Profile; b: Profile }) {
	const [filter, setFilter] = useState("");
	// The input stays fast while the page makes the new list.
	const search = useDeferredValue(filter);
	const rows = useMemo(() => rowsOf(a, b), [a, b]);

	const words = search.toLowerCase().split(/\s+/).filter(Boolean);
	const shown = rows.filter((row) => {
		const text = `${row.label} ${CATEGORY_NAMES[row.category] ?? row.category}`.toLowerCase();
		return words.every((word) => text.includes(word));
	});
	const categories = sortCategories([...new Set(shown.map((row) => row.category))]);

	return (
		<>
			<div className="compare-sides">
				<Side profile={a} leads={count(rows, "a")} />
				<Side profile={b} leads={count(rows, "b")} />
			</div>
			<p className="lb-note">
				{rows.length.toLocaleString()} statistics, {count(rows, null).toLocaleString()} are equal.
				A box marks the player who is higher in the leaderboard.
			</p>
			<input
				type="search"
				className="stat-filter"
				aria-label="Search the statistics"
				placeholder="Search: diamond, zombie, jump..."
				value={filter}
				onChange={(e) => setFilter(e.target.value)}
			/>
			{shown.length === 0 && <p className="lb-note">No statistic found.</p>}
			{categories.map((category) => {
				const list = shown.filter((row) => row.category === category);
				return (
					<StatGroup
						key={category}
						rows={list}
						forceOpen={words.length > 0}
						startOpen={category === "total"}
						title={
							<>
								{CATEGORY_NAMES[category] ?? pretty(category)}{" "}
								<span className="lb-group">
									| {a.name} {count(list, "a")}, {b.name} {count(list, "b")}
								</span>
							</>
						}
					>
						{(visible) => (
							<table className="lb user-table compare-table">
								<thead>
									<tr>
										<th>{a.name}</th>
										<th className="stat-name">Statistic</th>
										<th>{b.name}</th>
									</tr>
								</thead>
								<tbody>
									{visible.map((row) => (
										<tr key={row.id}>
											<td>
												<span className={row.lead === "a" ? "lead" : undefined}>
													{formatValue(row.category, row.id, row.a)}
												</span>
											</td>
											<td className="stat-name">
												<Link to={statLink(row.category, row.id)}>{row.label}</Link>
											</td>
											<td>
												<span className={row.lead === "b" ? "lead" : undefined}>
													{formatValue(row.category, row.id, row.b)}
												</span>
											</td>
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

function Compare() {
	const [params, setParams] = useSearchParams();
	const nameA = params.get("a") || null;
	const nameB = params.get("b") || null;
	useTitle(nameA && nameB ? `The Region - ${nameA} and ${nameB}` : "The Region - Compare players");

	const [names, setNames] = useState<string[]>([]);
	const presence = usePresence();
	const first = useLiveJson<Profile>(profileUrl(nameA), presence.version);
	const second = useLiveJson<Profile>(profileUrl(nameB), presence.version);

	useEffect(() => {
		let stale = false;
		void loadNames().then((list) => {
			if (!stale) setNames(list);
		});
		return () => {
			stale = true;
		};
	}, []);

	const a = isFor(first.data, nameA);
	const b = isFor(second.data, nameB);

	const choose = (side: "a" | "b", name: string) => {
		const next = { a: nameA ?? "", b: nameB ?? "", [side]: name };
		setParams(Object.fromEntries(Object.entries(next).filter(([, value]) => value !== "")));
	};
	const optionsFor = (own: string | null, other: string | null) => {
		const list = names.filter((n) => n.toLowerCase() !== other?.toLowerCase());
		// A player who is not whitelisted is not in the list, but a link can still open the page.
		if (own && !list.some((n) => n.toLowerCase() === own.toLowerCase())) list.unshift(own);
		return [{ value: "", label: "---" }, ...list.map((n) => ({ value: n, label: n }))];
	};
	// The link can have a different spelling, for example "bladeaxe".
	const spelled = (name: string | null) =>
		names.find((n) => n.toLowerCase() === name?.toLowerCase()) ?? name ?? "";

	const problem = [
		{ name: nameA, ...first },
		{ name: nameB, ...second },
	].flatMap(({ name, data, failed }) => {
		if (!name) return [];
		if (failed) return [`The data of ${name} is not available.`];
		return data === null ? [`No player named ${name} was found.`] : [];
	});

	return (
		<>
			<h1 className="lb-title">Compare players</h1>
			<div className="compare-choices">
				<McSelect
					label="First player"
					value={spelled(nameA)}
					options={optionsFor(nameA, nameB)}
					onChange={(name) => choose("a", name)}
				/>
				<McPixelButton
					size="sm"
					disabled={!nameA && !nameB}
					onClick={() => setParams({ ...(nameB && { a: nameB }), ...(nameA && { b: nameA }) })}
				>
					Swap
				</McPixelButton>
				<McSelect
					label="Second player"
					value={spelled(nameB)}
					options={optionsFor(nameB, nameA)}
					onChange={(name) => choose("b", name)}
				/>
			</div>

			{problem.map((text) => (
				<p key={text}>{text}</p>
			))}
			{(!nameA || !nameB) && <p className="lb-note">Select two players to compare their statistics.</p>}
			<p>
				<Link to="/stats">Back to stats</Link>
			</p>
			{nameA && nameB && !(a && b) && problem.length === 0 && <p>Loading players...</p>}

			{a && b && <Comparison a={a} b={b} />}
		</>
	);
}

export default Compare;
