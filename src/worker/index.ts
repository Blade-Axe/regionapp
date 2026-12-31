import { Hono, type Context } from "hono";
import { EMPTY } from "./mc-status";
import { legacyToHtml, stripCodes } from "./motd";
import { DEFAULT_COLUMNS, isKey } from "./metrics";
import { normalizeId, parseSkins } from "./skins";
import { parseArmour } from "./armour";
import { headPicture } from "./head";
import {
	ABOUT,
	COMPARE,
	NO_PLAYER,
	RECORDS,
	homePreview,
	playerPreview,
	statsPreview,
	withPreview,
	type PlayerPreview,
	type Preview,
} from "./preview";

export { McStatus } from "./mc-status";
const app = new Hono<{ Bindings: Env }>();

// Local development only: "npm run dev" with DEV_SEED=true in .dev.vars.
// The build removes this block, so the live Worker does not contain the test data.
// The seed runs again every 2 minutes. This keeps the status online,
// because the alarm sets the status to offline after 240 seconds.
if (import.meta.env.DEV) {
	let lastSeed = 0;
	app.use("/api/*", async (c, next) => {
		if (c.env.DEV_SEED === "true" && Date.now() - lastSeed > 120_000) {
			lastSeed = Date.now();
			const { seedDev } = await import("./dev-seed");
			await seedDev(c.env.MC_STATUS.getByName("main"));
		}
		await next();
	});
}

type PluginPayload = {
	heartbeat?: boolean;
	online?: boolean;
	motd?: string;
	version?: string;
	days?: number;
	max?: number;
	players?: { name: string; uuid: string; afk?: boolean; afkSince?: number }[];
	skins?: Record<string, string>;
};

// A request with "v" (the data version) asks for data that does not change. It stays for one hour.
const VERSION_CACHE_SECONDS = 3600;
const NO_VERSION_CACHE_SECONDS = 60;

// Keeps an answer in the cache of Cloudflare. The Durable Object does not run on a hit.
// The key is a path that the route makes, plus "v". Other URL parameters are not in the key,
// so they cannot go around the cache. The object makes the JSON text. The Worker does not parse it.
async function cached(
	c: Context<{ Bindings: Env }>,
	path: string,
	build: () => Promise<string | null>,
	seconds = NO_VERSION_CACHE_SECONDS,
): Promise<Response> {
	const v = /^\d{1,15}$/.exec(c.req.query("v") ?? "")?.[0];
	const key = new URL(path, c.req.url);
	if (v) key.searchParams.set("v", v);

	const cache = caches.default;
	const hit = await cache.match(key.toString());
	if (hit) return hit;

	const text = await build();
	// The long time is only for an answer that has the version of the request.
	const age = v && text?.startsWith(`{"version":${v},`) ? VERSION_CACHE_SECONDS : seconds;
	const res = new Response(text ?? '{"error":"Not found"}', {
		status: text === null ? 404 : 200,
		headers: { "Content-Type": "application/json", "Cache-Control": `public, max-age=${age}` },
	});
	c.executionCtx.waitUntil(cache.put(key.toString(), res.clone()));
	return res;
}

app.get("/api/minecraft", async (c) => {
	c.header("Cache-Control", "no-store");
	return c.json(await c.env.MC_STATUS.getByName("main").getState());
});

app.get("/api/minecraft/live", (c) => {
	if (c.req.header("Upgrade")?.toLowerCase() !== "websocket") {
		return c.text("Expected WebSocket", 426);
	}
	return c.env.MC_STATUS.getByName("main").fetch(c.req.raw);
});

app.get("/api/ping", (c) => c.text("pong"));

