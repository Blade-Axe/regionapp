import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router";
import type { ModuleProps } from "./module";
import Head from "../Head";
import { McPixelButton } from "../mc-ui";
import { formatAgo, formatSpan, userLink } from "../../format";
import { loadDefs, type AdvDefs } from "../../hooks/useAdvancements";
import type { Presence } from "../../hooks/usePresence";

type Event = ModuleProps["data"]["feed"][number];

const FEED_START = 8;

const MILESTONES: Record<string, string> = {
	"custom:play_time": "hours of play time",
	"custom:deaths": "deaths",
	"custom:mob_kills": "mobs killed",
	"total:mined": "blocks mined",
	"total:crafted": "items crafted",
	"total:distance": "km travelled",
};

// The same words as in the chat of the game.
const FRAMES: Record<string, string> = {
	task: "has made the advancement",
	goal: "has reached the goal",
	challenge: "has completed the challenge",
};

function eventText(event: Event, defs: AdvDefs | null, presence: Presence): ReactNode {
	switch (event.type) {
		case "join":
			if (event.end !== undefined) return `played for ${formatSpan(event.end - event.at)}`;
			return presence.online.has(event.uuid) ? "joined and is online now" : "joined the server";
		case "new":
			return "joined the server for the first time";
		case "advancement": {
			const item = defs?.items[event.id];
			const title = item?.title ?? event.id.replace(/^.*\//, "").replace(/_/g, " ");
			return (
				<>
					{FRAMES[item?.frame ?? "task"] ?? FRAMES.task}{" "}
					<strong title={item?.description}>[{title}]</strong>
				</>
			);
		}
		case "milestone":
			return (
				<>
					reached{" "}
					<strong>
						{event.value.toLocaleString()} {MILESTONES[event.key] ?? event.key}
					</strong>
				</>
			);
	}
}

// What the players did, the newest first.
function Feed({ data, presence, now }: ModuleProps) {
	const { feed } = data;
	const [all, setAll] = useState(false);
	const [defs, setDefs] = useState<AdvDefs | null>(null);
	const needsDefs = feed.some((e) => e.type === "advancement");

	useEffect(() => {
		if (!needsDefs) return;
		let stale = false;
		loadDefs()
			.then((data) => {
				if (!stale) setDefs(data);
			})
			// The feed then shows the short id of the advancement.
			.catch(() => {});
		return () => {
			stale = true;
		};
	}, [needsDefs]);

	return (
		<>
			{feed.length === 0 ? (
				<p className="lb-note">
					Nothing yet. Visits, advancements, and milestones show here when they happen.
				</p>
			) : (
				<ul className="feed">
					{(all ? feed : feed.slice(0, FEED_START)).map((event) => (
						<li key={`${event.type}-${event.uuid}-${event.at}-${"id" in event ? event.id : "key" in event ? event.key : ""}`}>
							<Head skin={event.skin} />
							<span className="feed-text">
								<Link to={userLink(event.name)}>{event.name}</Link> {eventText(event, defs, presence)}
							</span>
							<time
								className="lb-group"
								dateTime={new Date(event.at).toISOString()}
								title={new Date(event.at).toLocaleString()}
							>
								{formatAgo(event.type === "join" ? (event.end ?? event.at) : event.at, now)}
							</time>
						</li>
					))}
				</ul>
			)}
			{feed.length > FEED_START && (
				<McPixelButton size="sm" onClick={() => setAll((a) => !a)}>
					{all ? "Show less" : "Show more"}
				</McPixelButton>
			)}
		</>
	);
}

export default Feed;
