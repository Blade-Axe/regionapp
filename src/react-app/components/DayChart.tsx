import { useState, type KeyboardEvent, type PointerEvent } from "react";
import { formatDay } from "../format";

// "value" is null when the site has no data for this point.
export type ChartPoint = { day: number; value: number | null; text: string };

// A small chart with one bar for each point, or one line through all points.
// Point to a bar, touch it, or use the arrow keys. The line below the chart then shows its text.
function DayChart({
	label,
	points,
	min = 0,
	max,
	axis,
	line = false,
	small = false,
	summary,
}: {
	label: string;
	points: ChartPoint[];
	min?: number;
	max: number;
	axis?: (value: number) => string;
	line?: boolean;
	small?: boolean;
	summary: string;
}) {
	const [picked, setPicked] = useState<number | null>(null);
	const last = points.length - 1;
	const current = picked === null ? null : points[Math.min(picked, last)];
	const heightOf = (value: number) =>
		max > min ? Math.min(100, Math.max(0, ((value - min) / (max - min)) * 100)) : 0;

	const pickAt = (e: PointerEvent<HTMLDivElement>) => {
		const box = e.currentTarget.getBoundingClientRect();
		const index = Math.floor(((e.clientX - box.left) / box.width) * points.length);
		setPicked(Math.min(last, Math.max(0, index)));
	};

	const onKeyDown = (e: KeyboardEvent) => {
		const at = picked ?? last;
		const next = {
			ArrowLeft: picked === null ? last : at - 1,
			ArrowRight: at + 1,
			Home: 0,
			End: last,
		}[e.key];
		if (e.key === "Escape") setPicked(null);
		if (next === undefined) return;
		e.preventDefault();
		setPicked(Math.min(last, Math.max(0, next)));
	};

	const known = points.flatMap((p, i) =>
		p.value === null ? [] : [{ x: i + 0.5, y: 100 - heightOf(p.value) }],
	);
	const marker = line ? (current ? current : points[last]) : null;
	const markerAt = line ? (picked ?? last) : 0;

	return (
		<div className={`day-chart${small ? " small" : ""}`}>
			<div
				className="day-plot"
				role="group"
				tabIndex={0}
				aria-label={`${label}. ${summary} Use the arrow keys to read each value.`}
				onPointerMove={pickAt}
				onPointerDown={pickAt}
				onPointerLeave={(e) => e.pointerType === "mouse" && setPicked(null)}
				onKeyDown={onKeyDown}
				onBlur={() => setPicked(null)}
			>
				{axis && (
					<>
						<div className="day-grid" style={{ bottom: "100%" }}>
							<span>{axis(max)}</span>
						</div>
						<div className="day-grid" style={{ bottom: "50%" }}>
							<span>{axis((min + max) / 2)}</span>
						</div>
					</>
				)}
				{points.map((p, i) => (
					<div key={p.day} className={`day-column${i === picked ? " picked" : ""}`}>
						{p.value === null
							? !line && <div className="day-none" />
							: !line &&
								p.value > min && (
									<div className="day-bar" style={{ height: `${heightOf(p.value)}%` }} />
								)}
					</div>
				))}
				{line && (
					<svg
						className="day-line"
						viewBox={`0 0 ${points.length} 100`}
						preserveAspectRatio="none"
						aria-hidden="true"
					>
						<path d={known.map((p, i) => `${i === 0 ? "M" : "L"}${p.x} ${p.y}`).join("")} />
					</svg>
				)}
				{marker && marker.value !== null && (
					<div
						className="day-dot"
						style={{
							left: `${((markerAt + 0.5) / points.length) * 100}%`,
							bottom: `${heightOf(marker.value)}%`,
						}}
					/>
				)}
			</div>
			<div className="day-dates" aria-hidden="true">
				<span>{formatDay(points[0].day)}</span>
				<span>{formatDay(points[last].day)}</span>
			</div>
			<p className="day-text" aria-live="polite">
				{current ? current.text : summary}
			</p>
		</div>
	);
}

export default DayChart;
