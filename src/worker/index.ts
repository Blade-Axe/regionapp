import { Hono, type Context } from "hono";
import { EMPTY } from "./mc-status";
import { legacyToHtml, stripCodes } from "./motd";
import { DEFAULT_COLUMNS, isKey } from "./metrics";
import { normalizeId, parseSkins } from "./skins";
import { parseArmour } from "./armour";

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

export default app;
