// Starts Chrome for a test, and keeps Bun from closing the wrong connection afterwards.
//
// Playwright talks to Chrome over two extra pipes. When such a child has ended and nothing points at it any more,
// Bun 1.3.9 closes the numbers of those two pipes once more, whenever its garbage collector gets there. The system has
// often given the numbers to something else by then: the pipes of the next Chrome, or the connections of a database
// pool. Those then die without a word. close() or a query waits until the test's limit, and the test that waits is
// not the one that started the child.
import { type Browser, chromium, type LaunchOptions } from "@playwright/test";
import childProcess from "node:child_process";
import { existsSync } from "node:fs";

/** Every Chrome started here, until this process ends. Letting one go is what does the damage. */
const held: unknown[] = [];

// Playwright does not hand out the process it starts, so it is noted while it starts. Starts can overlap: they share
// one wrapper, and the last one to settle puts the original back.
let starting = 0;
let spawn: typeof childProcess.spawn;
const noted = ((...args: Parameters<typeof spawn>) => {
  const child = spawn(...args);
  // Only a browser of Playwright has the two extra pipes.
  if (Array.isArray(args[1]) && args[1].includes("--remote-debugging-pipe")) held.push(child);
  return child;
}) as typeof spawn;

/**
 * Lets Bun finish with children that other files started and dropped, while the numbers are still free.
 * Call it before opening connections that have to last.
 */
export const clearOldPipes = () => Bun.gc(true);

export async function launchChrome(options: LaunchOptions): Promise<Browser> {
  clearOldPipes();
  if (starting++ === 0) {
    spawn = childProcess.spawn;
    childProcess.spawn = noted;
  }
  try {
    return await chromium.launch({
      executablePath: [chromium.executablePath(), "/usr/bin/chromium", "/usr/bin/google-chrome"].find(existsSync),
      ...options,
    });
  } finally {
    if (--starting === 0) childProcess.spawn = spawn;
  }
}
