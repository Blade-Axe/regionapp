import { useEffect, useRef, useState } from "react";
import type { ArmourItem, Slot } from "../../worker/armour";

const TRIM_IMAGES: Record<Slot, [suffix: string, src: string]> = {
	head: ["_helmet", "/armour/helmet_trim.png"],
	chest: ["_chestplate", "/armour/chestplate_trim.png"],
	legs: ["_leggings", "/armour/leggings_trim.png"],
	feet: ["_boots", "/armour/boots_trim.png"],
};

const TRIM_COLOURS: Record<string, string> = {
	quartz: "#e3d4c4", iron: "#ececec", netherite: "#625859", redstone: "#971607",
	copper: "#b4684d", gold: "#deb12d", emerald: "#47a036", diamond: "#6eecd2",
	lapis: "#416e97", amethyst: "#9a5cc6", resin: "#fc7812",
};

// These enchantments have one level only. The game shows no number for them.
const NO_LEVEL = new Set([
	"mending", "aqua_affinity", "silk_touch", "binding_curse", "vanishing_curse",
	"channeling", "flame", "infinity", "multishot",
]);
const ROMAN = ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"];
const CURSES: Record<string, string> = {
	binding_curse: "Curse of Binding",
	vanishing_curse: "Curse of Vanishing",
};

const pretty = (id: string) => {
	const text = id.replace(/_/g, " ");
	return text.charAt(0).toUpperCase() + text.slice(1);
};

const enchantText = ({ id, level }: { id: string; level: number }) => {
	const name = CURSES[id] ?? pretty(id);
	return level === 1 && NO_LEVEL.has(id) ? name : `${name} ${ROMAN[level] ?? level}`;
};

// Copies the full address of the icon, so the glint has the same shape.
const setMask = (el: HTMLSpanElement | null) => {
	if (el) el.style.setProperty("--glint-mask", getComputedStyle(el).backgroundImage);
};

function ArmourIcon({ item, slot }: { item: ArmourItem; slot: Slot }) {
	const [hover, setHover] = useState(false);
	const [pinned, setPinned] = useState(false);
	const [pos, setPos] = useState({ top: 0, left: 0 });
	const ref = useRef<HTMLButtonElement>(null);
	const open = hover || pinned;

	const place = () => {
		const box = ref.current?.getBoundingClientRect();
		if (box) {
			setPos({ top: box.bottom + 8, left: Math.max(8, Math.min(box.left, window.innerWidth - 296)) });
		}
	};
	const close = () => {
		setHover(false);
		setPinned(false);
	};

	// The popup closes on an outside press, on Escape, on scroll, and on resize.
	useEffect(() => {
		if (!open) return;
		const hide = () => {
			setHover(false);
			setPinned(false);
		};
		const onPointerDown = (e: PointerEvent) => {
			if (!ref.current?.contains(e.target as Node)) hide();
		};
		const onKeyDown = (e: KeyboardEvent) => {
			if (e.key === "Escape") hide();
		};
		document.addEventListener("pointerdown", onPointerDown);
		document.addEventListener("keydown", onKeyDown);
		window.addEventListener("scroll", hide, true);
		window.addEventListener("resize", hide);
		return () => {
			document.removeEventListener("pointerdown", onPointerDown);
			document.removeEventListener("keydown", onKeyDown);
			window.removeEventListener("scroll", hide, true);
			window.removeEventListener("resize", hide);
		};
	}, [open]);

	const [suffix, trimSrc] = TRIM_IMAGES[slot];
	const trim = item.trim && item.id.endsWith(suffix) ? item.trim : null;
	const colour = trim ? (TRIM_COLOURS[trim.material] ?? "#ffffff") : undefined;

	return (
		<>
			<button
				ref={ref}
				type="button"
				className="armour-button"
				aria-label={`Details of ${item.name || pretty(item.id)}`}
				aria-expanded={open}
				onPointerEnter={(e) => {
					if (e.pointerType !== "mouse") return;
					place();
					setHover(true);
				}}
				onPointerLeave={() => setHover(false)}
				onClick={() => {
					if (pinned) return close();
					place();
					setPinned(true);
				}}
			>
				<span
					key={item.id}
					ref={item.glint ? setMask : undefined}
					className={`mc mc-${item.id.replace(/_/g, "-")} mc-xl armour-icon${item.glint ? " mc-glint" : ""}`}
					aria-hidden="true"
				>
					{trim && (
						<span
							className="armour-trim"
							style={{
								backgroundColor: colour,
								backgroundImage: `url("${trimSrc}")`,
								maskImage: `url("${trimSrc}")`,
							}}
						></span>
					)}
				</span>
			</button>
			{open && (
				<div className="online-pop" role="tooltip" style={pos}>
					<div className={`armour-head${item.glint || item.enchants?.length ? " enchanted" : ""}${item.name ? " renamed" : ""}`}>
                        {item.name || pretty(item.id)}
                    </div>
					{item.enchants?.length ? (
						item.enchants.map((e) => (
							<div key={e.id} className="armour-enchant">{enchantText(e)}</div>
						))
					) : (
						<div className="armour-enchant">No enchantments</div>
					)}
					{item.trim && (
						<div style={{ color: TRIM_COLOURS[item.trim.material] }}>
							{pretty(item.trim.pattern)} trim ({pretty(item.trim.material)})
						</div>
					)}
				</div>
			)}
		</>
	);
}

export default ArmourIcon;