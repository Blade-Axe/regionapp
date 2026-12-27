import { Link } from "react-router";
import { useTitle } from "../hooks/useTitle";

// Shows for each address that no other route matches.
function NotFound() {
	useTitle("The Region - Page not found");
	return (
		<div className="card">
			<h1>Page not found</h1>
			<p>There is no page at this address.</p>
			<p>
				<Link to="/">Back to the home page</Link>
			</p>
		</div>
	);
}

export default NotFound;
