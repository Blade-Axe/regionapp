import { useMemo } from "react";
import type { ModuleProps } from "./module";
import DayChart from "../DayChart";
import { formatDay, formatSpan } from "../../format";
import { dayOf, dayStart, type ActivityAnswer } from "../../../worker/history";

const SERVER_DAYS = 30;

// The online time and the most players of each day.
function serverDays(server: ActivityAnswer["server"], now: number) {
	const first = dayOf(now) - SERVER_DAYS + 1;
	return Array.from({ length: SERVER_DAYS }, (_, i) => {
		const day = first + i;
		// Only the time after the first record of the site counts.
		const from = Math.max(dayStart(day), server.since);
		const to = Math.min(dayStart(day + 1), now);
		if (to <= from) return { day, watched: 0, down: 0, share: null, peak: null };
		const down = server.outages.reduce(
			(sum, [start, end]) => sum + Math.max(0, Math.min(end ?? now, to) - Math.max(start, from)),
			0,
		);
		const watched = to - from;
		return { day, watched, down, share: 1 - down / watched, peak: server.peaks[day] ?? 0 };
	});
}

function ServerTime({ data, now }: ModuleProps) {
	const { server } = data;
	const days = useMemo(() => serverDays(server, now), [server, now]);
	const watched = days.reduce((sum, d) => sum + d.watched, 0);
	const down = days.reduce((sum, d) => sum + d.down, 0);

	// Rounds down, so 100% shows only when the server was never offline.
	const percent = (share: number) => `${Math.floor(share * 1000) / 10}%`;
	const highest = Math.max(1, ...days.map((d) => d.peak ?? 0));

	return (
		<>
			<div className="home-figures">
				<div>
					<div className="home-figure">{watched > 0 ? percent(1 - down / watched) : "-"}</div>
					<div className="lb-note">online, last {SERVER_DAYS} days</div>
				</div>
				<div>
					<div className="home-figure">{server.peak?.count ?? "-"}</div>
					<div className="lb-note">
						{server.peak
							? `most players, ${new Date(server.peak.at).toLocaleDateString()}`
							: "most players at one time"}
					</div>
				</div>
			</div>

			<h3>Online time</h3>
			<DayChart
				small
				label={`Online time of the server, last ${SERVER_DAYS} days`}
				max={1}
				points={days.map((d) => ({
					day: d.day,
					value: d.share,
					text:
						d.share === null
							? `${formatDay(d.day)}: no data`
							: `${formatDay(d.day)}: ${percent(d.share)} online${d.down > 0 ? `, offline for ${formatSpan(d.down)}` : ""}`,
				}))}
				summary="Each bar is one day."
			/>
			<h3>Most players on each day</h3>
			<DayChart
				small
				label={`Most players at one time, last ${SERVER_DAYS} days`}
				max={highest}
				points={days.map((d) => ({
					day: d.day,
					value: d.peak,
					text: `${formatDay(d.day)}: ${d.peak === null ? "no data" : `${d.peak} ${d.peak === 1 ? "player" : "players"}`}`,
				}))}
				summary={
					server.peak
						? `The highest bar is ${highest} ${highest === 1 ? "player" : "players"}.`
						: "No data yet."
				}
			/>
			<p className="lb-note home-small">
				Since {new Date(server.since).toLocaleDateString()}. Days start at 00:00 UTC.
			</p>
		</>
	);
}

export default ServerTime;
