import { BrowserRouter, Routes, Route } from "react-router";
import Nav from "./components/Nav";
import Footer from "./components/Footer";
import Home from "./pages/Home";
import About from "./pages/About";
import Stats from "./pages/Stats";
import User from "./pages/User";
import NotFound from "./pages/NotFound";
import Records from "./pages/Records";
import Compare from "./pages/Compare";
import Panorama from "./components/Panorama";

function App() {
	return (
		<BrowserRouter>
			<Panorama />
			<Nav />
			<main className="page">
				<Routes>
					<Route path="/" element={<Home />} />
					<Route path="/about" element={<About />} />
					<Route path="/stats" element={<Stats />} />
					<Route path="/records" element={<Records />} />
					<Route path="/compare" element={<Compare />} />
					<Route path="/user/:name" element={<User />} />
					<Route path="*" element={<NotFound />} />
				</Routes>
			</main>
			<Footer />
		</BrowserRouter>
	);
}

export default App;