import { execFile, spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { EventEmitter } from "node:events";
import { writeSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { app, Notification } from "electron";
import type { NoticeService } from "./runtime";

const workerFlag = "--tempo-notice-worker";
const destination = "org.freedesktop.Notifications";

function launch() {
  const args = app.isPackaged ? [] : [app.getAppPath()];
  const child = spawn(process.execPath, [...args, workerFlag,
    `--user-data-dir=${join(app.getPath("userData"), "notice-worker")}`]);
  child.stderr.resume();
  return child;
}

// Electron Notification is main-process only. Keep the synchronous libnotify
// calls in one windowless child. Only the private pipe carries notice text.
export function linuxNotices(start = launch): NoticeService {
  let worker: ChildProcessWithoutNullStreams | undefined;
  let monitor: ChildProcessWithoutNullStreams | undefined;
  let serial = 0;
  const live = new Map<number, EventEmitter>();
  function watchReturn(available: () => void) {
    if (monitor) return;
    const watch = spawn("dbus-monitor", ["--session",
      `type='signal',sender='org.freedesktop.DBus',interface='org.freedesktop.DBus',member='NameOwnerChanged',arg0='${destination}',arg1=''`]);
    monitor = watch;
    watch.stderr.resume();
    watch.on("error", () => {});
    watch.once("close", () => { if (monitor === watch) monitor = undefined; });
    createInterface({ input: watch.stdout }).on("line", line => {
      if (monitor !== watch || !line.includes("member=NameOwnerChanged")) return;
      watch.kill();
      monitor = undefined;
      available();
    });
  }
  function connect() {
    if (worker) return worker;
    const child = start();
    worker = child;
    const lost = () => {
      if (worker !== child) return;
      worker = undefined;
      for (const notice of live.values()) notice.emit("lost");
      live.clear();
    };
    child.once("close", lost);
    child.once("error", lost);
    child.stdin.on("error", () => child.kill("SIGKILL"));
    createInterface({ input: child.stdout }).on("line", line => {
      if (worker !== child) return;
      const reply = /^(\d+) (sending|show|failed|refused|close|click|action)$/.exec(line);
      if (reply) live.get(Number(reply[1]))?.emit(reply[2]!);
    });
    return child;
  }
  return {
    cannotReplace: true,
    create(options, available) {
      const id = ++serial;
      const notice = new EventEmitter();
      let sent = false;
      let displayed = false;
      let timer: NodeJS.Timeout;
      const done = () => {
        clearTimeout(timer);
        live.delete(id);
      };
      notice.once("sending", () => { sent = true; });
      notice.once("show", () => { displayed = true; clearTimeout(timer); });
      notice.once("refused", () => { done(); watchReturn(available); });
      notice.once("lost", () => notice.emit(displayed ? "close" : sent ? "failed" : "refused"));
      notice.once("failed", done);
      notice.once("close", done);
      return Object.assign(notice, {
        show() {
          const child = connect();
          live.set(id, notice);
          timer = setTimeout(() => child.kill("SIGKILL"), 45000);
          timer.unref();
          child.stdin.write(`${JSON.stringify({ id, options })}\n`);
        },
        close() {
          if (live.has(id)) worker?.stdin.write(`${JSON.stringify({ id })}\n`);
          done();
        },
      });
    },
    stop() {
      monitor?.kill();
      monitor = undefined;
      worker?.kill("SIGKILL");
      worker = undefined;
      for (const notice of live.values()) notice.emit("close");
      live.clear();
    },
  };
}

export function runNoticeWorker() {
  if (process.platform !== "linux" || !process.argv.includes(workerFlag)) return false;
  const notices = new Map<number, Notification | null>();
  void app.whenReady().then(() => {
    const input = createInterface({ input: process.stdin });
    input.on("close", () => app.exit(0));
    input.on("line", line => {
      const { id, options } = JSON.parse(line);
      if (!options) {
        notices.get(id)?.close();
        notices.delete(id);
        return;
      }
      notices.set(id, null);
      const report = (event: string) => {
        if (event === "refused" || event === "failed" || event === "close") notices.delete(id);
        writeSync(1, `${id} ${event}\n`);
      };
      // A probe contains no message. Failure here is a definite non-delivery.
      execFile("dbus-send", ["--session", "--print-reply", "--reply-timeout=1000",
        `--dest=${destination}`, "/org/freedesktop/Notifications", `${destination}.GetCapabilities`],
      { timeout: 1500 }, error => {
        if (!notices.has(id)) return;
        if (error && error.code !== "ENOENT") return report("refused");
        let sending = false;
        try {
          if (!Notification.isSupported()) return report("refused");
          const notice = new Notification(options);
          notices.set(id, notice);
          for (const event of ["click", "action", "show", "failed", "close"] as const) {
            (notice as EventEmitter).once(event, () => report(event));
          }
          sending = true;
          report("sending");
          notice.show();
        } catch {
          notices.delete(id);
          report(sending ? "failed" : "refused");
        }
      });
    });
  });
  return true;
}
