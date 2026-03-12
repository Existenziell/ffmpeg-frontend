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
			fill="currentColor"
			viewBox="0 0 704 854"
			preserveAspectRatio="xMidYMid meet"
			aria-hidden={ariaHidden}
		>
			<title>Moon</title>
			<g transform="translate(0, 854) scale(0.1, -0.1)">
				<path d="M2722 8500 c-116 -47 -347 -161 -477 -234 -574 -325 -1091 -800 -1467 -1346 -673 -976 -923 -2201 -688 -3370 154 -766 495 -1457 1009 -2042 869 -989 2124 -1540 3426 -1505 864 24 1619 262 2347 740 76 50 136 92 134 95 -3 2 -67 -17 -143 -43 -302 -102 -636 -176 -955 -212 -194 -22 -711 -24 -903 -5 -1019 105 -1959 549 -2681 1267 -83 83 -191 197 -240 256 -585 686 -943 1515 -1040 2409 -22 203 -25 689 -6 885 90 892 418 1687 990 2394 122 151 473 498 627 620 138 110 152 121 145 121 -3 0 -38 -14 -78 -30z" />
			</g>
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
