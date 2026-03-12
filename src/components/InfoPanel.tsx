import { convertFileSrc } from "@tauri-apps/api/core";
import { EXIF_ORIENTATION_LABELS } from "@/constants";
import type { InfoPanelProps } from "@/types";
import { basename, formatAltitude, formatFileSize, formatGpsLine } from "@/utils";

export function InfoPanel({
	activeTab,
	focusedImagePath,
	focusedImageExif,
	previewDimensions,
	selectedFiles,
	videoFileSize,
	videoDuration,
	videoFormat,
}: InfoPanelProps) {
	const showImage =
		activeTab === "images" && focusedImagePath !== null;
	const showVideo =
		activeTab === "video" && selectedFiles.length === 1;

	if (!showImage && !showVideo) return null;

	return (
		<aside className="info-panel">
			{showImage ? (
				<section className="info-panel-section info-panel-detail">
					<div className="info-panel-detail-preview-wrap">
						<img
							src={convertFileSrc(focusedImagePath!)}
							alt=""
							className="info-panel-detail-preview-img"
						/>
					</div>
					<p className="info-panel-detail-name">
						{basename(focusedImagePath!)}
					</p>
					{focusedImageExif?.["FileSize"] && (() => {
						const raw = focusedImageExif["FileSize"].trim();
						const bytes = Number(raw);
						const sizeStr =
							Number.isFinite(bytes) && bytes >= 0
								? formatFileSize(bytes)
								: raw;
						return (
							<p className="info-panel-detail-meta">
								<span className="info-panel-detail-label">
									File size
								</span>{" "}
								{sizeStr}
							</p>
						);
					})()}
					{previewDimensions[focusedImagePath!] &&
						(() => {
							const d = previewDimensions[focusedImagePath!];
							return d ? (
								<p className="info-panel-detail-meta">
									<span className="info-panel-detail-label">
										Dimensions
									</span>{" "}
									{d.width}×{d.height}
								</p>
							) : null;
						})()}
					{focusedImageExif && (
						<>
							{(focusedImageExif["DateTimeOriginal"] ||
								focusedImageExif["CreateDate"] ||
								focusedImageExif["ModifyDate"]) && (
								<p className="info-panel-detail-meta">
									<span className="info-panel-detail-label">Date</span>{" "}
									{focusedImageExif["DateTimeOriginal"] ||
										focusedImageExif["CreateDate"] ||
										focusedImageExif["ModifyDate"]}
								</p>
							)}
							{formatGpsLine(
								focusedImageExif,
								"GPSLatitude",
								"GPSLatitudeRef",
								true,
							) != null && (
								<p className="info-panel-detail-meta">
									<span className="info-panel-detail-label">Lat</span>{" "}
									{formatGpsLine(
										focusedImageExif,
										"GPSLatitude",
										"GPSLatitudeRef",
										true,
									)}
								</p>
							)}
							{formatGpsLine(
								focusedImageExif,
								"GPSLongitude",
								"GPSLongitudeRef",
								false,
							) != null && (
								<p className="info-panel-detail-meta">
									<span className="info-panel-detail-label">Long</span>{" "}
									{formatGpsLine(
										focusedImageExif,
										"GPSLongitude",
										"GPSLongitudeRef",
										false,
									)}
								</p>
							)}
							{formatAltitude(focusedImageExif) != null && (
								<p className="info-panel-detail-meta">
									<span className="info-panel-detail-label">
										Altitude
									</span>{" "}
									{formatAltitude(focusedImageExif)}
								</p>
							)}
							{focusedImageExif.Orientation != null &&
								focusedImageExif.Orientation !== "" &&
								focusedImageExif.Orientation !== "1" && (
									<p className="info-panel-detail-meta">
										{EXIF_ORIENTATION_LABELS[
											focusedImageExif.Orientation
										] ?? `${focusedImageExif.Orientation}`}
									</p>
								)}
						</>
					)}
				</section>
			) : showVideo ? (
				<section className="info-panel-section info-panel-detail">
					<div className="info-panel-detail-preview-wrap">
						<video
							src={convertFileSrc(selectedFiles[0])}
							controls
							className="info-panel-detail-preview-video"
							preload="metadata"
						/>
					</div>
					<p className="info-panel-detail-name">
						{basename(selectedFiles[0])}
					</p>
					{videoFileSize != null ? (
						<p className="info-panel-detail-meta">
							<span className="info-panel-detail-label">
								File size
							</span>{" "}
							{formatFileSize(videoFileSize)}
						</p>
					) : null}
					{videoDuration != null && (
						<p className="info-panel-detail-meta">
							<span className="info-panel-detail-label">Duration</span>{" "}
							{videoDuration.toFixed(1)}s
						</p>
					)}
					{videoFormat != null && videoFormat !== "" && (
						<p className="info-panel-detail-meta">
							<span className="info-panel-detail-label">Format</span>{" "}
							{videoFormat}
						</p>
					)}
				</section>
			) : null}
		</aside>
	);
}
