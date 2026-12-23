import { useEffect, useState } from "react";

export type Presence = {
	ready: boolean;
	online: Set<string>;
	afk: Map<string, number>;
	lastSeen: Record<string, number>;
	lastJoined: Record<string, number>;
};

type Message = {
	online?: boolean;
	players?: { list?: { uuid: string; afk?: boolean; afkSince?: number }[] };
	lastSeen?: Record<string, number>;
	lastJoined?: Record<string, number>;
};

const NONE: Presence = { ready: false, online: new Set(), afk: new Map(), lastSeen: {}, lastJoined: {} };

// The Worker sends ids without dashes. The leaderboard sends ids with dashes.
export const shortId = (uuid: string) => uuid.replace(/-/g, "").toLowerCase();

function forText(label: string, since?: number): string {
	if (!since) return label;
	const total = Math.max(0, Math.floor((Date.now() - since) / 60000));
	const hours = Math.floor(total / 60);
	return hours > 0 ? `${label} for ${hours}h ${total % 60}m` : `${label} for ${total}m`;
}

export const afkText = (since?: number) => forText("AFK", since);

export function seenText(p: Presence, uuid: string): string {
	if (!p.ready) return "Status is not available";
	const id = shortId(uuid);
	if (p.online.has(id)) return p.afk.has(id) ? "Online, AFK" : "Online";
	const at = p.lastSeen[id];
	return at ? `Last seen: ${new Date(at).toLocaleString()}` : "Last seen: unknown";
}

// Shows the time. Adds the date when the date is not today.
function timeText(at: number | undefined): string {
	if (!at) return "unknown";
	const date = new Date(at);
	const time = date.toLocaleTimeString();
	return date.toDateString() === new Date().toDateString()
		? time
		: `${time}, ${date.toLocaleDateString()}`;
}

export function presenceLines(p: Presence, uuid: string): string[] {
	if (!p.ready) return ["Status is not available"];
	const id = shortId(uuid);
	const joined = `Joined: ${timeText(p.lastJoined[id])}`;
	if (!p.online.has(id)) return ["Offline", joined, `Last seen: ${timeText(p.lastSeen[id])}`];
	const online = forText("Online", p.lastJoined[id]);
	return p.afk.has(id) ? [afkText(p.afk.get(id)), online, joined] : [online, joined];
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
					afk: new Map(
						list.filter((p) => p.afk).map((p): [string, number] => [shortId(p.uuid), p.afkSince ?? 0]),
					),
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