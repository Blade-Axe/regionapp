import { useState, type ReactNode } from "react";
import { McPixelButton } from "./mc-ui";

// A group can have more than 1,000 rows. That many rows are slow on a phone.
const FIRST_ROWS = 100;

// A part of a page that opens and closes, with a long list of rows.
// The page makes the rows only when the part is open.
function StatGroup<T>({
	title,
	extra,
	rows,
	startOpen = false,
	forceOpen = false,
	children,
}: {
	title: ReactNode;
	extra?: ReactNode; // shows after the title, and can have a link
	rows: T[];
	startOpen?: boolean;
	forceOpen?: boolean; // a search opens all parts
	children: (rows: T[]) => ReactNode;
}) {
	const [open, setOpen] = useState(startOpen);
	const [all, setAll] = useState(false);
	const isOpen = open || forceOpen;
	return (
		<section className="stat-group">
			<div className="stat-group-head">
				<button type="button" aria-expanded={isOpen} onClick={() => setOpen(!isOpen)}>
					<i className={`hn ${isOpen ? "hn-angle-down" : "hn-angle-right"}`} aria-hidden="true"></i>
					<span>{title}</span>
				</button>
				{extra}
			</div>
			{isOpen && children(all ? rows : rows.slice(0, FIRST_ROWS))}
			{isOpen && !all && rows.length > FIRST_ROWS && (
				<McPixelButton size="sm" onClick={() => setAll(true)}>
					Show all {rows.length.toLocaleString()}
				</McPixelButton>
			)}
		</section>
	);
}

export default StatGroup;
