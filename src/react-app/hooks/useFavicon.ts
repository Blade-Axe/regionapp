import { useEffect } from "react";

// Draws the face and hat of a skin as the icon of the tab.
// The old icon comes back when the page closes or the skin changes.
export function useFavicon(src: string | null, whole = false) {
	useEffect(() => {
		if (!src) return;
		const link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
		if (!link) return;

		const oldHref = link.getAttribute("href");
		const oldType = link.getAttribute("type");
		let cancelled = false;

		const image = new Image();
		image.onload = () => {
			if (cancelled) return;
			const canvas = document.createElement("canvas");
			canvas.width = 64;
			canvas.height = 64;
			const ctx = canvas.getContext("2d");
			if (!ctx) return;
			if (whole) {
                // A finished face picture. Draw all of it.
                ctx.imageSmoothingEnabled = true;
                ctx.imageSmoothingQuality = "high";
                ctx.drawImage(image, 0, 0, 64, 64);
            } else {
                ctx.imageSmoothingEnabled = false;
                ctx.drawImage(image, 8, 8, 8, 8, 0, 0, 64, 64);
                // Old skins (64 x 32) have no hat layer.
                if (image.height >= 64) ctx.drawImage(image, 40, 8, 8, 8, 0, 0, 64, 64);
            }
			link.setAttribute("type", "image/png");
			link.setAttribute("href", canvas.toDataURL("image/png"));
		};
		image.src = src;

		return () => {
			cancelled = true;
			if (oldHref !== null) link.setAttribute("href", oldHref);
			if (oldType !== null) link.setAttribute("type", oldType);
		};
	}, [src, whole]);
}