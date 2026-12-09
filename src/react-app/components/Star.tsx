import { useEffect, useState } from "react";

type Top = { uuid: string; name: string }[];

const MEDALS = ["gold", "silver", "bronze"] as const;

// All stars on one page share one request. The list is fetched again after 60 seconds.
let pending: Promise<Top> | null = null;
let loadedAt = 0;

function loadTop(): Promise<Top> {
	if (!pending || Date.now() - loadedAt > 60_000) {
		loadedAt = Date.now();
		pending = fetch("/api/top")
			.then((res) => res.json() as Promise<{ top: Top }>)
			.then((data) => data.top)
			.catch(() => {
				loadedAt = 0;
				return [];
			});
	}
	return pending;
}

function Star({ uuid }: { uuid: string }) {
	const [top, setTop] = useState<Top>([]);

	useEffect(() => {
		let stale = false;
		loadTop().then((list) => {
			if (!stale) setTop(list);
		});
		return () => {
			stale = true;
		};
	}, []);

	const id = uuid.replace(/-/g, "").toLowerCase();
	const index = top.findIndex((t) => t.uuid === id);
	if (index === -1) return null;

	const medal = MEDALS[index];
	return (
		<span
			className={`star star-${medal}`}
			role="img"
			aria-label={`Server rank ${index + 1}, ${medal} star`}
			title={`Server rank ${index + 1}`}
		>
			★
		</span>
	);
}

export default Star;