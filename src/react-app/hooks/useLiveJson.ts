import { useEffect, useState } from "react";

type Loaded<T> = { url: string; version: number; data: T | null };

// Loads JSON that has a "version". When the live status shows a newer version,
// it loads the data again. The old data stays on the page until the new data is there.
// "data" is null when the server answers 404. Without a URL, it loads nothing.
export function useLiveJson<T extends { version: number }>(url: string | null, liveVersion: number) {
	const [loaded, setLoaded] = useState<Loaded<T> | null>(null);
	const [failedUrl, setFailedUrl] = useState<string | null>(null);

	useEffect(() => {
		if (!url) return;
		let stale = false;
		load<T>(url)
			.then((data) => {
				if (stale) return;
				setLoaded({ url, version: data?.version ?? 0, data });
				setFailedUrl(null);
			})
			.catch(() => {
				if (!stale) setFailedUrl(url);
			});
		return () => {
			stale = true;
		};
	}, [url]);

	const version = url && loaded?.url === url ? loaded.version : null;

	useEffect(() => {
		if (!url || version === null || liveVersion <= version) return;
		let stale = false;
		let timer: ReturnType<typeof setTimeout> | undefined;

		const refresh = () => {
			load<T>(`${url}${url.includes("?") ? "&" : "?"}v=${liveVersion}`)
				.then((data) => {
					// The higher number stops a second request for the same version.
					if (!stale) {
						setLoaded({ url, version: Math.max(liveVersion, data?.version ?? 0), data });
					}
				})
				// The page keeps the old data. The next version starts a new try.
				.catch(() => {});
		};
		// A hidden tab waits until the visitor looks at it.
		// The short random wait joins pushes that arrive together.
		const plan = () => {
			clearTimeout(timer);
			if (!document.hidden) timer = setTimeout(refresh, 300 + Math.random() * 1200);
		};

		document.addEventListener("visibilitychange", plan);
		plan();
		return () => {
			stale = true;
			clearTimeout(timer);
			document.removeEventListener("visibilitychange", plan);
		};
	}, [url, version, liveVersion]);

	return { data: loaded?.data, failed: url !== null && failedUrl === url };
}

async function load<T>(url: string): Promise<T | null> {
	const res = await fetch(url);
	if (res.status === 404) return null;
	if (!res.ok) throw new Error("Bad response");
	return res.json() as Promise<T>;
}
