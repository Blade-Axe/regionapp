// Makes the pictures of player heads from skin PNGs. The link previews use them.
// A Worker has no canvas, so this file reads and writes the PNG format itself.

const SCALE = 40; // 8 skin pixels become 320 picture pixels
const SIZE = 8 * SCALE;
const SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];

type Skin = { height: number; pixel: (x: number, y: number) => [number, number, number, number] };

async function pipe(data: Uint8Array<ArrayBuffer>, stream: ReadableWritablePair): Promise<Uint8Array<ArrayBuffer>> {
	return new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(stream)).arrayBuffer());
}

// Reads a 64 x 64 skin, or an old 64 x 32 skin. Returns null for a picture that is not a skin.
async function readSkin(png: Uint8Array<ArrayBuffer>): Promise<Skin | null> {
	if (png.length < 33 || SIGNATURE.some((byte, i) => png[i] !== byte)) return null;
	const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
	const width = view.getUint32(16);
	const height = view.getUint32(20);
	const depth = png[24];
	const type = png[25];
	const interlaced = png[28] !== 0;
	const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[type];
	if (width !== 64 || (height !== 64 && height !== 32) || interlaced || !channels) return null;
	// Only a picture with a colour list can have less than 8 bits for each pixel here.
	if (depth !== 8 && !(type === 3 && depth < 8)) return null;

	let palette = new Uint8Array();
	let alpha = new Uint8Array();
	const parts: Uint8Array<ArrayBuffer>[] = [];
	for (let at = 8; at + 12 <= png.length; ) {
		const length = view.getUint32(at);
		const name = String.fromCharCode(...png.subarray(at + 4, at + 8));
		const data = png.subarray(at + 8, at + 8 + length);
		if (name === "PLTE") palette = data;
		if (name === "tRNS" && type === 3) alpha = data;
		if (name === "IDAT") parts.push(data);
		at += length + 12;
	}
	const packed = new Uint8Array(await new Blob(parts).arrayBuffer());
	const raw = await pipe(packed, new DecompressionStream("deflate"));

	// Each row starts with a filter byte. The filter uses the bytes to the left and above.
	const step = channels; // bytes between a byte and the same byte of the pixel to the left
	const stride = (width * channels * depth) / 8;
	if (raw.length < (stride + 1) * height) return null;
	const rows = new Uint8Array(stride * height);
	for (let y = 0; y < height; y++) {
		const filter = raw[y * (stride + 1)];
		for (let i = 0; i < stride; i++) {
			const at = y * stride + i;
			const left = i >= step ? rows[at - step] : 0;
			const up = y > 0 ? rows[at - stride] : 0;
			const corner = i >= step && y > 0 ? rows[at - stride - step] : 0;
			let add = 0;
			if (filter === 1) add = left;
			else if (filter === 2) add = up;
			else if (filter === 3) add = (left + up) >> 1;
			else if (filter === 4) {
				const guess = left + up - corner;
				const a = Math.abs(guess - left);
				const b = Math.abs(guess - up);
				const c = Math.abs(guess - corner);
				add = a <= b && a <= c ? left : b <= c ? up : corner;
			}
			rows[at] = raw[y * (stride + 1) + 1 + i] + add;
		}
	}

	return {
		height,
		pixel: (x, y) => {
			if (type === 3) {
				const byte = rows[y * stride + ((x * depth) >> 3)];
				const index = (byte >> (8 - depth - ((x * depth) & 7))) & ((1 << depth) - 1);
				const p = index * 3;
				return [palette[p] ?? 0, palette[p + 1] ?? 0, palette[p + 2] ?? 0, alpha[index] ?? 255];
			}
			const at = y * stride + x * channels;
			if (type >= 4) {
				const a = rows[at + channels - 1];
				return type === 6
					? [rows[at], rows[at + 1], rows[at + 2], a]
					: [rows[at], rows[at], rows[at], a];
			}
			return type === 2
				? [rows[at], rows[at + 1], rows[at + 2], 255]
				: [rows[at], rows[at], rows[at], 255];
		},
	};
}

function crc32(data: Uint8Array): number {
	let crc = ~0;
	for (const byte of data) {
		crc ^= byte;
		for (let k = 0; k < 8; k++) crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
	}
	return ~crc >>> 0;
}

function chunk(name: string, data: Uint8Array): Uint8Array<ArrayBuffer> {
	const out = new Uint8Array(data.length + 12);
	const view = new DataView(out.buffer);
	view.setUint32(0, data.length);
	for (let i = 0; i < 4; i++) out[4 + i] = name.charCodeAt(i);
	out.set(data, 8);
	view.setUint32(data.length + 8, crc32(out.subarray(4, data.length + 8)));
	return out;
}

