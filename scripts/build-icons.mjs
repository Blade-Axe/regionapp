// Puts the Minecraft icons of the site into three sheets, and writes the CSS for them.
// Run it again after a Minecraft update, or when a component uses a new icon:
//   npm run icons
// The browser downloads a sheet only when the page shows an icon of that sheet.
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import sharp from "sharp";

const SOURCE = "node_modules/@imumd/mcicons";
const OUT = "src/react-app/icons";

// The icons of Nav.tsx, PlayerSearch.tsx, and useTheme.ts. Every page shows them.
const UI = [
	"sweet-berries",
	"oak-door",
	"paper",
	"writable-book",
	"buried-treasure-map",
	"spyglass",
	"totem-of-undying",
	"black-dye",
	"white-dye",
	"green-dye",
	"gray-dye",
	"red-dye",
];
// All items that a player can wear.
const WEARABLE = /-(helmet|chestplate|leggings|boots|skull|head|banner)$|^(elytra|carved-pumpkin)$/;

const manifest = JSON.parse(readFileSync(`${SOURCE}/dist/manifest.json`, "utf8"));
const files = new Map(manifest.items.map((item) => [item.name, item.file]));
const defs = JSON.parse(readFileSync("public/advancements.json", "utf8"));
const advancements = [...defs.tabs, ...Object.values(defs.items)].map((a) =>
	a.icon.replace(/_/g, "-"),
);

const TILE = 64; // the size of each icon in the package
const CELL = TILE + 2; // one empty pixel on each side, so an icon never shows a part of the next one

const done = new Set();
const css = [];

async function sheet(name, wanted) {
	const icons = [...new Set(wanted)].filter((icon) => !done.has(icon)).sort();
	const missing = icons.filter((icon) => !files.has(icon));
	if (missing.length > 0) console.warn(`${name}: no picture for ${missing.join(", ")}`);
	const found = icons.filter((icon) => files.has(icon));
	found.forEach((icon) => done.add(icon));

	const cols = Math.ceil(Math.sqrt(found.length));
	const rows = Math.ceil(found.length / cols);
	const info = await sharp({
		create: {
			width: cols * CELL,
			height: rows * CELL,
			channels: 4,
			background: { r: 0, g: 0, b: 0, alpha: 0 },
		},
	})
		.composite(
			found.map((icon, i) => ({
				input: `${SOURCE}/dist/icons/${files.get(icon)}`,
				left: (i % cols) * CELL + 1,
				top: Math.floor(i / cols) * CELL + 1,
			})),
		)
		.webp({ lossless: true, effort: 6 })
		.toFile(`${OUT}/${name}.webp`);

	// All lengths are parts of --mc-size, so one sheet works for all icon sizes.
	const size = (pixels) => `calc(${pixels / TILE} * var(--mc-size))`;
	css.push(
		`${found.map((icon) => `.mc-${icon}`).join(",")}{background-image:url("./${name}.webp");background-size:${size(cols * CELL)} ${size(rows * CELL)}}`,
		...found.map(
			(icon, i) =>
				`.mc-${icon}{background-position:${size(-(i % cols) * CELL - 1)} ${size(-Math.floor(i / cols) * CELL - 1)}}`,
		),
	);
	console.log(`${name}: ${found.length} icons, ${(info.size / 1024).toFixed(1)} kB`);
}

mkdirSync(OUT, { recursive: true });
await sheet("ui", UI);
await sheet("advancements", advancements);
await sheet(
	"armour",
	[...files.keys()].filter((icon) => WEARABLE.test(icon)),
);

writeFileSync(
	`${OUT}/icons.css`,
	[
		"/*! Made by scripts/build-icons.mjs. Do not edit. Icons: MCicons. Artwork: Mojang Studios. See ASSET-NOTICE.md. */",
		readFileSync(`${SOURCE}/dist/css/core.css`, "utf8").trim(),
		...css,
		"",
	].join("\n"),
);
for (const file of ["LICENSE", "ASSET-NOTICE.md"]) copyFileSync(`${SOURCE}/${file}`, `${OUT}/${file}`);
