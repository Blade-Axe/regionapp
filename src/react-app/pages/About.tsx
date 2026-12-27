import { useEffect, useState } from "react";
import { useTitle } from "../hooks/useTitle";
import { Link } from "react-router";
import ServerAdvancements from "../components/ServerAdvancements";

type Totals = { players: number; days: number; totals: Record<string, number> };

// Thu Apr 20 2023 16:26:54 BST is 15:26:54 UTC. Month 3 is April.
const CREATED = Date.UTC(2023, 3, 20, 15, 26, 54);

const ROWS: { key: string; label: string; km?: boolean }[] = [
	{ key: "custom:deaths", label: "Deaths" },
	{ key: "custom:mob_kills", label: "Mobs killed" },
	{ key: "custom:player_kills", label: "Players killed" },
	{ key: "total:mined", label: "Blocks mined" },
	{ key: "total:crafted", label: "Items crafted" },
	{ key: "total:used", label: "Items used" },
	{ key: "total:broken", label: "Items broken" },
	{ key: "total:picked_up", label: "Items picked up" },
	{ key: "total:killed_by", label: "Times killed by mobs" },
	{ key: "total:distance", label: "Distance travelled", km: true },
];

// You fill these in. Put image files in public/about/ and set image to "/about/name.webp".
const SECTIONS: { title: string; text: string; image: string | null; caption: string }[] = [
	{ title: "Philosophy", text: "Founded in April of 2023, The Region is a Forever World for friends, with the single goal being that at any point you can always come back and continue from where you left off. Building in a shared world where you know your builds and creations will last.", image: "/about/point_berry.webp", caption: "22/04/23 - Point Berry" },
	{ title: "World Capital", text: "Now after over 3 years on the server the Fort Berry Empire has become the largest force on the server, with Fort Berry (previously Point Berry) holding the de-facto title of World Capital. Block by block this immense settlement has been constructed, currently representing the highest of quality that other server members may look upon as inspiration!", image: "/about/fort_berry_new.webp", caption: "11/12/26 - Fort Berry" },
	{ title: "Point System", text: "A unique ''Feature'' on the server has been the writing of The Places Handbook, which in in-depth detail outlines the steps one may go through to successfully build a large full scale settlement, which as can be seen on the world map has led to not only the rapid establishment of lots of small bases, but also the expansion of the enderchest network. Fort Coral the second largest base on the server was originally a small two shack point!", image: "/about/fort_coral_new.webp", caption: "11/12/26 - Fort Coral" },
];

const pad = (n: number) => String(n).padStart(2, "0");

function useNow() {
	const [now, setNow] = useState(() => Date.now());
	useEffect(() => {
		const timer = setInterval(() => setNow(Date.now()), 1000);
		return () => clearInterval(timer);
	}, []);
	return now;
}

function parts(ms: number) {
	const total = Math.max(0, Math.floor(ms / 1000));
	return {
		days: Math.floor(total / 86400),
		hours: Math.floor(total / 3600) % 24,
		minutes: Math.floor(total / 60) % 60,
		seconds: total % 60,
	};
}

// The creation time moved by a number of months.
const shift = (months: number) => {
	const d = new Date(CREATED);
	return Date.UTC(
		d.getUTCFullYear(),
		d.getUTCMonth() + months,
		d.getUTCDate(),
		d.getUTCHours(),
		d.getUTCMinutes(),
		d.getUTCSeconds(),
	);
};

// The age in calendar years, months and days.
function age(now: number) {
	const d = new Date(now);
	let months = (d.getUTCFullYear() - 2023) * 12 + d.getUTCMonth() - 3;
	while (months > 0 && shift(months) > now) months--;
	const rest = parts(now - shift(months));
	return { years: Math.floor(months / 12), months: months % 12, days: rest.days };
}

function nextBirthday(now: number) {
	let year = new Date(now).getUTCFullYear();
	let at = Date.UTC(year, 3, 20, 15, 26, 54);
	if (at <= now) {
		year++;
		at = Date.UTC(year, 3, 20, 15, 26, 54);
	}
	return { at, turns: year - 2023 };
}

