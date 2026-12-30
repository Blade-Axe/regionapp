const FIRST_WAIT = 3_000;
const LONGEST_WAIT = 300_000;
// The connection stays this long after the last user is gone. The next page then uses it again.
const KEEP_OPEN = 2_000;

type Listener = { onData: (text: string) => void; onError: () => void };

// All parts of the page share one connection, so they cost one Worker request together.
const listeners = new Set<Listener>();
let socket: WebSocket | null = null;
let last: string | null = null; // the last message of the open connection
let wait = FIRST_WAIT;
let retry: ReturnType<typeof setTimeout> | undefined;
let closing: ReturnType<typeof setTimeout> | undefined;

function connect() {
	clearTimeout(retry);
	const protocol = location.protocol === "https:" ? "wss" : "ws";
	const ws = new WebSocket(`${protocol}://${location.host}/api/minecraft/live`);
	socket = ws;
	ws.onmessage = (event) => {
		if (socket !== ws) return;
		wait = FIRST_WAIT;
		last = event.data as string;
		for (const listener of [...listeners]) listener.onData(last);
	};
	ws.onerror = () => {
		if (socket !== ws) return;
		for (const listener of [...listeners]) listener.onError();
	};
	ws.onclose = () => {
		if (socket !== ws) return;
		socket = null;
		last = null;
		if (document.hidden) return;
		// The random part stops all pages from connecting at the same moment.
		retry = setTimeout(connect, wait * (0.75 + Math.random() / 2));
		wait = Math.min(wait * 2, LONGEST_WAIT);
	};
}

function onVisibility() {
	if (document.hidden) clearTimeout(retry);
	else if (!socket) connect();
}

function disconnect() {
	clearTimeout(retry);
	document.removeEventListener("visibilitychange", onVisibility);
	const ws = socket;
	socket = null;
	last = null;
	ws?.close();
}

// Gives the live status to this part of the page. Returns a function that stops it.
// After each failure the wait is two times longer. A hidden tab does not connect again
// until the visitor looks at it. This keeps the number of Worker requests low.
export function openLive(
	onData: (text: string) => void,
	onError: () => void = () => {},
): () => void {
	const listener: Listener = { onData, onError };
	const isFirst = listeners.size === 0;
	listeners.add(listener);

	if (isFirst && closing === undefined) {
		document.addEventListener("visibilitychange", onVisibility);
		connect();
	}
	clearTimeout(closing);
	closing = undefined;

	// The connection is already open. The new part gets the last message.
	if (last !== null) {
		queueMicrotask(() => {
			if (last !== null && listeners.has(listener)) onData(last);
		});
	}

	return () => {
		listeners.delete(listener);
		if (listeners.size > 0) return;
		closing = setTimeout(() => {
			closing = undefined;
			disconnect();
		}, KEEP_OPEN);
	};
}
