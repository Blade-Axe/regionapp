// The colour of a player on the locator bar of the game (Java Edition).
// The game makes it from the UUID: it takes Java's UUID.hashCode(), keeps the lowest 24 bits
// as red, green, and blue, and sets the brightness (HSV) to 0.9.
// A team colour or "/waypoint modify" replaces this colour in the game. The site does not know those.
// The Worker and the player page both use this file.
export function locatorColour(uuid: string): string {
	const hex = uuid.replace(/-/g, "");
	let hash = 0;
	for (let i = 0; i < 32; i += 8) hash ^= parseInt(hex.slice(i, i + 8), 16);

	const rgb = [(hash >> 16) & 255, (hash >> 8) & 255, hash & 255];
	const max = Math.max(...rgb);
	// The brightest part becomes 0.9 x 255. The other parts keep their ratio to it.
	const bright = rgb.map((part) => Math.round(max === 0 ? 229.5 : (part * 229.5) / max));
	return `#${bright.map((part) => part.toString(16).padStart(2, "0")).join("")}`;
}
