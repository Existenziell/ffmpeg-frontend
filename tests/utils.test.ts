import { describe, it, expect } from "vitest";
import {
  dirname,
  basename,
  stem,
  getOutputPath,
  splitPathsByType,
  formatFileSize,
  formatAltitude,
  formatGpsLine,
  validateExifDateTime,
} from "@/utils";

describe("dirname", () => {
  it("returns parent directory", () => {
    expect(dirname("/Users/me/photos/img.jpg")).toBe("/Users/me/photos");
  });

  it("handles single-level path", () => {
    expect(dirname("/file.txt")).toBe("");
  });

  it("returns input unchanged when no slash", () => {
    expect(dirname("file.txt")).toBe("file.txt");
  });

  it("handles trailing directory component", () => {
    expect(dirname("/a/b/c")).toBe("/a/b");
  });
});

describe("basename", () => {
  it("extracts filename from path", () => {
    expect(basename("/Users/me/photos/img.jpg")).toBe("img.jpg");
  });

  it("returns input when no directory", () => {
    expect(basename("img.jpg")).toBe("img.jpg");
  });

  it("handles path with multiple slashes", () => {
    expect(basename("/a/b/c/d.txt")).toBe("d.txt");
  });
});

describe("stem", () => {
  it("removes extension", () => {
    expect(stem("/path/to/photo.jpg")).toBe("photo");
  });

  it("keeps only the last extension removed", () => {
    expect(stem("/path/archive.tar.gz")).toBe("archive.tar");
  });

  it("handles no extension", () => {
    expect(stem("/path/to/Makefile")).toBe("Makefile");
  });

  it("handles dotfile (treated as extension)", () => {
    expect(stem("/path/.gitignore")).toBe("");
  });
});

describe("getOutputPath", () => {
  it("uses outputDir when provided", () => {
    expect(getOutputPath("/photos/img.heic", "/output", "webp")).toBe(
      "/output/img.webp",
    );
  });

  it("falls back to input directory when outputDir is null", () => {
    expect(getOutputPath("/photos/img.heic", null, "png")).toBe(
      "/photos/img.png",
    );
  });

  it("handles multi-dot filenames", () => {
    expect(getOutputPath("/dir/my.photo.raw.heic", null, "jpg")).toBe(
      "/dir/my.photo.raw.jpg",
    );
  });

  it("works with different formats", () => {
    expect(getOutputPath("/a/b.png", "/out", "avif")).toBe("/out/b.avif");
    expect(getOutputPath("/a/b.png", "/out", "svg")).toBe("/out/b.svg");
  });
});

describe("splitPathsByType", () => {
  it("splits image and video paths", () => {
    const paths = [
      "/a/photo.jpg",
      "/b/vid.mp4",
      "/c/img.png",
      "/d/movie.mov",
    ];
    const { imagePaths, videoPaths } = splitPathsByType(paths);
    expect(imagePaths).toEqual(["/a/photo.jpg", "/c/img.png"]);
    expect(videoPaths).toEqual(["/b/vid.mp4", "/d/movie.mov"]);
  });

  it("handles all image extensions", () => {
    const paths = [
      "/f.heic",
      "/f.heif",
      "/f.jpeg",
      "/f.webp",
      "/f.avif",
      "/f.gif",
    ];
    const { imagePaths, videoPaths } = splitPathsByType(paths);
    expect(imagePaths).toHaveLength(6);
    expect(videoPaths).toHaveLength(0);
  });

  it("handles all video extensions", () => {
    const paths = ["/f.mp4", "/f.mov", "/f.mkv", "/f.webm", "/f.avi"];
    const { imagePaths, videoPaths } = splitPathsByType(paths);
    expect(imagePaths).toHaveLength(0);
    expect(videoPaths).toHaveLength(5);
  });

  it("ignores unknown extensions", () => {
    const paths = ["/a/doc.pdf", "/b/photo.jpg", "/c/data.txt"];
    const { imagePaths, videoPaths } = splitPathsByType(paths);
    expect(imagePaths).toEqual(["/b/photo.jpg"]);
    expect(videoPaths).toHaveLength(0);
  });

  it("is case-insensitive for extensions", () => {
    const paths = ["/f.JPG", "/f.HEIC", "/f.MP4"];
    const { imagePaths, videoPaths } = splitPathsByType(paths);
    expect(imagePaths).toEqual(["/f.JPG", "/f.HEIC"]);
    expect(videoPaths).toEqual(["/f.MP4"]);
  });

  it("returns empty arrays for empty input", () => {
    const { imagePaths, videoPaths } = splitPathsByType([]);
    expect(imagePaths).toEqual([]);
    expect(videoPaths).toEqual([]);
  });
});

