import { askBrowser } from "./browser";
import { askProgram, desktop, graphics, type Program, type Shell } from "./device";
import { download, saved, shelf, total } from "./files";

export const runtime = {
  total,
  graphics,
  desktop: () => desktop(window as Shell),
  pocket: () => (window as Shell).tempoPocket,
  saved: async () => saved(await caches.open(shelf)),
  remove: async () => { await caches.delete(shelf); },
  download: async (signal: AbortSignal, show: (n: number) => void) =>
    download(await caches.open(shelf), signal, show),
  ask: (program: Program | "", model: string, words: string, signal: AbortSignal) =>
    program ? askProgram(window as Shell, program, model, words, signal) : askBrowser(words, signal),
};
export type Runtime = typeof runtime;
