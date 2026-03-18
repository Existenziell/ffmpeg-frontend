import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, rm, stat } from "node:fs/promises";
import { createWriteStream } from "node:fs";
import { basename, join } from "node:path";
import { pipeline } from "node:stream/promises";
import { spawn } from "node:child_process";
import https from "node:https";

const ROOT = new URL("..", import.meta.url).pathname;
const MANIFEST_PATH = join(ROOT, "resources/bin/macos-arm64/manifest.json");
const OUT_DIR = join(ROOT, "resources/bin/macos-arm64");
const CACHE_DIR = join(ROOT, ".cache/ffmpeg-frontend-bundled-binaries");
const TMP_DIR = join(CACHE_DIR, "tmp");

function run(cmd, args, opts = {}) {
	return new Promise((resolve, reject) => {
		const p = spawn(cmd, args, { stdio: "inherit", ...opts });
		p.on("error", reject);
		p.on("close", (code) => {
			if (code === 0) resolve();
			else reject(new Error(`${cmd} ${args.join(" ")} exited with ${code}`));
		});
	});
}

function runCapture(cmd, args, opts = {}) {
	return new Promise((resolve, reject) => {
		let out = "";
		let err = "";
		const p = spawn(cmd, args, { ...opts, stdio: ["ignore", "pipe", "pipe"] });
		p.stdout.on("data", (d) => (out += d.toString()));
		p.stderr.on("data", (d) => (err += d.toString()));
		p.on("error", reject);
		p.on("close", (code) => {
			if (code === 0) resolve({ stdout: out, stderr: err });
			else reject(new Error(`${cmd} ${args.join(" ")} exited with ${code}\n${err}`));
		});
	});
}

function download(url, outPath) {
	return new Promise((resolve, reject) => {
		https
			.get(url, { headers: { "User-Agent": "ffmpeg-frontend-bundler" } }, (res) => {
				if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
					res.resume();
					resolve(download(res.headers.location, outPath));
					return;
				}
				if (res.statusCode !== 200) {
					res.resume();
					reject(new Error(`Download failed (${res.statusCode}) for ${url}`));
					return;
				}
				const file = createWriteStream(outPath);
				pipeline(res, file).then(resolve, reject);
			})
			.on("error", reject);
	});
}

async function sha256File(path) {
	const data = await readFile(path);
	return createHash("sha256").update(data).digest("hex");
}

async function copyFile(src, dest) {
	const { copyFile: fsCopyFile, chmod } = await import("node:fs/promises");
	await fsCopyFile(src, dest);
	await chmod(dest, 0o755);
}

async function copyArchive(src, dest) {
	const { copyFile: fsCopyFile } = await import("node:fs/promises");
	await fsCopyFile(src, dest);
}

async function copyDir(src, dest) {
	await mkdir(dest, { recursive: true });
	const entries = await readdir(src, { withFileTypes: true });
	for (const e of entries) {
		const s = join(src, e.name);
		const d = join(dest, e.name);
		if (e.isDirectory()) await copyDir(s, d);
		else {
			const { copyFile: fsCopyFile } = await import("node:fs/promises");
			await fsCopyFile(s, d);
		}
	}
}

async function findFirst(root, predicate) {
	const entries = await readdir(root, { withFileTypes: true });
	for (const e of entries) {
		const p = join(root, e.name);
		if (e.isDirectory()) {
			const found = await findFirst(p, predicate);
			if (found) return found;
		} else if (predicate(p)) {
			return p;
		}
	}
	return null;
}

async function ensureCleanTmp() {
	await rm(TMP_DIR, { recursive: true, force: true });
	await mkdir(TMP_DIR, { recursive: true });
	await mkdir(CACHE_DIR, { recursive: true });

	// Clean up old in-resource temp/cache directories from previous versions.
	await rm(join(OUT_DIR, ".tmp"), { recursive: true, force: true });
	await rm(join(OUT_DIR, ".cache"), { recursive: true, force: true });
}

