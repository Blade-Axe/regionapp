// src/App.tsx
import "../App.css";
import MinecraftStatus from "../components/MinecraftStatus";
import Activity from "../components/Activity";
import { useTitle } from "../hooks/useTitle";

function App() {
	useTitle("The Region - Home");
	return (
		<>
			<div className="card">
				<h1>The Region</h1>
				<p>A Minecraft forever world server.</p>
				<MinecraftStatus />
			</div>
			<Activity />
		</>
	);
}

export default App;
