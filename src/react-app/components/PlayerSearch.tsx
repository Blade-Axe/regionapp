import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { useNavigate } from "react-router";
import Head from "./Head";
import { userLink } from "../format";
import { loadPeople, type Person } from "../hooks/useAdvancements";

const MAX_RESULTS = 8;

// The search for a player in the menu bar. The names load when the visitor opens it.
function PlayerSearch({ open, setOpen }: { open: boolean; setOpen: (open: boolean) => void }) {
	const [people, setPeople] = useState<Person[] | null>(null);
	const [query, setQuery] = useState("");
	const [picked, setPicked] = useState(0);
	const rootRef = useRef<HTMLDivElement>(null);
	const buttonRef = useRef<HTMLButtonElement>(null);
	const listId = useId();
	const navigate = useNavigate();

	useEffect(() => {
		if (!open) return;
		let stale = false;
		void loadPeople().then((list) => {
			if (!stale) setPeople(list);
		});
		const onPointerDown = (e: PointerEvent) => {
			if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
		};
		document.addEventListener("pointerdown", onPointerDown);
		return () => {
			stale = true;
			document.removeEventListener("pointerdown", onPointerDown);
		};
	}, [open, setOpen]);

	const text = query.trim().toLowerCase();
	// Names that start with the text come first.
	const results = (people ?? [])
		.filter((p) => p.name.toLowerCase().includes(text))
		.sort(
			(a, b) =>
				Number(b.name.toLowerCase().startsWith(text)) - Number(a.name.toLowerCase().startsWith(text)),
		)
		.slice(0, MAX_RESULTS);
	const at = Math.min(picked, results.length - 1);

	const go = (person: Person | undefined) => {
		if (!person) return;
		setOpen(false);
		setQuery("");
		setPicked(0);
		void navigate(userLink(person.name));
	};

	const onKeyDown = (e: KeyboardEvent) => {
		if (e.key === "Escape") {
			setOpen(false);
			buttonRef.current?.focus();
		} else if (e.key === "ArrowDown") setPicked(Math.min(at + 1, results.length - 1));
		else if (e.key === "ArrowUp") setPicked(Math.max(at - 1, 0));
		else if (e.key === "Enter") go(results[at]);
		else return;
		e.preventDefault();
	};

	return (
		<div className="theme-dropdown" ref={rootRef}>
			<button
				ref={buttonRef}
				type="button"
				className="theme-toggle"
				aria-label="Search for a player"
				aria-expanded={open}
				onClick={() => setOpen(!open)}
			>
				<span className="mc mc-spyglass mc-xl" aria-hidden="true"></span>
			</button>
			{open && (
				<div className="theme-menu player-search">
					<input
						type="search"
						autoFocus
						role="combobox"
						aria-label="Player name"
						aria-expanded="true"
						aria-controls={listId}
						aria-activedescendant={results[at] ? `${listId}-${at}` : undefined}
						autoComplete="off"
						spellCheck={false}
						placeholder="Player name"
						value={query}
						onChange={(e) => {
							setQuery(e.target.value);
							setPicked(0);
						}}
						onKeyDown={onKeyDown}
					/>
					<div id={listId} role="listbox" aria-label="Players">
						{results.map((person, i) => (
							<div
								key={person.name}
								id={`${listId}-${i}`}
								role="option"
								aria-selected={i === at}
								className={`theme-option${i === at ? " active" : ""}`}
								onPointerMove={() => setPicked(i)}
								onClick={() => go(person)}
							>
								<Head skin={person.skin} />
								{person.name}
							</div>
						))}
					</div>
					{results.length === 0 && (
						<p className="lb-group">{people ? "No player found." : "Loading players..."}</p>
					)}
				</div>
			)}
		</div>
	);
}

export default PlayerSearch;
