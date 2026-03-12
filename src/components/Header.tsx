import { useTheme } from "@/contexts/ThemeContext";
import type { HeaderProps } from "@/types";
import { IconMoon, IconSun } from "@/components/Icons";

export function Header({ appBusy, onAboutClick }: HeaderProps) {
	const { theme, toggleTheme } = useTheme();
	return (
		<header className="header">
			<h1>FFmpeg Frontend</h1>
			{appBusy && (
				<span className="header-working" aria-live="polite">
					Working…
				</span>
			)}
			<div className="header-actions">
				<button
					type="button"
					className="theme-toggle"
					onClick={toggleTheme}
					aria-label={
						theme === "light"
							? "Switch to dark theme"
							: "Switch to light theme"
					}
					title={theme === "light" ? "Dark mode" : "Light mode"}
				>
					{theme === "light" ? (
						<IconMoon className="theme-toggle-icon" />
					) : (
						<IconSun className="theme-toggle-icon" />
					)}
				</button>
				<button
					type="button"
					className="about-link"
					onClick={onAboutClick}
				>
					About
				</button>
			</div>
		</header>
	);
}
