import { useEffect, useMemo, useState } from "react";
import DayChart, { type ChartPoint } from "./DayChart";
import McSelect from "./McSelect";
import StatPicker from "./StatPicker";
import { McPixelButton } from "./mc-ui";
import { formatDay, formatMetric } from "../format";
import "../progress.css";
import { dayOf, HISTORY_KEYS, type HistoryAnswer } from "../../worker/history";
import { BUILTIN, describe, isBuiltin, type Kind } from "../../worker/metrics";

const PERIODS = [
	{ value: "30", label: "30 days" },
	{ value: "90", label: "90 days" },
	{ value: "364", label: "1 year" },
];
// A longer period shows one bar for each week.
const MAX_DAYS_AS_BARS = 90;

// The value in the statistic list that opens the search.
const OTHER = "other";
const MAIN_KEYS: readonly string[] = HISTORY_KEYS;

type Total = { day: number; value: number };
type Step = { day: number; gain: number | null; total: number | null };

// The size of "1" on the axis of the chart.
function unitOf(kind: Kind, value: number) {
	if (kind === "time") return value >= 72_000 ? 72_000 : 1_200;
	return kind === "distance" ? 100_000 : 1;
}

function axisText(kind: Kind, value: number) {
	if (kind === "time") {
		return value % 72_000 === 0 || value > 720_000
			? `${Math.round(value / 72_000).toLocaleString()}h`
			: `${Math.floor(value / 72_000) || ""}${value >= 72_000 ? "h " : ""}${Math.round(value / 1_200) % 60}m`;
	}
	const amount = kind === "distance" ? value / 100_000 : value;
	const text = amount.toLocaleString(undefined, { maximumFractionDigits: amount < 100 ? 1 : 0 });
	return kind === "distance" ? `${text} km` : text;
}

// The next round number above the value, so the axis has simple steps.
function roundUp(kind: Kind, value: number) {
	const unit = unitOf(kind, value);
	const amount = Math.max(value / unit, kind === "count" ? 2 : 0.1);
	if (unit === 1_200) return ([10, 20, 30, 60].find((m) => m >= amount) ?? 60) * unit;
	const power = 10 ** Math.floor(Math.log10(amount));
	return ([1, 2, 4, 5, 10].find((step) => step * power >= amount) ?? 10) * power * unit;
}

