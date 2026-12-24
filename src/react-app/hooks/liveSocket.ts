const FIRST_WAIT = 3_000;
const LONGEST_WAIT = 300_000;

// Keeps one connection to the live status. Returns a function that closes it.
// After each failure the wait is two times longer. A hidden tab does not connect again
// until the visitor looks at it. This keeps the number of Worker requests low.
export function openLive(
	onData: (text: string) => void,
	onError: () => void = () => {},
): () => void {
	let ws: WebSocket | null = null;
	let timer: ReturnType<typeof setTimeout> | undefined;
	let wait = FIRST_WAIT;
	let stopped = false;

	const connect = () => {
		clearTimeout(timer);
		const protocol = location.protocol === "https:" ? "wss" : "ws";
		const socket = new WebSocket(`${protocol}://${location.host}/api/minecraft/live`);
		ws = socket;
		socket.onmessage = (event) => {
			wait = FIRST_WAIT;
			onData(event.data as string);
		};
		socket.onerror = () => {
			if (!stopped) onError();
		};
		socket.onclose = () => {
			if (stopped) return;
			ws = null;
			if (document.hidden) return;
			// The random part stops all pages from connecting at the same moment.
			timer = setTimeout(connect, wait * (0.75 + Math.random() / 2));
			wait = Math.min(wait * 2, LONGEST_WAIT);
		};
	};

	const onVisibility = () => {
		if (document.hidden) clearTimeout(timer);
		else if (!ws) connect();
	};

	document.addEventListener("visibilitychange", onVisibility);
	connect();

	return () => {
		stopped = true;
		clearTimeout(timer);
		document.removeEventListener("visibilitychange", onVisibility);
		ws?.close();
	};
}
