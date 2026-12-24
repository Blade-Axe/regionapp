import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./icons/icons.css";
import "./index.css";
import "./mc-ui.css";
import App from "./App.tsx";
import '@hackernoon/pixel-icon-library/fonts/iconfont.css';

createRoot(document.getElementById("root")!).render(
	<StrictMode>
		<App />
	</StrictMode>,
);
