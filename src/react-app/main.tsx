import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./icons/icons.css";
import "./index.css";
import "./mc-ui.css";
import App from "./App.tsx";
import '@hackernoon/pixel-icon-library/fonts/iconfont.css';

// This colour is only for the link preview. Without this line, some phones colour the browser bar with it.
document.querySelector('meta[name="theme-color"]')?.remove();

createRoot(document.getElementById("root")!).render(
	<StrictMode>
		<App />
	</StrictMode>,
);
