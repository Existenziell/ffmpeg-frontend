import { openUrl } from "@tauri-apps/plugin-opener";
import type { AboutProps } from "@/types";

async function openExternalLink(href: string) {
	try {
		await openUrl(href);
	} catch {
		// Not in Tauri (e.g. browser preview): open in new tab
		window.open(href, "_blank", "noopener,noreferrer");
	}
}

function handleLinkClick(e: React.MouseEvent) {
	const anchor = (e.target as HTMLElement).closest("a[href^='http']");
	if (!anchor || !(anchor instanceof HTMLAnchorElement)) return;
	e.preventDefault();
	void openExternalLink(anchor.href);
}

export function About({ open, onClose }: AboutProps) {
	if (!open) return null;
	return (
		<div
			className="modal-backdrop"
			onClick={onClose}
			data-testid="modal-backdrop"
		>
			<div
				className="modal"
				role="dialog"
				aria-modal="true"
				aria-labelledby="about-title"
				onClick={(e) => {
					e.stopPropagation();
					handleLinkClick(e);
				}}
				onKeyDown={(e) => e.stopPropagation()}
			>
				<h2 id="about-title">About FFmpeg Frontend</h2>
				<p>Version 0.1.0</p>
				<p>
					Source:{" "}
					<a
						href="https://github.com/Existenziell/ffmpeg-frontend"
						target="_blank"
						rel="noreferrer"
					>
						https://github.com/Existenziell/ffmpeg-frontend
					</a>
				</p>
				<p>
					This software uses libraries from the{" "}
					<a href="https://ffmpeg.org" target="_blank" rel="noreferrer">
						FFmpeg
					</a>{" "}
					project under the{" "}
					<a
						href="https://www.gnu.org/licenses/old-licenses/lgpl-2.1.html"
						target="_blank"
						rel="noreferrer"
					>
						LGPLv2.1
					</a>
					.
				</p>
				<p>
					FFmpeg source code:{" "}
					<a
						href="https://git.ffmpeg.org/ffmpeg.git"
						target="_blank"
						rel="noreferrer"
					>
						https://git.ffmpeg.org/ffmpeg.git
					</a>
				</p>
				<button
					type="button"
					className="primary"
					onClick={onClose}
				>
					Close
				</button>
			</div>
		</div>
	);
}