app.post("/api/minecraft/update", async (c) => {
	if (!c.env.MC_SECRET || c.req.header("Authorization") !== `Bearer ${c.env.MC_SECRET}`) {
        return c.text("Unauthorized", 401);
    }
	const body = await c.req.json<PluginPayload>();
	const stub = c.env.MC_STATUS.getByName("main");

	if (body.heartbeat) {
		return (await stub.heartbeat()) ? c.body(null, 204) : c.body(null, 205);
	}

	const skins = parseSkins(body.skins);
	if (Object.keys(skins).length > 0) await stub.saveSkins(skins);

	if (body.online === false) {
		await stub.setState(EMPTY);
		return c.body(null, 204);
	}

	const players = (body.players ?? []).slice(0, 200).map((p) => ({
		name: String(p.name).slice(0, 32),
		uuid: normalizeId(String(p.uuid)),
		skin: null,
		afk: p.afk === true,
		afkSince: Number(p.afkSince) || 0,
	}));
	const motd = String(body.motd ?? "").slice(0, 500);

	await stub.setState({
		online: true,
		motd: stripCodes(motd),
		motdHtml: legacyToHtml(motd),
		version: String(body.version ?? ""),
		days: Math.max(0, Math.floor(Number(body.days) || 0)),
		players: { online: players.length, max: Number(body.max) || 0, list: players },
	});
	return c.body(null, 204);
});

app.post("/api/stats/update", async (c) => {
	if (!c.env.MC_SECRET || c.req.header("Authorization") !== `Bearer ${c.env.MC_SECRET}`) {
		return c.text("Unauthorized", 401);
	}
	// The object unpacks and reads the body. Its CPU limit is much higher than the 10 ms of a Worker.
	return c.env.MC_STATUS.getByName("main").fetch(c.req.raw);
});

app.post("/api/skins/update", async (c) => {
	if (!c.env.MC_SECRET || c.req.header("Authorization") !== `Bearer ${c.env.MC_SECRET}`) {
		return c.text("Unauthorized", 401);
	}
	const body = await c.req.json<{ skins?: Record<string, string> }>();
	await c.env.MC_STATUS.getByName("main").saveSkins(parseSkins(body.skins));
	return c.body(null, 204);
});

app.post("/api/armour/update", async (c) => {
	if (!c.env.MC_SECRET || c.req.header("Authorization") !== `Bearer ${c.env.MC_SECRET}`) {
		return c.text("Unauthorized", 401);
	}
	const body = await c.req.json<{ armour?: unknown }>();
	await c.env.MC_STATUS.getByName("main").saveArmour(parseArmour(body.armour));
	return c.body(null, 204);
});

app.get("/api/leaderboard", (c) => {
	const raw = c.req.query("columns") ?? "";
	const params = new URL(c.req.url).searchParams;
	if (
		[...params.keys()].some((k) => k !== "columns" && k !== "v") ||
		params.getAll("columns").length > 1
	) {
		return c.json({ error: "Bad query" }, 400);
	}
	const requested = raw === "" ? [] : [...new Set(raw.split(","))];
	if (requested.length > 5 || !requested.every(isKey)) {
		return c.json({ error: "Bad columns" }, 400);
	}
	const keys = requested.length > 0 ? requested : DEFAULT_COLUMNS; //uses default columns on load
	return cached(c, `/api/leaderboard?columns=${keys.join(",")}`, async () =>
		c.env.MC_STATUS.getByName("main").getLeaderboard(keys),
	);
});

// Without "q", the answer has all statistic keys. The page searches them in the browser.
// With "q", the Worker searches. Pages that were open before the update still use this.
app.get("/api/stats/search", (c) => {
	const q = c.req.query("q")?.slice(0, 60).toLowerCase();
	const path = q === undefined ? "" : `?q=${encodeURIComponent(q)}`;
	const build = async () => {
		const stub = c.env.MC_STATUS.getByName("main");
		return q === undefined ? stub.getCatalog() : stub.searchCatalog(q);
	};
	return cached(c, `/api/stats/search${path}`, build, 300);
});

