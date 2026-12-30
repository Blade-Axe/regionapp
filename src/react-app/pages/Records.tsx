import { useDeferredValue, useMemo, useState } from "react";
import { Link } from "react-router";
import Head from "../components/Head";
import Star from "../components/Star";
import StatGroup from "../components/StatGroup";
import { CATEGORY_NAMES, formatMetric, pretty, sortCategories, statLink, userLink } from "../format";
import { useLiveJson } from "../hooks/useLiveJson";
import { usePresence } from "../hooks/usePresence";
import { useTitle } from "../hooks/useTitle";
import type { RecordsAnswer } from "../../worker/history";
import { describe } from "../../worker/metrics";

// The statistics that show as large boxes at the top.
const HIGHLIGHTS = [
	"custom:play_time",
	"total:advancements",
	"total:mined",
	"total:distance",
	"custom:mob_kills",
	"custom:deaths",
	"custom:fish_caught",
	"custom:jump",
	"custom:aviate_one_cm",
];
// More holders than this show as a number.
const MAX_HOLDERS = 3;

type Row = { key: string; category: string; id: string; label: string; value: string; holders: number[] };

function Holder({ player }: { player: RecordsAnswer["players"][number] }) {
	return (
		<Link to={userLink(player.name)} className="lb-name lb-link">
			<Head skin={player.skin} />
			<span>
				{player.name} <Star uuid={player.uuid} />
			</span>
		</Link>
	);
}

function Records() {
	useTitle("The Region - Records");
	const presence = usePresence();
	const { data, failed } = useLiveJson<RecordsAnswer>("/api/records", presence.version);
	const [filter, setFilter] = useState("");
	// The input stays fast while the page makes the new list.
	const search = useDeferredValue(filter);

	const rows = useMemo<Row[]>(() => {
		if (!data) return [];
		return Object.entries(data.best)
			.map(([key, [value, ...holders]]) => {
				const cut = key.indexOf(":");
				const category = key.slice(0, cut);
				const id = key.slice(cut + 1);
				const meta = describe(key);
				const label = category === "total" || category === "custom" ? meta.label : pretty(id);
				return { key, category, id, label, value: formatMetric(meta.kind, value), holders };
			})
			.sort((a, b) => a.label.localeCompare(b.label));
	}, [data]);

	// For each player: the records that only this player has, and the shared ones.
	const ranking = useMemo(() => {
		if (!data) return [];
		const counts = data.players.map((player) => ({ player, alone: 0, shared: 0 }));
		for (const { holders } of rows) {
			for (const index of holders) counts[index][holders.length === 1 ? "alone" : "shared"]++;
		}
		return counts
			.filter((c) => c.alone + c.shared > 0)
			.sort((a, b) => b.alone - a.alone || b.shared - a.shared);
	}, [data, rows]);

	if (failed && !data) return <p>The records are not available.</p>;
	if (!data) return <p>Loading records...</p>;

	const words = search.toLowerCase().split(/\s+/).filter(Boolean);
	const shown = rows.filter((row) => {
		const text = `${row.label} ${CATEGORY_NAMES[row.category] ?? row.category}`.toLowerCase();
		return words.every((word) => text.includes(word));
	});
	const categories = sortCategories([...new Set(shown.map((row) => row.category))]);

	return (
		<>
			<h1 className="lb-title">Records</h1>
			<p className="lb-note">The highest value for each statistic. Only whitelisted players count.</p>
			<p>
				<Link to="/stats">Back to stats</Link>
			</p>

			<div className="about-grid">
				{rows
					.filter((row) => HIGHLIGHTS.includes(row.key))
					.sort((a, b) => HIGHLIGHTS.indexOf(a.key) - HIGHLIGHTS.indexOf(b.key))
					.map((row) => (
						<div className="mc-panel record-box" key={row.key}>
							<div className="about-label">{row.label}</div>
							<div className="about-big">{row.value}</div>
							{row.holders.length === 1 ? (
								<Holder player={data.players[row.holders[0]]} />
							) : (
								<div className="lb-group">{row.holders.length} players</div>
							)}
						</div>
					))}
			</div>

			<h2>Record holders</h2>
			<div className="lb-wrap">
				<table className="lb record-holders">
					<thead>
						<tr>
							<th>#</th>
							<th>Player</th>
							<th>Records</th>
							<th className="record-shared">Shared</th>
						</tr>
					</thead>
					<tbody>
						{ranking.map(({ player, alone, shared }, i) => (
							<tr key={player.uuid}>
								<td>{i + 1}</td>
								<td>
									<Holder player={player} />
								</td>
								<td>{alone.toLocaleString()}</td>
								<td className="record-shared">{shared.toLocaleString()}</td>
							</tr>
						))}
					</tbody>
				</table>
			</div>

			<h2>All records</h2>
			<input
				type="search"
				className="stat-filter"
				aria-label="Search the records"
				placeholder="Search: diamond, zombie, jump..."
				value={filter}
				onChange={(e) => setFilter(e.target.value)}
			/>
			{shown.length === 0 && <p className="lb-note">No record found.</p>}
			{categories.map((category) => {
				const list = shown.filter((row) => row.category === category);
				return (
					<StatGroup
						key={category}
						rows={list}
						title={`${CATEGORY_NAMES[category] ?? pretty(category)} (${list.length.toLocaleString()})`}
						forceOpen={words.length > 0}
						startOpen={category === "total"}
					>
						{(visible) => (
							<table className="lb user-table record-table">
								<tbody>
									{visible.map((row) => (
										<tr key={row.key}>
											<td className="stat-name">
												<Link to={statLink(row.category, row.id)}>{row.label}</Link>
											</td>
											<td>
												{row.holders.length > MAX_HOLDERS ? (
													<span className="lb-group">{row.holders.length} players</span>
												) : (
													row.holders.map((index) => (
														<div key={index}>
															<Link to={userLink(data.players[index].name)} className="lb-name lb-link">
																{data.players[index].name}
															</Link>
														</div>
													))
												)}
											</td>
											<td className="end">{row.value}</td>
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

export default Records;
