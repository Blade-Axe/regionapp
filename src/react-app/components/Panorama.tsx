import { useEffect, useRef, useState } from "react";
import { McPixelButton } from "./mc-ui";

const FACES = [0, 1, 2, 3, 4, 5];
const KEY = "panorama-paused";
const SETS = ["night", "day", "overworld", "nether", "underground"];
const SPEED = (Math.PI * 2) / 180; // 1 revolution per 180s
const PITCH = (8 * Math.PI) / 180;

const VERT_SRC = `
attribute vec2 aPos;
void main() {
	gl_Position = vec4(aPos, 0.0, 1.0);
}`;

const FRAG_SRC = `
precision mediump float;
uniform samplerCube uCube;
uniform vec2 uResolution;
uniform float uYaw;
uniform float uPitch;

void main() {
	vec2 p = (gl_FragCoord.xy - 0.5 * uResolution) / (0.5 * max(uResolution.x, uResolution.y));
	vec3 d = normalize(vec3(p.x, p.y, 1.0));

	float cp = cos(uPitch), sp = sin(uPitch);
	d = vec3(d.x, d.y * cp - d.z * sp, d.y * sp + d.z * cp);

	float cy = cos(uYaw), sy = sin(uYaw);
	d = vec3(d.x * cy + d.z * sy, d.y, -d.x * sy + d.z * cy);

	gl_FragColor = textureCube(uCube, d);
}`;

function readPaused(): boolean {
	try {
		return localStorage.getItem(KEY) === "1";
	} catch {
		return false;
	}
}

