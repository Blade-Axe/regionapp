import { locatorColour } from "./locator";

// The values of a link preview. Discord, WhatsApp, and other apps read them from the page HTML.
export type Preview = {
	tab: string; // the title of the browser tab, the same as useTitle sets
	title: string;
	text: string;
	image?: string; // a path on this site. Without it, the logo of index.html stays.
	large?: boolean; // shows the picture large, below the text
	colour?: string; // the strip at the side. Without it, the colour of index.html stays.
};

// What the Durable Object knows about a player.
export type PlayerPreview = {
	uuid: string;
	name: string;
	skin: string | null;
	whitelisted: boolean;
	place: number | null;
	hours: number;
	deaths: number;
};

export const ABOUT: Preview = {
	tab: "The Region - About",
	title: "About | The Region",
	text: "The history of the server, its age, and the totals of all players.",
};

export const RECORDS: Preview = {
	tab: "The Region - Records",
	title: "Records | The Region",
	text: "The best player for each statistic on the server.",
};

export const COMPARE: Preview = {
	tab: "The Region - Compare players",
	title: "Compare players | The Region",
	text: "Put two players side by side and see who leads in each statistic.",
};

const STATS: Preview = {
	tab: "The Region - Stats",
	title: "Leaderboard | The Region",
	text: "Compare all players by play time, deaths, mob kills, blocks mined, and more.",
};

// "grid" is the key of the picture with all heads. Without it, the logo stays.
export const statsPreview = (grid: string | null): Preview =>
	grid ? { ...STATS, image: `/api/heads/${grid}`, large: true } : STATS;

export const NO_PLAYER: Preview = {
	tab: "The Region - Player not found",
	title: "Player not found | The Region",
	text: "No player with this name was found.",
};

// The home page shows only the MOTD: the first line is the title, the other lines are the text.
// Returns null when the MOTD is empty (server offline). Then the values of index.html stay.
export function homePreview(motd: string): Preview | null {
	const [title, ...rest] = motd
		.split("\n")
		.map((line) => line.replace(/\s+/g, " ").trim())
		.filter((line) => line !== "");
	return title ? { tab: "The Region - Home", title, text: rest.join("\n") } : null;
}

const count = (n: number, one: string, many: string) =>
	`${n.toLocaleString("en-GB")} ${n === 1 ? one : many}`;

export function playerPreview(p: PlayerPreview): Preview {
	const stats = [count(p.hours, "hour played", "hours played"), count(p.deaths, "death", "deaths")];
	if (p.place) stats.push(`rank ${p.place}`);
	return {
		tab: `The Region - ${p.name}`,
		title: `${p.name} | The Region`,
		// The page hides these statistics too, until the visitor asks for them.
		text: p.whitelisted ? stats.join(", ") : "This player is not whitelisted.",
		image: p.skin ? `/api/head/${p.skin}` : "/skins/steve.png",
		colour: locatorColour(p.uuid),
	};
}

// Puts the values into the tags of index.html. HTMLRewriter makes the text safe for HTML.
export function withPreview(page: Response, preview: Preview, origin: string): Response {
	const content = (value: string) => ({
		element: (el: Element) => void el.setAttribute("content", value),
	});
	const rewriter = new HTMLRewriter()
		.on("title", { element: (el) => void el.setInnerContent(preview.tab) })
		.on('meta[name="description"]', content(preview.text))
		.on('meta[property="og:title"]', content(preview.title))
		.on('meta[property="og:description"]', content(preview.text));
	if (preview.image) {
		rewriter.on('meta[property="og:image"]', content(new URL(preview.image, origin).toString()));
	}
	if (preview.large) {
		rewriter.on('meta[name="twitter:card"]', content("summary_large_image"));
	}
	if (preview.colour) {
		rewriter.on('meta[name="theme-color"]', content(preview.colour));
	}

	const res = new Response(page.body, page);
	// This tag is for the file without the changes.
	res.headers.delete("ETag");
	return rewriter.transform(res);
}