async function main() {
	if (process.platform !== "darwin" || process.arch !== "arm64") {
		console.log("Skipping binary fetch (only configured for macOS arm64).");
		return;
	}

	const manifest = JSON.parse(await readFile(MANIFEST_PATH, "utf8"));
	await ensureCleanTmp();

	for (const a of manifest.artifacts) {
		const url = a.url;
		const expected = String(a.sha256).toLowerCase();

		const ext =
			a.type === "zip" ? "zip" : a.type === "homebrew_bottle_tgz" ? "tar.gz" : "bin";
		const archivePath = join(CACHE_DIR, `${a.name}.${ext}`);

		console.log(`Fetching ${a.name}...`);
		try {
			await download(url, archivePath);
		} catch (e) {
			// Homebrew bottles are hosted on GHCR, which can require auth in some environments.
			// Fall back to using `brew fetch` to retrieve the bottle from Homebrew's cache.
			if (
				a.type === "homebrew_bottle_tgz" &&
				String(e?.message || "").includes("(401)")
			) {
				const brewOk = await runCapture("sh", ["-lc", "command -v brew"]).then(
					() => true,
					() => false,
				);
				if (!brewOk) throw e;

				console.log(`Direct download blocked; falling back to brew fetch for ${a.name}...`);
				await run("brew", ["fetch", "--force", "--bottle-tag=arm64_sonoma", a.name]);

				const { stdout: cacheDirRaw } = await runCapture("brew", ["--cache"]);
				const cacheDir = cacheDirRaw.trim();
				const downloadsDir = join(cacheDir, "downloads");
				const files = await readdir(downloadsDir).catch(() => []);
				const candidates = [];
				for (const f of files) {
					if (!f.includes(a.name)) continue;
					if (!f.endsWith(".tar.gz")) continue;
					const full = join(downloadsDir, f);
					const s = await stat(full).catch(() => null);
					if (!s) continue;
					candidates.push({ path: full, mtimeMs: s.mtimeMs });
				}
				candidates.sort((x, y) => y.mtimeMs - x.mtimeMs);
				if (!candidates[0]) {
					throw new Error(`Could not locate fetched bottle for ${a.name} in brew cache`);
				}

				const fetched = candidates[0].path;
				const fetchedSha = await sha256File(fetched);
				if (fetchedSha !== expected) {
					throw new Error(
						`Fetched bottle SHA256 mismatch for ${a.name}: expected ${expected}, got ${fetchedSha}`,
					);
				}

				// Use the brew-fetched file as our archivePath.
				await copyArchive(fetched, archivePath);
			} else {
				throw e;
			}
		}

		const actual = await sha256File(archivePath);
		if (actual !== expected) {
			throw new Error(
				`SHA256 mismatch for ${a.name}: expected ${expected}, got ${actual}`,
			);
		}

		const extractDir = join(TMP_DIR, a.name);
		await mkdir(extractDir, { recursive: true });

		if (a.type === "zip") {
			await run("unzip", ["-o", archivePath, "-d", extractDir]);
			const bin = await findFirst(extractDir, (p) => basename(p) === a.name);
			if (!bin) throw new Error(`Could not find ${a.name} inside zip`);
			await copyFile(bin, join(OUT_DIR, a.name));
			continue;
		}

		if (a.type === "homebrew_bottle_tgz") {
			await run("tar", ["-xzf", archivePath, "-C", extractDir]);

			if (a.name === "potrace") {
				for (const tool of ["potrace", "mkbitmap"]) {
					const p = await findFirst(extractDir, (x) => x.endsWith(`/bin/${tool}`));
					if (!p) throw new Error(`Could not find ${tool} in potrace bottle`);
					await copyFile(p, join(OUT_DIR, tool));
				}
				continue;
			}

			if (a.name === "exiftool") {
				const exif = await findFirst(extractDir, (x) => x.endsWith("/bin/exiftool"));
				if (!exif) throw new Error("Could not find exiftool in bottle");
				await copyFile(exif, join(OUT_DIR, "exiftool"));

				const perlLib = await findFirst(extractDir, (x) => x.endsWith("/lib/perl5"));
				if (perlLib) {
					await rm(join(OUT_DIR, "exiftool-perl5"), {
						recursive: true,
						force: true,
					});
					await copyDir(perlLib, join(OUT_DIR, "exiftool-perl5"));
				}
				continue;
			}

			throw new Error(`Unsupported bottle artifact: ${a.name}`);
		}

		throw new Error(`Unsupported artifact type: ${a.type}`);
	}

	// Quick sanity check: ensure output files exist
	for (const tool of ["ffmpeg", "ffprobe", "exiftool", "potrace", "mkbitmap"]) {
		const p = join(OUT_DIR, tool);
		const s = await stat(p).catch(() => null);
		if (!s) throw new Error(`Missing output binary: ${tool}`);
	}

	console.log("Bundled binaries ready.");
}

main().catch((e) => {
	console.error(e);
	process.exit(1);
});

