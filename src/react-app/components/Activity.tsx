import { useState, type ComponentType } from "react";
import Feed from "./home/Feed";
import ServerTime from "./home/ServerTime";
import Week from "./home/Week";
import type { ModuleProps } from "./home/module";
import { useLiveJson } from "../hooks/useLiveJson";
import { useNow } from "../hooks/useNow";
import { usePresence } from "../hooks/usePresence";
import type { ActivityAnswer } from "../../worker/history";

type Module = {
	id: string; // the browser remembers a folded module by this id, so do not change it
	title: string;
	show: boolean;
	side: "left" | "right";
	Content: ComponentType<ModuleProps>;
};

// The modules below the server status on the home page.
// To remove a module, set "show" to false. To put it back, set "show" to true.
// The order here is the order on the page. When one side is empty, the other side is full width.
const MODULES: Module[] = [
	{ id: "week", title: "Most active this week", show: true, side: "left", Content: Week },
	{ id: "feed", title: "Recent activity", show: true, side: "left", Content: Feed },
	{ id: "server", title: "Server", show: true, side: "right", Content: ServerTime },
];

const SHOWN = MODULES.filter((m) => m.show);
const SIDES = (["left", "right"] as const)
	.map((side) => SHOWN.filter((m) => m.side === side))
	.filter((list) => list.length > 0);

const FOLDED_KEY = "homeFolded";

function readFolded(): string[] {
	try {
		const saved: unknown = JSON.parse(localStorage.getItem(FOLDED_KEY) ?? "[]");
		return Array.isArray(saved) ? saved.map(String) : [];
	} catch {
		return [];
	}
}

// The lower part of the home page. All modules use the data of one request.
function Activity() {
	const [folded, setFolded] = useState(readFolded);
	const presence = usePresence();
	// Without an open module, the page does not send the request.
	const anyOpen = SHOWN.some((m) => !folded.includes(m.id));
	const { data, failed } = useLiveJson<ActivityAnswer>(
		anyOpen ? "/api/activity" : null,
		presence.activityVersion,
	);
	const now = useNow(60_000);

	const toggle = (id: string) => {
		const next = folded.includes(id) ? folded.filter((f) => f !== id) : [...folded, id];
		setFolded(next);
		try {
			localStorage.setItem(FOLDED_KEY, JSON.stringify(next));
		} catch {
			// Private mode can block the storage. The module still folds.
		}
	};

	if (SHOWN.length === 0) return null;
	return (
		<div className={`home-grid${SIDES.length === 1 ? " one-side" : ""}`}>
			{SIDES.map((list) => (
				<div className="home-side" key={list[0].side}>
					{list.map(({ id, title, Content }) => {
						const isOpen = !folded.includes(id);
						return (
							<section className="home-box" key={id}>
								<h2>
									<button
										type="button"
										className="home-fold"
										aria-expanded={isOpen}
										onClick={() => toggle(id)}
									>
										{title}
										<i className={`hn ${isOpen ? "hn-angle-up" : "hn-angle-down"}`} aria-hidden="true"></i>
									</button>
								</h2>
								{isOpen && (
									<div className="home-content">
										{data ? (
											<Content data={data} presence={presence} now={now} />
										) : (
											<p className="lb-note">{failed ? "This is not available now." : "Loading..."}</p>
										)}
									</div>
								)}
							</section>
						);
					})}
				</div>
			))}
		</div>
	);
}

export default Activity;