function Progress({
	name,
	stats,
	advancements,
	firstJoined,
	lastSeen,
}: {
	name: string;
	stats: Record<string, Record<string, { value: number }>>;
	advancements: number;
	firstJoined: number | null;
	lastSeen: number | null; // null when the player is online
}) {
	const [loaded, setLoaded] = useState<{ url: string; data: HistoryAnswer | null } | null>(null);
	const [metric, setMetric] = useState("custom:play_time");
	const [picking, setPicking] = useState(false);
	const [period, setPeriod] = useState("30");
	const [mode, setMode] = useState<"gain" | "total">("gain");
	const [today] = useState(() => dayOf(Date.now()));

	// The main statistics come in one answer. Each other statistic has its own answer.
	const isMain = MAIN_KEYS.includes(metric);
	const url =
		`/api/history/${encodeURIComponent(name)}` +
		(isMain ? "" : `?${new URLSearchParams({ stat: metric }).toString()}`);

	useEffect(() => {
		let stale = false;
		fetch(url)
			.then((res) => {
				if (!res.ok) throw new Error("Bad response");
				return res.json() as Promise<HistoryAnswer>;
			})
			.then((data) => {
				if (!stale) setLoaded({ url, data });
			})
			.catch(() => {
				if (!stale) setLoaded({ url, data: null });
			});
		return () => {
			stale = true;
		};
	}, [url]);

	const history = loaded?.url === url ? loaded.data : null;
	const failed = loaded?.url === url && loaded.data === null;

	// The search shows only the statistics that this player has. The highest value is first.
	const choices = useMemo(() => {
		if (!picking) return null;
		const values = new Map<string, number>(
			Object.entries(stats).flatMap(([category, entries]) =>
				Object.entries(entries).map(([id, { value }]) => [`${category}:${id}`, value] as const),
			),
		);
		return {
			builtin: BUILTIN.filter((m) => values.get(m.key)),
			keys: [...values]
				.filter(([key, value]) => value > 0 && !isBuiltin(key))
				.sort((a, b) => b[1] - a[1])
				.map(([key]) => key),
		};
	}, [picking, stats]);

	const cut = metric.indexOf(":");
	const now =
		metric === "total:advancements"
			? advancements
			: (stats[metric.slice(0, cut)]?.[metric.slice(cut + 1)]?.value ?? 0);

	// One step for each day of the period, or for each week of a year.
	const steps = useMemo<Step[]>(() => {
		if (!history) return [];
		const index = isMain ? MAIN_KEYS.indexOf(metric) : 0;
		const totals: Total[] = history.rows.map(([day, values]) => ({ day, value: values[index] ?? 0 }));

		// The values of now belong to the last day that the player was on the server.
		const lastDay = lastSeen === null ? today : Math.min(today, dayOf(lastSeen));
		const newest = totals[totals.length - 1];
		if (newest && newest.day >= lastDay) newest.value = Math.max(newest.value, now);
		else totals.push({ day: lastDay, value: now });

		// The site knows a new player from the first day, so that day starts at zero.
		const first = totals[0];
		const isNew = firstJoined !== null && firstJoined >= history.since;
		const byDay = new Map(totals.map((t) => [t.day, t.value]));
		const days = Number(period);
		const start = today - days + 1;
		const earlier = totals.filter((t) => t.day < start).pop();
		let total: number | null = earlier?.value ?? null;

		const daily: Step[] = [];
		for (let day = start; day <= today; day++) {
			const value = byDay.get(day);
			let gain: number | null = total === null ? null : 0;
			if (value !== undefined) {
				if (total !== null) gain = Math.max(0, value - total);
				else if (isNew && day === first.day) gain = value;
				total = value;
			}
			daily.push({ day, gain, total });
		}
		if (days <= MAX_DAYS_AS_BARS) return daily;

		const weekly: Step[] = [];
		for (let i = 0; i < daily.length; i += 7) {
			const week = daily.slice(i, i + 7);
			const gains = week.flatMap((d) => (d.gain === null ? [] : [d.gain]));
			weekly.push({
				day: week[0].day,
				gain: gains.length > 0 ? gains.reduce((sum, gain) => sum + gain, 0) : null,
				total: week[week.length - 1].total,
			});
		}
		return weekly;
	}, [history, metric, isMain, period, now, lastSeen, firstJoined, today]);

	const { kind, label } = describe(metric);
	const isWeekly = Number(period) > MAX_DAYS_AS_BARS;
	const when = (day: number) => (isWeekly ? `Week of ${formatDay(day, true)}` : formatDay(day, true));
	const points: ChartPoint[] = steps.map((s) => {
		const value = mode === "gain" ? s.gain : s.total;
		const text =
			value === null
				? "no data"
				: mode === "gain"
					? `${formatMetric(kind, value)}`
					: `${formatMetric(kind, value)} in total`;
		return { day: s.day, value, text: `${when(s.day)}: ${text}` };
	});
	const values = points.flatMap((p) => (p.value === null ? [] : [p.value]));
	const known = steps.filter((s) => s.gain !== null);
	const sum = known.reduce((total, s) => total + (s.gain ?? 0), 0);
	const lowest = Math.min(...values);
	const highest = Math.max(...values);
	const periodLabel = PERIODS.find((p) => p.value === period)?.label ?? "";
	const isPartial = history !== null && dayOf(history.since) > today - Number(period) + 1;

	return (
		<details className="adv-fold" open>
			<summary>Progress</summary>
			<div className="progress">
				<div className="progress-choices">
					<McSelect
						label="Statistic"
						value={metric}
						options={[
							...(isMain ? MAIN_KEYS : [...MAIN_KEYS, metric]).map((key) => ({
								value: key,
								label: describe(key).label,
							})),
							{ value: OTHER, label: "Other statistic..." },
						]}
						onChange={(next) => {
							setPicking(next === OTHER);
							if (next !== OTHER) setMetric(next);
						}}
					/>
					<McSelect label="Period" value={period} options={PERIODS} onChange={setPeriod} />
					<div className="progress-modes">
						<McPixelButton
							size="sm"
							active={mode === "gain"}
							aria-pressed={mode === "gain"}
							onClick={() => setMode("gain")}
						>
							{isWeekly ? "Each week" : "Each day"}
						</McPixelButton>
						<McPixelButton
							size="sm"
							active={mode === "total"}
							aria-pressed={mode === "total"}
							onClick={() => setMode("total")}
						>
							Total
						</McPixelButton>
					</div>
				</div>

				{choices && (
					<StatPicker
						title="Select a statistic"
						keys={choices.keys}
						builtin={choices.builtin}
						onPick={(key) => {
							setMetric(key);
							setPicking(false);
						}}
						onClose={() => setPicking(false)}
					/>
				)}

				{!history ? (
					<p className="lb-note progress-wait">
						{failed ? "The progress is not available now." : "Loading progress..."}
					</p>
				) : known.length === 0 ? (
					<p className="lb-note">
						There is no progress to show yet. The site keeps the history since{" "}
						{new Date(history.since).toLocaleDateString()}. The first bar comes after {name} plays on
						one more day.
					</p>
				) : (
					<>
						<DayChart
							key={`${metric}-${period}-${mode}`}
							label={`${label}, ${periodLabel}`}
							points={points}
							line={mode === "total"}
							min={mode === "total" && highest > lowest ? lowest : 0}
							max={mode === "total" ? highest : roundUp(kind, highest)}
							axis={(value) => axisText(kind, value)}
							summary={`${label}: ${formatMetric(kind, sum)} in ${periodLabel}.`}
						/>
						{isPartial && (
							<p className="lb-note home-small">
								The site keeps this since {new Date(history.since).toLocaleDateString()}.
							</p>
						)}
						<details className="progress-table">
							<summary>Show as a table</summary>
							<table className="lb">
								<thead>
									<tr>
										<th>{isWeekly ? "Week of" : "Day"}</th>
										<th>Gain</th>
										<th>Total</th>
									</tr>
								</thead>
								<tbody>
									{known
										.filter((s) => s.gain)
										.reverse()
										.map((s) => (
											<tr key={s.day}>
												<td>{formatDay(s.day, true)}</td>
												<td>{formatMetric(kind, s.gain ?? 0)}</td>
												<td>{formatMetric(kind, s.total ?? 0)}</td>
											</tr>
										))}
								</tbody>
							</table>
						</details>
					</>
				)}
			</div>
		</details>
	);
}

export default Progress;
