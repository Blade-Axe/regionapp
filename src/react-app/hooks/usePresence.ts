import { useEffect, useState } from "react";

export type Presence = {
	ready: boolean;
	online: Set<string>;
	lastSeen: Record<string, number>;
	lastJoined: Record<string, number>;
};

type Message = {
	online?: boolean;
	players?: { list?: { uuid: string }[] };
	lastSeen?: Record<string, number>;
	lastJoined?: Record<string, number>;
};

const NONE: Presence = { ready: false, online: new Set(), lastSeen: {}, lastJoined: {} };

// The Worker sends ids without dashes. The leaderboard sends ids with dashes.
export const shortId = (uuid: string) => uuid.replace(/-/g, "").toLowerCase();

export function seenText(p: Presence, uuid: string): string {
	if (!p.ready) return "Status is not available";
	const id = shortId(uuid);
	if (p.online.has(id)) return "Online now";
	const at = p.lastSeen[id];
	return at ? `Last seen: ${new Date(at).toLocaleString()}` : "Last seen: unknown";
}

export function presenceLines(p: Presence, uuid: string): string[] {
	if (!p.ready) return ["Status is not available"];
	const id = shortId(uuid);
	const date = (at: number | undefined) =>
		at ? new Date(at).toLocaleString() : "unknown";
	const online = p.online.has(id);
	return [
		online ? "Online now" : "Offline",
		`Last joined: ${date(p.lastJoined[id])}`,
		online ? "Last seen: now" : `Last seen: ${date(p.lastSeen[id])}`,
	];
}

export function usePresence(): Presence {
	const [presence, setPresence] = useState<Presence>(NONE);

	useEffect(() => {
		let ws: WebSocket | null = null;
		let timer: ReturnType<typeof setTimeout> | undefined;
		let stopped = false;

		const connect = () => {
			const protocol = location.protocol === "https:" ? "wss" : "ws";
			ws = new WebSocket(`${protocol}://${location.host}/api/minecraft/live`);
			ws.onmessage = (event) => {
				const data = JSON.parse(event.data) as Message;
				const list = data.online ? (data.players?.list ?? []) : [];
				setPresence({
					ready: true,
					online: new Set(list.map((p) => shortId(p.uuid))),
					lastSeen: data.lastSeen ?? {},
					lastJoined: data.lastJoined ?? {},
				});
			};
			ws.onclose = () => {
				if (!stopped) timer = setTimeout(connect, 3000);
			};
		};

		connect();
		return () => {
			stopped = true;
			clearTimeout(timer);
			ws?.close();
		};
	}, []);

	return presence;
}