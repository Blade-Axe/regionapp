import { useMemo, useState } from "react";
import { McPixelButton } from "./mc-ui";
import { searchMetrics, type Meta } from "../../worker/metrics";

// A box with a search field, to select one statistic from thousands.
function StatPicker({
	title,
	keys,
	builtin,
	onPick,
	onClose,
}: {
	title: string;
	keys: string[] | null; // null while the list loads
	builtin?: Meta[]; // shows without a search, and first in the results
	onPick: (key: string) => void;
	onClose: () => void;
}) {
	const [query, setQuery] = useState("");

	const results = useMemo(
		() => searchMetrics(keys ?? [], query, builtin),
		[keys, query, builtin],
	);

	return (
		<div className="lb-picker">
			<div className="lb-picker-head">
				<strong>{title}</strong>
				<McPixelButton size="xs" danger onClick={onClose}>
					Close
				</McPixelButton>
			</div>
			<input
				type="search"
				autoFocus
				placeholder="Search: diamond, zombie, crafted, jump..."
				value={query}
				onChange={(e) => setQuery(e.target.value)}
			/>
			<ul className="lb-results">
				{results.map((m) => (
					<li key={m.key}>
						<button onClick={() => onPick(m.key)}>
							<span>{m.label}</span>
							<span className="lb-group">{m.group}</span>
						</button>
					</li>
				))}
			</ul>
			{query !== "" && results.length >= 100 && (
				<p className="lb-group">Only the first 100 results show. Type more to narrow them.</p>
			)}
			{query !== "" && results.length === 0 && (
				<p className="lb-group">{keys ? "No statistic found." : "Loading statistics..."}</p>
			)}
		</div>
	);
}

export default StatPicker;
