import { useState } from "react";
import { McAlert, McButton, McCard, McField, McModal, McPixelButton } from "../components/mc-ui";

function UiKit() {
	const [open, setOpen] = useState(false);
	const [name, setName] = useState("");
	const error = name.length > 0 && name.length < 3 ? "Use at least 3 letters." : undefined;

	return (
		<>
			<h1 className="lb-title">UI kit</h1>
			<div className="mcx-stack">
				<McCard
					title="Buttons"
					footer={
						<McButton variant="primary" onClick={() => setOpen(true)}>
							Open modal
						</McButton>
					}
				>
					<div className="mcx-row">
						<McButton variant="primary">Primary</McButton>
						<McButton variant="secondary">Secondary</McButton>
						<McButton variant="tertiary">Tertiary</McButton>
						<McButton>Normal</McButton>
						<McButton disabled>Disabled</McButton>
						<McPixelButton>Play now</McPixelButton>
					</div>
					
				</McCard>

				<McCard title="Form">
					<McField
						label="Player name"
						value={name}
						onChange={(e) => setName(e.target.value)}
						hint="Type your Minecraft name."
						error={error}
					/>
					<McAlert tone="success">Saved.</McAlert>
					<McAlert tone="warning">The server restarts at midnight.</McAlert>
				</McCard>
			</div>

			<McModal
				open={open}
				title="Example"
				onClose={() => setOpen(false)}
				footer={
					<McButton variant="primary" onClick={() => setOpen(false)}>
						Close
					</McButton>
				}
			>
				This is a modal.
			</McModal>
		</>
	);
}

export default UiKit;