app.get("/api/players/:uuid", (c) => {
	const uuid = c.req.param("uuid");
	if (!/^[0-9a-f-]{36}$/i.test(uuid)) return c.json({ error: "Bad id" }, 400);
	return cached(c, `/api/players/${uuid}`, async () =>
		c.env.MC_STATUS.getByName("main").getPlayer(uuid),
	);
});

app.get("/api/users/:name", (c) => {
	// The search for a name ignores upper case, so all spellings share one cache entry.
	const name = c.req.param("name").toLowerCase();
	if (!/^[a-z0-9_.-]{1,32}$/.test(name)) return c.json({ error: "Bad name" }, 400);
	return cached(c, `/api/users/${name}`, async () =>
		c.env.MC_STATUS.getByName("main").getProfile(name),
	);
});

// The three best players. The page draws a star next to each of them.
app.get("/api/top", (c) =>
	cached(c, "/api/top", async () => c.env.MC_STATUS.getByName("main").getTop()),
);

// Serves a skin picture. The hash is the content, so the browser can keep it for ever.
app.get("/api/skin/:hash", async (c) => {
	const hash = c.req.param("hash");
	if (!/^[0-9a-f]{16,80}$/i.test(hash)) return c.text("Bad id", 400);

	const upstream = await fetch(`https://textures.minecraft.net/texture/${hash}`, {
		cf: { cacheTtl: 86400, cacheEverything: true },
	});
	if (!upstream.ok) return c.text("Not found", 404);

	return new Response(upstream.body, {
		headers: {
			"Content-Type": "image/png",
			"Cache-Control": "public, max-age=31536000, immutable",
		},
	});
});

// The head of a skin as a larger picture, for the link previews.
// The hash is the content, so the answer never changes.
app.get("/api/head/:hash", async (c) => {
	const hash = c.req.param("hash").toLowerCase();
	if (!/^[0-9a-f]{16,80}$/.test(hash)) return c.text("Bad id", 400);

	const cache = caches.default;
	const key = new URL(`/api/head/${hash}`, c.req.url).toString();
	const hit = await cache.match(key);
	if (hit) return hit;

	const upstream = await fetch(`https://textures.minecraft.net/texture/${hash}`, {
		cf: { cacheTtl: 86400, cacheEverything: true },
	});
	const picture = upstream.ok
		? await headPicture(new Uint8Array(await upstream.arrayBuffer())).catch(() => null)
		: null;
	if (!picture) return c.redirect("/skins/steve.png");

	const res = new Response(picture, {
		headers: {
			"Content-Type": "image/png",
			"Cache-Control": "public, max-age=31536000, immutable",
		},
	});
	c.executionCtx.waitUntil(cache.put(key, res.clone()));
	return res;
});

// The heads of all whitelisted players in one picture, for the preview of the stats page.
// The key changes when a skin or the whitelist changes, so apps then load the new picture.
app.get("/api/heads/:key", async (c) => {
	const key = c.req.param("key");
	if (!/^[0-9a-f]{16}$/.test(key)) return c.text("Bad id", 400);

	const cache = caches.default;
	const url = new URL(`/api/heads/${key}`, c.req.url).toString();
	const hit = await cache.match(url);
	if (hit) return hit;

	// The object makes the picture. That needs more than the 10 ms CPU time of a Worker.
	const grid = await c.env.MC_STATUS.getByName("main").getGrid();
	if (!grid) return c.redirect("/logo.png");
	// A picture for an old key, or with a skin that did not load, stays for 5 minutes only.
	const final = grid.complete && grid.key === key;
	const res = new Response(grid.png, {
		headers: {
			"Content-Type": "image/png",
			"Cache-Control": final ? "public, max-age=31536000, immutable" : "public, max-age=300",
		},
	});
	c.executionCtx.waitUntil(cache.put(url, res.clone()));
	return res;
});

app.get("/api/about", (c) =>
	cached(c, "/api/about", async () =>
		c.env.MC_STATUS.getByName("main").getServerTotals(),
	),
);