// The 64 pixels of a head, row by row, with 3 bytes (red, green, blue) for each pixel.
// Returns null when the skin cannot be read.
export async function headPixels(png: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer> | null> {
	const skin = await readSkin(png);
	if (!skin) return null;
	const pixels = new Uint8Array(64 * 3);
	for (let i = 0; i < 64; i++) {
		const x = i % 8;
		const y = i >> 3;
		const face = skin.pixel(8 + x, 8 + y);
		// Old skins (64 x 32) have no hat layer.
		const hat = skin.height >= 64 ? skin.pixel(40 + x, 8 + y) : [0, 0, 0, 0];
		for (let c = 0; c < 3; c++) {
			pixels[i * 3 + c] = Math.round((hat[c] * hat[3] + face[c] * (255 - hat[3])) / 255);
		}
	}
	return pixels;
}

// "rows" has the pixels. Each row starts with a zero byte (no filter).
// With "colours", a pixel is a number in that list. Without it, a pixel is 3 bytes.
async function writePng(
	width: number,
	height: number,
	rows: Uint8Array<ArrayBuffer>,
	colours?: Uint8Array,
): Promise<Uint8Array<ArrayBuffer>> {
	const header = new Uint8Array(13);
	const view = new DataView(header.buffer);
	view.setUint32(0, width);
	view.setUint32(4, height);
	header.set([8, colours ? 3 : 2], 8);
	const file = new Blob([
		new Uint8Array(SIGNATURE),
		chunk("IHDR", header),
		...(colours ? [chunk("PLTE", colours)] : []),
		chunk("IDAT", await pipe(rows, new CompressionStream("deflate"))),
		chunk("IEND", new Uint8Array()),
	]);
	return new Uint8Array(await file.arrayBuffer());
}

// One large head. Returns null when the skin cannot be read.
export async function headPicture(png: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer> | null> {
	// The picture has a list of 64 colours, one for each pixel of the head. This keeps it small.
	const colours = await headPixels(png);
	if (!colours) return null;
	const rows = new Uint8Array((SIZE + 1) * SIZE);
	for (let y = 0; y < SIZE; y++) {
		const start = y * (SIZE + 1) + 1;
		for (let x = 0; x < 8; x++) {
			rows.fill(Math.floor(y / SCALE) * 8 + x, start + x * SCALE, start + (x + 1) * SCALE);
		}
	}
	return writePng(SIZE, SIZE, rows, colours);
}

// The size that apps use for a large preview picture.
const GRID_WIDTH = 1200;
const GRID_HEIGHT = 630;
const GRID_GAP = 16;
const GRID_BACKGROUND = 0x2e; // the grey of the dark theme

// The Steve head (public/skins/steve.png), for a player without a skin.
const STEVE = fromHex(
	"2e200d2a1d0c2c1e0e271b0a251808261a0b2a1d0c2a1d0d2b1e0c3324133526143c2b18483018452f1a352413291c0b" +
	"3b2a18a47a5fb4876cba8c76b4846cb6876c9c6b50412d19a57a63b98c77a97c6db0816ea57964b28372a6775d98674c" +
	"b98c75e6dadc71568ca97364ad7b6c72578de3d8d8af836ca0674bb5826aa6756a744737744838a97864a7745585583a" +
	"8f5d418e5a3c53351c6f3f306f3e3053351c88583982533971472d6c4329442b13452c14452b13462c147e52387b4f34",
);

export function toHex(bytes: Uint8Array): string {
	return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function fromHex(hex: string): Uint8Array<ArrayBuffer> {
	return Uint8Array.from({ length: hex.length / 2 }, (_, i) => parseInt(hex.slice(i * 2, i * 2 + 2), 16));
}

// All heads in one picture. "null" is a player without a skin.
export function gridPicture(heads: (Uint8Array | null)[]): Promise<Uint8Array<ArrayBuffer>> {
	// Tries each number of columns, and keeps the one with the largest heads.
	let columns = 1;
	let scale = 0;
	for (let c = 1; c <= heads.length; c++) {
		const r = Math.ceil(heads.length / c);
		const fit = Math.floor(
			Math.min(
				((GRID_WIDTH - GRID_GAP) / c - GRID_GAP) / 8,
				((GRID_HEIGHT - GRID_GAP) / r - GRID_GAP) / 8,
			),
		);
		if (fit > scale) [columns, scale] = [c, fit];
	}

	const stride = GRID_WIDTH * 3 + 1;
	const rows = new Uint8Array(stride * GRID_HEIGHT).fill(GRID_BACKGROUND);
	for (let y = 0; y < GRID_HEIGHT; y++) rows[y * stride] = 0;

	const cell = scale * 8 + GRID_GAP;
	const lines = Math.ceil(heads.length / columns);
	const top = Math.floor((GRID_HEIGHT - lines * cell + GRID_GAP) / 2);
	heads.forEach((head, n) => {
		const pixels = head ?? STEVE;
		const line = Math.floor(n / columns);
		// The last line can have fewer heads. It is also in the centre.
		const inLine = Math.min(columns, heads.length - line * columns);
		const left = Math.floor((GRID_WIDTH - inLine * cell + GRID_GAP) / 2) + (n % columns) * cell;
		for (let y = 0; y < 8; y++) {
			const start = (top + line * cell + y * scale) * stride + 1 + left * 3;
			for (let x = 0; x < 8 * scale; x++) {
				const from = (y * 8 + Math.floor(x / scale)) * 3;
				rows[start + x * 3] = pixels[from];
				rows[start + x * 3 + 1] = pixels[from + 1];
				rows[start + x * 3 + 2] = pixels[from + 2];
			}
			// The other picture rows of this skin row are the same.
			for (let k = 1; k < scale; k++) {
				rows.copyWithin(start + k * stride, start, start + 8 * scale * 3);
			}
		}
	});
	return writePng(GRID_WIDTH, GRID_HEIGHT, rows);
}
