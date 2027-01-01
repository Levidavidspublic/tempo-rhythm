import { lstatSync, readFileSync, readlinkSync } from "node:fs";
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
