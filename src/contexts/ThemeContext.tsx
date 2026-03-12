import {
	createContext,
	useCallback,
	useContext,
	useEffect,
	useState,
	type ReactNode,
} from "react";

import { THEME_STORAGE_KEY } from "@/constants";
import type { Theme, ThemeContextValue } from "@/types";

export type { Theme };

function getStoredTheme(): Theme {
	if (typeof localStorage === "undefined") return "light";
	const stored = localStorage.getItem(THEME_STORAGE_KEY);
	return stored === "dark" || stored === "light" ? stored : "light";
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
	const [theme, setTheme] = useState<Theme>(getStoredTheme);

	useEffect(() => {
		document.documentElement.setAttribute("data-theme", theme);
		localStorage.setItem(THEME_STORAGE_KEY, theme);
	}, [theme]);

	const toggleTheme = useCallback(() => {
		setTheme((t) => (t === "light" ? "dark" : "light"));
	}, []);

	return (
		<ThemeContext.Provider value={{ theme, toggleTheme }}>
			{children}
		</ThemeContext.Provider>
	);
}

export function useTheme(): ThemeContextValue {
	const value = useContext(ThemeContext);
	if (value === null) {
		throw new Error("useTheme must be used within a ThemeProvider");
	}
	return value;
}
