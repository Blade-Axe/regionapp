import { useEffect } from "react";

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
const preloadedImages: HTMLImageElement[] = [];
let bgPreloadPromise: Promise<void> | null = null;

export function preloadBackgrounds(): Promise<void> {
	if (!bgPreloadPromise) {
		bgPreloadPromise = Promise.all(
			BACKGROUND_URLS.map(
				(url) =>
					new Promise<void>((resolve) => {
						const img = new Image();
						img.onload = () => {
							void img.decode().catch(() => {}).finally(resolve);
						};
						img.onerror = () => resolve();
						img.src = url;
						preloadedImages.push(img);
					}),
			),
		).then(() => {});
	}
	return bgPreloadPromise;
}

export function tabBackground(id: string): string {
	const key = id.replace(/^minecraft:/, "").split("/")[0].toLowerCase();
	return TAB_BACKGROUNDS[key] ?? "/advancements/backgrounds/stone.png";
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

export type Person = { name: string; skin: string | null };

// The whitelisted players, for the search and the compare lists.
let namesCache: Promise<Person[]> | null = null;
let namesLoadedAt = 0;
export function loadPeople(): Promise<Person[]> {
	if (!namesCache || Date.now() - namesLoadedAt > 60_000) {
		namesLoadedAt = Date.now();
		namesCache = fetch("/api/names")
			.then((res) => {
				if (!res.ok) throw new Error("Bad response");
				return res.json() as Promise<{ names: string[]; skins?: (string | null)[] }>;
			})
			.then((data) => data.names.map((name, i) => ({ name, skin: data.skins?.[i] ?? null })))
			.catch(() => {
				namesLoadedAt = 0;
				return [];
			});
	}
	return namesCache;
}

export const loadNames = () => loadPeople().then((people) => people.map((p) => p.name));

export function preloadAdvancements(): void {
	void loadDefs().catch(() => {});
	void preloadBackgrounds();
}

export function useAdvancementBackgrounds(): void {
	useEffect(() => {
		void preloadBackgrounds();
	}, []);
}