describe("formatFileSize", () => {
  it("formats bytes", () => {
    expect(formatFileSize(0)).toBe("0 B");
    expect(formatFileSize(500)).toBe("500 B");
  });

  it("formats KB", () => {
    expect(formatFileSize(1024)).toBe("1.0 KB");
    expect(formatFileSize(1536)).toBe("1.5 KB");
  });

  it("formats MB and GB", () => {
    expect(formatFileSize(1024 * 1024)).toBe("1.0 MB");
    expect(formatFileSize(1024 * 1024 * 1024)).toBe("1.0 GB");
  });

  it("returns empty string for invalid input", () => {
    expect(formatFileSize(-1)).toBe("");
    expect(formatFileSize(Number.NaN)).toBe("");
  });
});

describe("formatAltitude", () => {
  it("formats numeric altitude with explicit above ref", () => {
    expect(formatAltitude({ GPSAltitude: "123.5", GPSAltitudeRef: "0" })).toBe(
      "123.5 m above sea level",
    );
    expect(formatAltitude({ GPSAltitude: "0", GPSAltitudeRef: "0" })).toBe(
      "0.0 m above sea level",
    );
  });

  it("formats numeric altitude with no ref (suffix m only)", () => {
    expect(formatAltitude({ GPSAltitude: "123.5" })).toBe("123.5 m");
  });

  it("formats altitude below sea level", () => {
    expect(formatAltitude({ GPSAltitude: "10", GPSAltitudeRef: "1" })).toBe(
      "10.0 m below sea level",
    );
  });

  it("returns null when GPSAltitude is missing or empty", () => {
    expect(formatAltitude({})).toBe(null);
    expect(formatAltitude({ GPSAltitude: "  " })).toBe(null);
  });

  it("passes through non-numeric value with suffix", () => {
    expect(formatAltitude({ GPSAltitude: "unknown" })).toBe("unknown m");
  });
});

describe("formatGpsLine", () => {
  it("formats decimal latitude", () => {
    const exif = { GPSLatitude: "48.123", GPSLatitudeRef: "N" };
    expect(formatGpsLine(exif, "GPSLatitude", "GPSLatitudeRef", true)).toContain(
      "48.123",
    );
    expect(formatGpsLine(exif, "GPSLatitude", "GPSLatitudeRef", true)).toContain(
      "N",
    );
  });

  it("formats decimal longitude (absolute value + W ref)", () => {
    const exif = { GPSLongitude: "3.456", GPSLongitudeRef: "W" };
    const result = formatGpsLine(
      exif,
      "GPSLongitude",
      "GPSLongitudeRef",
      false,
    );
    expect(result).toContain("-3.456");
    expect(result).toContain("W");
  });

  it("returns null when coordinate is missing", () => {
    expect(
      formatGpsLine({}, "GPSLatitude", "GPSLatitudeRef", true),
    ).toBe(null);
    expect(
      formatGpsLine(
        { GPSLatitude: "  " },
        "GPSLatitude",
        "GPSLatitudeRef",
        true,
      ),
    ).toBe(null);
  });
});

describe("validateExifDateTime", () => {
  it("returns null for empty or whitespace", () => {
    expect(validateExifDateTime("")).toBe(null);
    expect(validateExifDateTime("   ")).toBe(null);
  });

  it("returns null for valid YYYY:MM:DD HH:MM:SS", () => {
    expect(validateExifDateTime("2025:01:30 11:11:30")).toBe(null);
    expect(validateExifDateTime("2000:12:31 23:59:59")).toBe(null);
    expect(validateExifDateTime("  2025:06:15 00:00:00  ")).toBe(null);
  });

  it("returns error for wrong format", () => {
    expect(validateExifDateTime("2025-01-30 11:11:30")).not.toBe(null);
    expect(validateExifDateTime("2025:1:30 11:11:30")).not.toBe(null);
    expect(validateExifDateTime("2025:01:30")).not.toBe(null);
  });

  it("returns error for invalid month", () => {
    expect(validateExifDateTime("2025:00:15 12:00:00")).toContain("month");
    expect(validateExifDateTime("2025:13:15 12:00:00")).toContain("month");
  });

  it("returns error for invalid day in month", () => {
    expect(validateExifDateTime("2025:02:30 12:00:00")).toContain("day");
    expect(validateExifDateTime("2025:04:31 12:00:00")).toContain("day");
  });

  it("returns error for invalid time", () => {
    expect(validateExifDateTime("2025:01:15 25:00:00")).toContain("hour");
    expect(validateExifDateTime("2025:01:15 12:60:00")).toContain("minute");
    expect(validateExifDateTime("2025:01:15 12:00:60")).toContain("second");
  });
});
