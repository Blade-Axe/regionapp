import { useEffect, useState } from "react";

// The current time. The component draws again after each step.
export function useNow(step: number) {
	const [now, setNow] = useState(() => Date.now());
	useEffect(() => {
		const timer = setInterval(() => setNow(Date.now()), step);
		return () => clearInterval(timer);
	}, [step]);
	return now;
}