function getThemeFaceUrls(): string[] {
	const styles = getComputedStyle(document.documentElement);
	return FACES.map((i) => {
		const raw = styles.getPropertyValue(`--pano-${i}`).trim();
		return raw.match(/url\(["']?(.*?)["']?\)/)?.[1] ?? `/panorama/night/panorama_${i}.webp`;
	});
}

// The files stay in memory, so a theme change does not wait for the network.
const files = new Map<string, Promise<Blob>>();

function getFile(url: string): Promise<Blob> {
	let file = files.get(url);
	if (!file) {
		file = fetch(url, { priority: "low" }).then((res) => {
			if (!res.ok) throw new Error(`${url}: ${res.status}`);
			return res.blob();
		});
		file.catch(() => files.delete(url));
		files.set(url, file);
	}
	return file;
}

const setUrls = (set: string) => FACES.map((i) => `/panorama/${set}/panorama_${i}.webp`);

// Downloads the pictures of the other themes, one at a time, after the page is ready.
async function preloadFiles() {
	const { connection } = navigator as Navigator & { connection?: { saveData?: boolean } };
	if (connection?.saveData) return;
	if (document.readyState !== "complete") {
		await new Promise((done) => window.addEventListener("load", done, { once: true }));
	}
	for (const url of SETS.flatMap(setUrls)) await getFile(url).catch(() => {});
}

function Panorama() {
	const [paused, setPaused] = useState(readPaused);
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const pausedRef = useRef(paused);
	pausedRef.current = paused;

	// Keeps the button above the footer.
	useEffect(() => {
		const footer = document.querySelector(".footer");
		if (!footer) return;
		let frame = 0;

		const update = () => {
			frame = 0;
			// How many pixels of the footer are on the screen.
			const lift = Math.max(0, window.innerHeight - footer.getBoundingClientRect().top);
			document.documentElement.style.setProperty("--footer-lift", `${lift}px`);
		};
		const schedule = () => {
			if (!frame) frame = requestAnimationFrame(update);
		};

		update();
		window.addEventListener("scroll", schedule, { passive: true });
		window.addEventListener("resize", schedule);
		// The page height changes when new content loads.
		const observer = new ResizeObserver(schedule);
		observer.observe(document.body);

		return () => {
			window.removeEventListener("scroll", schedule);
			window.removeEventListener("resize", schedule);
			observer.disconnect();
			cancelAnimationFrame(frame);
			document.documentElement.style.removeProperty("--footer-lift");
		};
	}, []);

	useEffect(() => {
		const canvas = canvasRef.current;
		if (!canvas) return;
		const gl = canvas.getContext("webgl", { alpha: false, antialias: false });
		if (!gl) return;

		const compile = (type: number, src: string) => {
			const s = gl.createShader(type)!;
			gl.shaderSource(s, src);
			gl.compileShader(s);
			return s;
		};

		const prog = gl.createProgram()!;
		gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT_SRC));
		gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FRAG_SRC));
		gl.linkProgram(prog);
		gl.useProgram(prog);

		const buf = gl.createBuffer();
		gl.bindBuffer(gl.ARRAY_BUFFER, buf);
		gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
		const aPos = gl.getAttribLocation(prog, "aPos");
		gl.enableVertexAttribArray(aPos);
		gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

		const uRes = gl.getUniformLocation(prog, "uResolution");
		const uYaw = gl.getUniformLocation(prog, "uYaw");
		const uPitch = gl.getUniformLocation(prog, "uPitch");

		// Match CSS cube face indices: 0=front(+Z), 1=right(+X), 2=back(-Z), 3=left(-X), 4=top(+Y), 5=bottom(-Y)
		const targets = [
			gl.TEXTURE_CUBE_MAP_POSITIVE_Z,
			gl.TEXTURE_CUBE_MAP_POSITIVE_X,
			gl.TEXTURE_CUBE_MAP_NEGATIVE_Z,
			gl.TEXTURE_CUBE_MAP_NEGATIVE_X,
			gl.TEXTURE_CUBE_MAP_POSITIVE_Y,
			gl.TEXTURE_CUBE_MAP_NEGATIVE_Y,
		];

		const createTexture = (faces: ImageBitmap[]) => {
			const tex = gl.createTexture();
			gl.bindTexture(gl.TEXTURE_CUBE_MAP, tex);
			gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
			gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
			gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
			gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
			faces.forEach((face, i) => {
				gl.texImage2D(targets[i], 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, face);
				face.close();
			});
			gl.generateMipmap(gl.TEXTURE_CUBE_MAP);
			return tex;
		};

		// One texture for each theme. A theme change only selects a different texture.
		const textures = new Map<string, Promise<WebGLTexture | null>>();
		const prepare = (urls: string[]) => {
			const key = urls.join();
			let texture = textures.get(key);
			if (!texture) {
				texture = Promise.all(
					urls.map(async (url) => createImageBitmap(await getFile(url))),
				).then(createTexture);
				texture.catch(() => textures.delete(key));
				textures.set(key, texture);
			}
			return texture;
		};

		let current: WebGLTexture | null = null;
		let uploadToken = 0;

		const loadTheme = () => {
			const token = ++uploadToken;
			prepare(getThemeFaceUrls())
				.then((texture) => {
					if (token !== uploadToken) return;
					if (!current) void preloadFiles();
					current = texture;
					draw();
				})
				.catch(() => {});
		};

		// The visitor points at the theme control, so a theme change can come next.
		// The textures use much graphics memory, so they are not made before this moment.
		const onThemeControl = (e: Event) => {
			if (!(e.target as Element).closest?.(".theme-dropdown")) return;
			document.removeEventListener("pointerover", onThemeControl);
			document.removeEventListener("focusin", onThemeControl);
			for (const set of SETS) prepare(setUrls(set)).catch(() => {});
		};
		document.addEventListener("pointerover", onThemeControl);
		document.addEventListener("focusin", onThemeControl);

		const resize = () => {
			const dpr = Math.min(window.devicePixelRatio || 1, 2);
			const w = Math.floor(canvas.clientWidth * dpr);
			const h = Math.floor(canvas.clientHeight * dpr);
			if (canvas.width !== w || canvas.height !== h) {
				canvas.width = w;
				canvas.height = h;
				gl.viewport(0, 0, w, h);
			}
		};

		let yaw = 0;
		let last = performance.now();
		let rafId = 0;
		const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

		const draw = () => {
			if (!current) return;
			resize();
			gl.bindTexture(gl.TEXTURE_CUBE_MAP, current);
			gl.uniform2f(uRes, canvas.width, canvas.height);
			gl.uniform1f(uYaw, yaw);
			gl.uniform1f(uPitch, PITCH);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
		};

		const tick = (now: number) => {
			const dt = Math.min((now - last) / 1000, 0.1);
			last = now;
			if (!pausedRef.current && !reducedMotion.matches) {
				yaw = (yaw + dt * SPEED) % (Math.PI * 2);
			}
			draw();
			rafId = requestAnimationFrame(tick);
		};

		loadTheme();
		rafId = requestAnimationFrame(tick);

		const themeObserver = new MutationObserver(loadTheme);
		themeObserver.observe(document.documentElement, {
			attributes: true,
			attributeFilter: ["data-theme"],
		});
		window.addEventListener("resize", draw);

		return () => {
			uploadToken++;
			cancelAnimationFrame(rafId);
			themeObserver.disconnect();
			window.removeEventListener("resize", draw);
			document.removeEventListener("pointerover", onThemeControl);
			document.removeEventListener("focusin", onThemeControl);
			for (const texture of textures.values()) texture.then((t) => gl.deleteTexture(t), () => {});
			gl.deleteBuffer(buf);
			gl.deleteProgram(prog);
		};
	}, []);

	const toggle = () => {
		const next = !paused;
		setPaused(next);
		try {
			localStorage.setItem(KEY, next ? "1" : "0");
		} catch {
			// The browser does not allow storage. The choice is not saved.
		}
	};

	return (
		<>
			<div className="panorama" aria-hidden="true">
				<canvas ref={canvasRef} className="panorama-canvas" />
			</div>
			<McPixelButton
				size="xs"
				className="panorama-toggle"
				aria-label={paused ? "Play the background" : "Pause the background"}
				onClick={toggle}
			>
				{paused ? "Play" : "Pause"}
			</McPixelButton>
		</>
	);
}

export default Panorama;