import { useEffect, useLayoutEffect, useRef, useState } from "react";

type Props = {
	online: boolean;
	title: string;
	// Set both to make the dot clickable. The card shows them.
	lines?: string[];
};

function OnlineDot({ online, title, lines }: Props) {
	const [pos, setPos] = useState<{ top: number; left: number; anchorTop: number } | null>(null);
	const dotRef = useRef<HTMLSpanElement>(null);
	const popRef = useRef<HTMLDivElement>(null);
	const clickable = lines !== undefined;
	const open = pos !== null;

	const toggle = () => {
		if (open) {
			setPos(null);
			return;
		}
		const box = dotRef.current?.getBoundingClientRect();
		if (!box) return;
				setPos({
			top: box.bottom + 4,
			left: Math.max(8, Math.min(box.left, window.innerWidth - 296)),
			anchorTop: box.top,
		});
	};

		// Opens the card above the dot when it does not fit below the dot.
	useLayoutEffect(() => {
		const pop = popRef.current;
		if (!open || !pop || !pos) return;
		const height = pop.getBoundingClientRect().height;
		const fitsBelow = pos.top + height <= window.innerHeight - 8;
		const fitsAbove = pos.anchorTop - height - 4 >= 0;
		if (!fitsBelow && fitsAbove) {
			pop.style.top = `${pos.anchorTop - height - 4}px`;
		}
	}, [open, pos]);

	// The card closes on an outside click, on Escape, on scroll, and on resize.
	useEffect(() => {
		if (!open) return;
		const close = () => setPos(null);
		const onPointerDown = (e: MouseEvent) => {
			const target = e.target as Node;
			if (!dotRef.current?.contains(target) && !popRef.current?.contains(target)) {
				close();
			}
		};
		const onKeyDown = (e: KeyboardEvent) => {
			if (e.key === "Escape") close();
		};
		document.addEventListener("mousedown", onPointerDown);
		document.addEventListener("keydown", onKeyDown);
		window.addEventListener("scroll", close, true);
		window.addEventListener("resize", close);
		return () => {
			document.removeEventListener("mousedown", onPointerDown);
			document.removeEventListener("keydown", onKeyDown);
			window.removeEventListener("scroll", close, true);
			window.removeEventListener("resize", close);
		};
	}, [open]);

	return (
		<>
			<span
				ref={dotRef}
				className={`online-dot ${online ? "on" : "off"}${clickable ? " clickable" : ""}`}
				role={clickable ? "button" : "img"}
				tabIndex={clickable ? 0 : undefined}
				aria-expanded={clickable ? open : undefined}
				aria-label={online ? "Online" : "Offline"}
				title={title}
				onClick={clickable ? toggle : undefined}
				onKeyDown={
					clickable
						? (e) => {
								if (e.key === "Enter" || e.key === " ") {
									e.preventDefault();
									toggle();
								}
							}
						: undefined
				}
			/>
			{open && (
				<div
					ref={popRef}
					className="online-pop"
					role="tooltip"
					style={{ top: pos.top, left: pos.left }}
				>
					{lines?.map((line) => (
						<div key={line}>{line}</div>
					))}
				</div>
			)}
		</>
	);
}

export default OnlineDot;