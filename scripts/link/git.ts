/** Runs git on one checkout. It gets only what git needs, so no key in this process's environment reaches it. */
export const git = (tree: string, ...args: string[]) =>
	Bun.spawnSync(["git", "-C", tree, ...args], { env: { PATH: process.env.PATH, HOME: process.env.HOME }, stderr: "ignore" }).stdout.toString();