// The three clocks. Only this part draws again each second, not the full page.
function Clocks() {
	const now = useNow();
	const years = age(now);
	const elapsed = parts(now - CREATED);
	const birthday = nextBirthday(now);
	const left = parts(birthday.at - now);
	const today = new Date(now);
	const isBirthday = today.getUTCMonth() === 3 && today.getUTCDate() === 20;

	return (
		<div className="about-grid">
			<div className="mc-panel">
				<div className="about-label">Server age</div>
				<div className="about-big">
					{years.years} years, {years.months} months, {years.days} days
				</div>
			</div>

			<div className="mc-panel">
				<div className="about-label">Time since creation</div>
				<div className="about-big">
					{elapsed.days.toLocaleString()} days and {pad(elapsed.hours)}:{pad(elapsed.minutes)}:
					{pad(elapsed.seconds)}
				</div>
			</div>

			<div className="mc-panel">
				<div className="about-label">
					{isBirthday ? "Happy birthday!" : `Birthday ${birthday.turns} in`}
				</div>
				<div className="about-big">
					{left.days} days and {pad(left.hours)}:{pad(left.minutes)}:{pad(left.seconds)}
				</div>
			</div>
		</div>
	);
}

function About() {
	useTitle("The Region - About");
	const [data, setData] = useState<Totals | null>(null);
	const [error, setError] = useState(false);

	useEffect(() => {
		fetch("/api/about")
			.then((res) => {
				if (!res.ok) throw new Error("Bad response");
				return res.json() as Promise<Totals>;
			})
			.then(setData)
			.catch(() => setError(true));
	}, []);

	const playTicks = data?.totals["custom:play_time"] ?? 0;

	return (
		<>
			<h1 className="lb-title">About</h1>
			<p className="lb-note">
				Est. Thursday April 20th 16:26:54 BST 2023
			</p>

			<Clocks />

			<div className="about-grid">
				<div className="mc-panel">
					<div className="about-label">In-game years passed</div>
					{error && <p>Server totals are not available.</p>}
					{!error && !data && <p>Loading totals...</p>}
					{data && (
						<p className="about-big">
							{data && data.days > 0
							? `${(data.days / 365).toLocaleString(undefined, { maximumFractionDigits: 1 })}`
							: "-"}
						</p>
					)}
				</div>
				<div className="mc-panel">
					<div className="about-label">In-game days played</div>
					{error && <p>Server totals are not available.</p>}
					{!error && !data && <p>Loading totals...</p>}
					{data && (
						<p className="about-big">
							{data.days > 0
								? `${data.days.toLocaleString()}`
								: "The in-game day count is not known yet."}
						</p>
					)}
				</div>
			</div>

			{data && (
				<>
					<h2>Totals of all players</h2>
					<p className="lb-note">
						The cumulative totals of all {data.players.toLocaleString()} players who have ever joined.
					</p>
					<div className="about-grid">
						<Link className="mc-panel about-link" to="/stats?columns=custom:play_time">
							<div className="about-label">Combined play time</div>
							<div className="about-big">{Math.floor(playTicks / 72000).toLocaleString()} hours</div>
						</Link>
						<Link className="mc-panel about-link" to="/stats?columns=total:days">
							<div className="about-label">Combined in-game days</div>
							<div className="about-big">{Math.floor(playTicks / 24000).toLocaleString()} Days</div>
						</Link>
						{ROWS.map((row) => {
							const value = data.totals[row.key] ?? 0;
							return (
								<Link className="mc-panel about-link" key={row.key} to={`/stats?columns=${row.key}`}>
									<div className="about-label">{row.label}</div>
									<div className="about-big">
										{row.km
											? `${(value / 100000).toLocaleString(undefined, { maximumFractionDigits: 0 })} km`
											: value.toLocaleString()}
									</div>
								</Link>
							);
						})}
					</div>
				</>
			)}
			<ServerAdvancements />
			{SECTIONS.map((section) => (
				<section className="about-section" key={section.title}>
					<figure className="mc-panel about-media">
						<div className="about-frame">
							<div className="about-shot">
								{section.image ? (
									<img src={section.image} alt={section.caption} loading="lazy" decoding="async" />
								) : (
									<div className="about-empty">Image here</div>
								)}
							</div>
							<figcaption className="about-caption">{section.caption}</figcaption>
						</div>
					</figure>
					<div className="mc-panel about-text">
						<h2>{section.title}</h2>
						<p>{section.text}</p>
					</div>
				</section>
			))}
		</>
	);
}

export default About;