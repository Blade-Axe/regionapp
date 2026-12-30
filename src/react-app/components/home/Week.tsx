import { Link } from "react-router";
import type { ModuleProps } from "./module";
import Head from "../Head";
import { formatTicks, userLink } from "../../format";
import { dayOf } from "../../../worker/history";

const WEEK_PLAYERS = 5;

// The players with the most active time in the last 7 days.
function Week({ data, now }: ModuleProps) {
	const players = data.week.slice(0, WEEK_PLAYERS);
	const most = players[0]?.active ?? 0;
	// The first week of the history is not a full week.
	const isPartial = dayOf(data.server.since) > dayOf(now) - 7;
	return (
		<>
			{players.length === 0 ? (
				<p className="lb-note">No player was active this week.</p>
			) : (
				<ol className="week">
					{players.map((p) => (
						<li key={p.uuid}>
							<div className="week-row">
								<Link to={userLink(p.name)} className="lb-name lb-link">
									<Head skin={p.skin} />
									<span>{p.name}</span>
								</Link>
								<span>{formatTicks(p.active)}</span>
							</div>
							<div className="week-track">
								<div className="week-bar" style={{ width: `${(p.active / most) * 100}%` }} />
							</div>
						</li>
					))}
				</ol>
			)}
			<p className="lb-note home-small">
				Play time without AFK time, in the last 7 days.
				{isPartial && ` The site counts this since ${new Date(data.server.since).toLocaleDateString()}.`}
			</p>
		</>
	);
}

export default Week;