app.get("/api/advancements", (c) =>
	cached(c, "/api/advancements", async () =>
		c.env.MC_STATUS.getByName("main").getServerAdvancements(),
	),
);

app.get("/api/names", (c) =>
	cached(c, "/api/names", async () =>
		c.env.MC_STATUS.getByName("main").getNames(),
	),
);

// The best player for each statistic.
app.get("/api/records", (c) =>
	cached(c, "/api/records", async () => c.env.MC_STATUS.getByName("main").getRecords()),
);

// The feed, the most active players, and the online time of the server, in one answer for the home page.
// Here "v" is the "activityVersion" of the live message.
app.get("/api/activity", (c) =>
	cached(c, "/api/activity", async () => c.env.MC_STATUS.getByName("main").getActivity()),
);

// The daily totals of one player. A new row comes one time each day, so 10 minutes is short enough.
app.get("/api/history/:name", (c) => {
	const name = c.req.param("name").toLowerCase();
	if (!/^[a-z0-9_.-]{1,32}$/.test(name)) return c.json({ error: "Bad name" }, 400);
	// With "?stat=mined:diamond_ore", the answer has only this statistic.
	const stat = c.req.query("stat");
	if (stat !== undefined) {
		if (!isKey(stat)) return c.json({ error: "Bad statistic" }, 400);
		return cached(
			c,
			`/api/history/${name}?${new URLSearchParams({ stat }).toString()}`,
			async () => c.env.MC_STATUS.getByName("main").getStatHistory(name, stat),
			600,
		);
	}
	return cached(
		c,
		`/api/history/${name}`,
		async () => c.env.MC_STATUS.getByName("main").getHistory(name),
		600,
	);
});

// The pages below come here first (run_worker_first in wrangler.json), so that each one
// gets its own link preview. A click on a link inside the site does not send a request here.
async function page(c: Context<{ Bindings: Env }>, preview: Preview | null): Promise<Response> {
	const html = await c.env.ASSETS.fetch(new URL("/", c.req.url));
	return preview ? withPreview(html, preview, new URL(c.req.url).origin) : html;
}

app.get("/", async (c) => {
	try {
		// This address is only a key for the cache, like the one of the players below.
		const res = await cached(
			c,
			"/api/preview-home",
			async () => {
				const { motd } = await c.env.MC_STATUS.getByName("main").getState();
				return JSON.stringify({ motd });
			},
			300,
		);
		return page(c, homePreview((await res.json<{ motd: string }>()).motd));
	} catch (error) {
		console.error("Preview failed", error);
		return page(c, null);
	}
});

app.get("/about", (c) => page(c, ABOUT));
app.get("/records", (c) => page(c, RECORDS));
app.get("/compare", (c) => page(c, COMPARE));

app.get("/stats", async (c) => {
	try {
		const res = await cached(
			c,
			"/api/preview-stats",
			async () => JSON.stringify({ grid: await c.env.MC_STATUS.getByName("main").getGridKey() }),
			300,
		);
		return page(c, statsPreview((await res.json<{ grid: string | null }>()).grid));
	} catch (error) {
		console.error("Preview failed", error);
		return page(c, statsPreview(null));
	}
});

app.get("/user/:name", async (c) => {
	const name = c.req.param("name").toLowerCase();
	if (!/^[a-z0-9_.-]{1,32}$/.test(name)) return page(c, NO_PLAYER);
	try {
		// The name is only a key for the cache. There is no route with this address.
		const res = await cached(
			c,
			`/api/preview/${name}`,
			async () => c.env.MC_STATUS.getByName("main").getPreview(name),
			300,
		);
		return page(c, res.ok ? playerPreview(await res.json<PlayerPreview>()) : NO_PLAYER);
	} catch (error) {
		// The page must open, also when the preview fails.
		console.error("Preview failed", error);
		return page(c, null);
	}
});

// Other addresses below /user/ get the page without a change.
app.get("/user/*", (c) => page(c, null));

export default app;
