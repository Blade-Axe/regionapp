import type { Armour, Slot } from "../../worker/armour";
import ArmourIcon from "./ArmourIcon";

const SLOTS: [Slot, string][] = [
	["head", "Head"],
	["chest", "Chest"],
	["legs", "Legs"],
	["feet", "Feet"],
];

const pretty = (id: string) => {
	const text = id.replace(/_/g, " ");
	return text.charAt(0).toUpperCase() + text.slice(1);
};

function ArmourView({ armour, online }: { armour: Armour | null; online: boolean }) {
	return (
		<section>
			<h2>{online ? "Armour" : "Armour"}</h2>
			{!armour ? (
				<p className="lb-note">No armour data yet.</p>
			) : (
				<ul className="armour-list">
					{SLOTS.map(([slot, label]) => {
						const item = armour[slot];
						return (
							<li key={slot} className="lb-player">
								<span className="lb-group">{label}</span>
								{item ? (
									<>
										<ArmourIcon item={item} slot={slot} />
                                        {item.glint && <span className="mc-sr-only">Enchanted</span>}
										<span className={`armour-name${item.glint || item.enchants?.length ? " enchanted" : ""}${item.name ? " renamed" : ""}`}>
                                            {item.name || pretty(item.id)}
                                        </span>
										{item.name && <span className="lb-group">({pretty(item.id)})</span>}
									</>
								) : (
									<span>Empty</span>
								)}
							</li>
						);
					})}
				</ul>
			)}
		</section>
	);
}

export default ArmourView;