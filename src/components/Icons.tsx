const defaultSize = 18;
const iconProps = {
	fill: "none" as const,
	stroke: "currentColor",
	strokeLinecap: "round" as const,
	strokeLinejoin: "round" as const,
};

import type { IconProps } from "@/types";

function iconDefaults(props: IconProps) {
	const { className, size = defaultSize, "aria-hidden": ariaHidden = true } = props;
	return { className, size, ariaHidden };
}

export function IconMoon(props: IconProps) {
	const { className, size, ariaHidden } = iconDefaults(props);
	return (
		<svg
			className={className}
			width={size}
			height={size}
			viewBox="0 0 24 24"
			{...iconProps}
			strokeWidth="2"
			aria-hidden={ariaHidden}
		>
			<title>Moon</title>
			<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
		</svg>
	);
}

export function IconSun(props: IconProps) {
	const { className, size, ariaHidden } = iconDefaults(props);
	return (
		<svg
			className={className}
			width={size}
			height={size}
			viewBox="0 0 24 24"
			{...iconProps}
			strokeWidth="2"
			aria-hidden={ariaHidden}
		>
			<title>Sun</title>
			<circle cx="12" cy="12" r="5" />
			<line x1="12" y1="1" x2="12" y2="3" />
			<line x1="12" y1="21" x2="12" y2="23" />
			<line x1="4.22" y1="4.22" x2="5.64" y2="5.64" />
			<line x1="18.36" y1="18.36" x2="19.78" y2="19.78" />
			<line x1="1" y1="12" x2="3" y2="12" />
			<line x1="21" y1="12" x2="23" y2="12" />
			<line x1="4.22" y1="19.78" x2="5.64" y2="18.36" />
			<line x1="18.36" y1="5.64" x2="19.78" y2="4.22" />
		</svg>
	);
}

export function IconCheck(props: IconProps) {
	const { className, size, ariaHidden } = iconDefaults(props);
	return (
		<svg
			className={className}
			width={size}
			height={size}
			viewBox="0 0 24 24"
			{...iconProps}
			strokeWidth="2.5"
			aria-hidden={ariaHidden}
		>
			<title>Converted</title>
			<polyline points="20 6 9 17 4 12" />
		</svg>
	);
}
