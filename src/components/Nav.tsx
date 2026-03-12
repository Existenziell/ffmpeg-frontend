import { TABS } from "@/constants";
import type { NavProps } from "@/types";

export function Nav({ activeTab, appBusy, onTabChange }: NavProps) {
	return (
		<aside className="sidebar">
			<nav>
				{TABS.map((tab) => (
					<button
						key={tab.id}
						type="button"
						className={`nav-item ${activeTab === tab.id ? "active" : ""} ${appBusy ? "nav-item-disabled" : ""}`}
						onClick={() => !appBusy && onTabChange(tab.id)}
						disabled={appBusy}
					>
						{tab.label}
					</button>
				))}
			</nav>
		</aside>
	);
}
