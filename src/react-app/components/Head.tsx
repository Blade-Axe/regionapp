import { useEffect, useRef } from "react";

const imageCache = new Map<string, Promise<HTMLImageElement | null>>();
const STEVE = "/skins/steve.png";

function loadSkin(src: string): Promise<HTMLImageElement | null> {
	const cached = imageCache.get(src);
	if (cached) return cached;

	const pending = new Promise<HTMLImageElement | null>((resolve) => {
		const image = new Image();
		image.onload = () => resolve(image);
		image.onerror = () => {
			imageCache.delete(src);
			resolve(null);
		};
		image.src = src;
	});
	imageCache.set(src, pending);
	return pending;
}

function Head({ src, grey = false }: { src: string | null; grey?: boolean }) {
	const ref = useRef<HTMLCanvasElement>(null);

	useEffect(() => {
		const ctx = ref.current?.getContext("2d");
		if (!ctx) return;
		let cancelled = false;

		// Draws the whole Steve picture, made smaller to fit the 8 by 8 canvas.
		const drawSteve = () =>
			loadSkin(STEVE).then((image) => {
				if (cancelled || !image) return;
				ctx.clearRect(0, 0, 8, 8);
				ctx.imageSmoothingEnabled = true;
				ctx.imageSmoothingQuality = "high";
				ctx.drawImage(image, 0, 0, 8, 8);
			});

		ctx.clearRect(0, 0, 8, 8);
		if (!src) {
			void drawSteve();
			return () => {
				cancelled = true;
			};
		}

		void loadSkin(src).then((image) => {
			if (cancelled) return;
			if (!image) {
				void drawSteve();
				return;
			}
			ctx.imageSmoothingEnabled = false;
			ctx.clearRect(0, 0, 8, 8);
			ctx.drawImage(image, 8, 8, 8, 8, 0, 0, 8, 8);
			// Old skins (64 x 32) have no hat layer.
			if (image.height >= 64) ctx.drawImage(image, 40, 8, 8, 8, 0, 0, 8, 8);
		});

		return () => {
			cancelled = true;
		};
	}, [src]);
	return (
		<canvas
			ref={ref}
			className={grey ? "head grey" : "head"}
			width={8}
			height={8}
			aria-hidden="true"
		/>
	);
}

export default Head;