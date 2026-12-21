import { useEffect, useState } from "react";

export type AdvItem = {
	parent: string | null;
	tab: string;
	title: string;
	description: string;
	icon: string;
	frame: string;
	hidden: boolean;
	x: number;
	y: number;
};

export type AdvDefs = {
	tabs: { id: string; title: string; icon: string }[];
	items: Record<string, AdvItem>;
};

const TAB_BACKGROUNDS: Record<string, string> = {
	story: "/advancements/backgrounds/stone.png",
	minecraft: "/advancements/backgrounds/stone.png",
	nether: "/advancements/backgrounds/nether.png",
	end: "/advancements/backgrounds/end.png",
	adventure: "/advancements/backgrounds/adventure.png",
	husbandry: "/advancements/backgrounds/husbandry.png",
};

const BACKGROUND_URLS = [...new Set(Object.values(TAB_BACKGROUNDS))];
const bgBlobCache = new Map<string, string>();
let bgPreloadPromise: Promise<void> | null = null;
const bgListeners = new Set<() => void>();

export function preloadBackgrounds(): Promise<void> {
	if (!bgPreloadPromise) {
		bgPreloadPromise = Promise.all(
			BACKGROUND_URLS.map(async (url) => {
				try {
					const res = await fetch(url);
					if (!res.ok) return;
					const blobUrl = URL.createObjectURL(await res.blob());
					const img = new Image();
					img.src = blobUrl;
					await img.decode().catch(() => {});
					bgBlobCache.set(url, blobUrl);
				} catch {
					// Fall back to the original URL if preloading fails.
				} finally {
					for (const notify of bgListeners) notify();
				}
			}),
		).then(() => {});
	}
	return bgPreloadPromise;
}

export function tabBackground(id: string): string {
	const key = id.replace(/^minecraft:/, "").split("/")[0].toLowerCase();
	const raw = TAB_BACKGROUNDS[key] ?? "/advancements/backgrounds/stone.png";
	return bgBlobCache.get(raw) ?? raw;
}

let defsCache: Promise<AdvDefs> | null = null;
export function loadDefs(): Promise<AdvDefs> {
	if (!defsCache) {
		defsCache = fetch("/advancements.json")
			.then((res) => {
				if (!res.ok) throw new Error("Bad response");
				return res.json() as Promise<AdvDefs>;
			})
			.catch((err) => {
				defsCache = null;
				throw err;
			});
	}
	return defsCache;
}

let namesCache: Promise<string[]> | null = null;
let namesLoadedAt = 0;
export function loadNames(): Promise<string[]> {
	if (!namesCache || Date.now() - namesLoadedAt > 60_000) {
		namesLoadedAt = Date.now();
		namesCache = fetch("/api/names")
			.then((res) => {
				if (!res.ok) throw new Error("Bad response");
				return res.json() as Promise<{ names: string[] }>;
			})
			.then((data) => data.names)
			.catch(() => {
				namesLoadedAt = 0;
				return [];
			});
	}
	return namesCache;
}

export function preloadAdvancements(): void {
	void loadDefs().catch(() => {});
	void preloadBackgrounds();
}

export function useAdvancementBackgrounds(): void {
	const [, setTick] = useState(0);

	useEffect(() => {
		const notify = () => setTick((t) => t + 1);
		bgListeners.add(notify);
		void preloadBackgrounds();
		return () => {
			bgListeners.delete(notify);
		};
	}, []);
}