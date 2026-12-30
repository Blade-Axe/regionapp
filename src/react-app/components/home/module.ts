import type { Presence } from "../../hooks/usePresence";
import type { ActivityAnswer } from "../../../worker/history";

// What each module of the home page gets from Activity.tsx.
export type ModuleProps = {
	data: ActivityAnswer;
	presence: Presence;
	now: number; // changes one time each minute
};
