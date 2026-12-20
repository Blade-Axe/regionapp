import { useEffect, useState } from "react";
import { McPixelButton } from "./mc-ui";

const FACES = [0, 1, 2, 3, 4, 5];
const KEY = "panorama-paused";
const SETS = ["night", "day", "overworld", "underground", "nether"];

function readPaused(): boolean {
	try {
		return localStorage.getItem(KEY) === "1";
	} catch {
		return false;
	}
}

function Panorama() {
	const [paused, setPaused] = useState(readPaused);

	// Load the pictures of all themes when the browser is idle.
	// A theme change then finds the pictures in the cache.
	useEffect(() => {
		const run = () => {
			for (const set of SETS) {
				for (const i of FACES) {
					const image = new Image();
					image.src = `/panorama/${set}/panorama_${i}.webp`;
					void image.decode().catch(() => {});
				}
			}
		};
		if ("requestIdleCallback" in window) {
			const id = window.requestIdleCallback(run);
			return () => window.cancelIdleCallback(id);
		}
		const timer = setTimeout(run, 1500);
		return () => clearTimeout(timer);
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
			<div className={`panorama${paused ? " paused" : ""}`} aria-hidden="true">
				<div className="panorama-cube">
					{FACES.map((i) => (
						<div key={i} className={`panorama-face panorama-face-${i}`} />
					))}
				</div>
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