import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";

export type McOption = { value: string; label: string };

export default function McSelect({
	label,
	value,
	options,
	onChange,
}: {
	label: string;
	value: string;
	options: McOption[];
	onChange: (value: string) => void;
}) {
	const [open, setOpen] = useState(false);
	const rootRef = useRef<HTMLDivElement>(null);
	const triggerRef = useRef<HTMLButtonElement>(null);
	const listRef = useRef<HTMLDivElement>(null);
	const id = useId();
	const labelId = `${id}-label`;
	const valueId = `${id}-value`;
	const current = options.find((o) => o.value === value)?.label ?? value;

	const items = () =>
		[...(listRef.current?.querySelectorAll<HTMLButtonElement>("[role=option]") ?? [])];

	// Moves the focus to the selected option when the list opens.
	useEffect(() => {
		if (!open) return;
		const list = listRef.current;
		const selected =
			list?.querySelector<HTMLButtonElement>("[aria-selected=true]") ??
			list?.querySelector<HTMLButtonElement>("[role=option]");
		selected?.focus();
	}, [open]);

	// Closes the list on a click outside of it.
	useEffect(() => {
		if (!open) return;
		const onPointerDown = (e: PointerEvent) => {
			if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
		};
		document.addEventListener("pointerdown", onPointerDown);
		return () => document.removeEventListener("pointerdown", onPointerDown);
	}, [open]);

	const close = () => {
		setOpen(false);
		triggerRef.current?.focus();
	};

	const choose = (next: string) => {
		close();
		if (next !== value) onChange(next);
	};

	const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
		if (!open) {
			if (e.key === "ArrowDown" || e.key === "ArrowUp") {
				e.preventDefault();
				setOpen(true);
			}
			return;
		}
		if (e.key === "Escape") {
			e.preventDefault();
			close();
			return;
		}
		// The focus goes to the button. Then the browser moves to the next control.
		if (e.key === "Tab") {
			close();
			return;
		}

		const list = items();
		const at = list.indexOf(document.activeElement as HTMLButtonElement);
		let next: HTMLButtonElement | undefined;
		if (e.key === "ArrowDown") next = list[Math.min(at + 1, list.length - 1)];
		else if (e.key === "ArrowUp") next = list[Math.max(at - 1, 0)];
		else if (e.key === "Home") next = list[0];
		else if (e.key === "End") next = list[list.length - 1];
		else if (e.key.length === 1 && e.key !== " ") {
			// A letter jumps to the next name that starts with it.
			const letter = e.key.toLowerCase();
			const ordered = [...list.slice(at + 1), ...list.slice(0, at + 1)];
			next = ordered.find((b) => b.textContent?.toLowerCase().startsWith(letter));
		} else return;

		e.preventDefault();
		next?.focus();
	};

	return (
		<div className="mc-select" ref={rootRef} onKeyDown={onKeyDown}>
			<span id={labelId}>{label}</span>
			<div className="mc-select-box">
				<button
					ref={triggerRef}
					type="button"
					className="mc-select-button"
					aria-haspopup="listbox"
					aria-expanded={open}
					aria-labelledby={`${labelId} ${valueId}`}
					onClick={() => setOpen((o) => !o)}
				>
					<span id={valueId}>{current}</span>
					<i
						className={`hn ${open ? "hn-angle-up-solid" : "hn-angle-down-solid"}`}
						aria-hidden="true"
					></i>
				</button>
				{open && (
					<div
						ref={listRef}
						className="mc-select-list"
						role="listbox"
						aria-labelledby={labelId}
					>
						{options.map((o) => (
							<button
								key={o.value}
								type="button"
								role="option"
								tabIndex={-1}
								aria-selected={o.value === value}
								className="mc-select-option"
								onClick={() => choose(o.value)}
							>
								{o.label}
							</button>
						))}
					</div>
				)}
			</div>
		</div>
	);
}