import { closeSync, openSync, lstatSync, readFileSync, readlinkSync } from "node:fs";
import { join } from "node:path";

/** Runs git on one checkout. It gets only what git needs, so no key in this process's environment reaches it. */
export const git = (tree: string, ...args: string[]) => {
	const result = Bun.spawnSync(["git", "-C", tree, ...args], { env: { PATH: process.env.PATH, HOME: process.env.HOME }, stderr: "ignore" });
	if (!result.success) throw Error("Git source inspection failed");
	return result.stdout.toString();
};

export function sourceHash(tree: string, sources: string[]) {
	const code = git(tree, "ls-tree", "HEAD", "--", ...sources) + git(tree, "status", "--porcelain", "--", ...sources) + git(tree, "diff", "HEAD", "--", ...sources);
	const hash = new Bun.CryptoHasher("sha256").update(code);
	for (const file of git(tree, "ls-files", "--others", "--exclude-standard", "-z", "--", ...sources).split("\0")) {
		if (!file) continue;
		const path = join(tree, file);
		const bytes = lstatSync(path).isSymbolicLink() ? Buffer.from(readlinkSync(path)) : readFileSync(path);
		hash.update(JSON.stringify([file, bytes.length])).update(bytes);
	}
	return hash.digest("hex");
}

export function linkHash(tree: string) {
	return sourceHash(tree, ["apps/web", "packages", "docs/guide", "convex", "bun.lock"]);
}

// flock locks the open directory description shared with the child on stdin.
// Keep it outside .next, which Next clears on rebuild. Closing the fd releases it.
export function lockBuild(tree: string) {
	const fd = openSync(tree, "r");
	try {
		const lock = Bun.spawnSync(["flock", "-n", "-E", "75", "0"], { stdin: fd });
		if (lock.exitCode === 75) throw Error("Another link is using this checkout. Stop it or use another checkout.");
		if (!lock.success) throw Error("Could not lock this checkout with flock.");
		return () => closeSync(fd);
	} catch (error) {
		closeSync(fd);
		throw error;
	}
}
