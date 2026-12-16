// Builds public/advancements.json from a Minecraft server jar.
// Usage: node scripts/build-advancements.mjs <server.jar> [out.json]
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { strFromU8, unzipSync } from "fflate";

const jarPath = process.argv[2];
const outPath = process.argv[3] ?? "public/advancements.json";
if (!jarPath) {
	console.error("Usage: node scripts/build-advancements.mjs <server.jar> [out.json]");
	process.exit(1);
}

const PREFIX = "data/minecraft/advancement/";
const LANG = "assets/minecraft/lang/en_us.json";
const NESTED = "META-INF/versions/";

const wanted = (name) =>
	(name.startsWith(PREFIX) && name.endsWith(".json") && !name.startsWith(PREFIX + "recipes/")) ||
	name === LANG ||
	(name.startsWith(NESTED) && name.endsWith(".jar"));

// A Paperclip jar holds the real server jar inside it. Open the inner jar if needed.
function readJar(bytes) {
	const files = unzipSync(bytes, { filter: (f) => wanted(f.name) });
	const names = Object.keys(files);
	if (names.some((n) => n.startsWith(PREFIX))) return files;
	for (const name of names.filter((n) => n.endsWith(".jar"))) {
		const inner = readJar(files[name]);
		if (inner) return inner;
	}
	return null;
}

const files = readJar(new Uint8Array(readFileSync(jarPath)));
if (!files) {
	console.error("No advancement files found in this jar. Try another jar.");
	process.exit(1);
}

const lang = files[LANG] ? JSON.parse(strFromU8(files[LANG])) : {};
if (!files[LANG]) console.warn("No en_us.json in this jar. Titles come from the ids.");

const fromId = (id) => {
	const text = id.split("/").pop().replace(/_/g, " ");
	return text.charAt(0).toUpperCase() + text.slice(1);
};
const text = (component, fallback) => {
	if (typeof component === "string") return component;
	if (component?.translate) return lang[component.translate] ?? component.fallback ?? fallback;
	return component?.text ?? fallback;
};
const strip = (id) => id.replace(/^minecraft:/, "");

const items = {};
for (const [name, data] of Object.entries(files)) {
	if (!name.startsWith(PREFIX)) continue;
	const id = name.slice(PREFIX.length, -".json".length);
	const json = JSON.parse(strFromU8(data));
	const d = json.display;
	if (!d) continue;
	items[id] = {
		parent: json.parent ? strip(json.parent) : null,
		tab: "",
		title: text(d.title, fromId(id)),
		description: text(d.description, ""),
		icon: strip(d.icon?.id ?? d.icon?.item ?? "barrier"),
		frame: d.frame ?? "task",
		hidden: d.hidden === true,
		x: 0,
		y: 0,
	};
}

// Layout. The x value is the depth. The y value puts each parent in the middle of its children.
const kids = {};
const roots = [];
for (const [id, item] of Object.entries(items)) {
	if (!item.parent) roots.push(id);
	else if (items[item.parent]) (kids[item.parent] ??= []).push(id);
	else console.warn(`Skipped ${id}: the parent ${item.parent} has no display.`);
}

let row = 0;
function place(id, depth, tab) {
	const item = items[id];
	item.tab = tab;
	item.x = depth;
	const list = (kids[id] ?? []).sort();
	if (list.length === 0) {
		item.y = row++;
		return;
	}
	for (const child of list) place(child, depth + 1, tab);
	item.y = (items[list[0]].y + items[list[list.length - 1]].y) / 2;
}

const ORDER = ["story", "nether", "end", "adventure", "husbandry"];
const rank = (id) => {
	const i = ORDER.indexOf(id.split("/")[0]);
	return i === -1 ? ORDER.length : i;
};

const tabs = [];
for (const root of roots.sort((a, b) => rank(a) - rank(b) || a.localeCompare(b))) {
	row = 0;
	place(root, 0, root);
	const shift = items[root].y;
	for (const item of Object.values(items)) if (item.tab === root) item.y -= shift;
	tabs.push({ id: root, title: items[root].title, icon: items[root].icon });
}

// Remove items that no tab reached.
for (const [id, item] of Object.entries(items)) if (!item.tab) delete items[id];

mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, JSON.stringify({ tabs, items }));
console.log(`Wrote ${outPath}: ${tabs.length} tabs, ${Object.keys(items).length} advancements.`);