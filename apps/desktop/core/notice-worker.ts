import { execFile, spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { EventEmitter } from "node:events";
import { writeSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { app, Notification } from "electron";
import { fallbackScript } from "./notice-fallback";
import type { NoticeService } from "./runtime";

const workerFlag = "--tempo-notice-worker";
const destination = "org.freedesktop.Notifications";

export function workerSwitches(argv: readonly string[]) {
  const end = argv.indexOf("--");
  return argv.slice(1, end < 0 ? undefined : end).includes("--no-sandbox") ? ["--no-sandbox"] : [];
}

// fd 3 is a lifetime pipe. The supervisor can still read EOF when the
// native call blocks Electron's entire event loop, even after a parent kill.
// Only positional arguments reach exec. No message passes through the shell.
export function linkedProcess(file: string, args: string[]) {
  const child = spawn("/bin/sh", ["-c", `
    exec 4<&0
    "$@" <&4 4<&- 3<&- &
    pid=$!
    exec 4<&- 0<&- 1>&- 2>&-
    read -r unused <&3
    kill -KILL "$pid"
    wait "$pid"
  `, "tempo-notice", file, ...args], { stdio: ["pipe", "pipe", "pipe", "pipe"] });
  const stop = () => child.stdio[3]!.destroy();
  child.stdin.on("error", stop).once("close", stop).once("finish", stop);
  child.stdout.once("close", stop).once("end", stop);
  child.stderr.resume();
  return child;
}

function launch() {
  const args = app.isPackaged ? [] : [app.getAppPath()];
  return linkedProcess(process.execPath, [...args, ...workerSwitches(process.argv), workerFlag,
    `--user-data-dir=${join(app.getPath("userData"), "notice-worker")}`]);
}

function stopChild(child: ChildProcessWithoutNullStreams) {
  if (child.stdio[3]) child.stdio[3].destroy();
  else child.kill("SIGKILL");
}

function launchFallback() {
  return linkedProcess("/usr/bin/python3", ["-I", "-c", fallbackScript]);
}

// Electron Notification is main-process only. Keep the synchronous libnotify
// calls in one windowless child. Only the private pipe carries notice text.
export function linuxNotices(start: () => ChildProcessWithoutNullStreams = launch,
  fallback: () => ChildProcessWithoutNullStreams = launchFallback): NoticeService {
  let worker: ChildProcessWithoutNullStreams | undefined;
  let monitor: ChildProcessWithoutNullStreams | undefined;
  let serial = 0;
  const live = new Map<number, EventEmitter>();
  function watchReturn(available: () => void) {
    if (monitor) return;
    const watch = linkedProcess("dbus-monitor", ["--session",
      `type='signal',sender='org.freedesktop.DBus',interface='org.freedesktop.DBus',member='NameOwnerChanged',arg0='${destination}',arg1=''`]);
    monitor = watch;
    watch.on("error", () => {});
    watch.once("close", () => { if (monitor === watch) monitor = undefined; });
    createInterface({ input: watch.stdout }).on("line", line => {
      if (monitor !== watch || !line.includes("member=NameOwnerChanged")) return;
      watch.stdin.destroy();
      monitor = undefined;
      available();
    });
  }
  function connect(alternate: boolean) {
    if (worker) return worker;
    const child = alternate ? fallback() : start();
    worker = child;
    const lost = () => {
      if (worker !== child) return;
      worker = undefined;
      const pending = [...live.values()];
      live.clear();
      for (const notice of pending) notice.emit("lost", alternate);
    };
    child.once("close", lost);
    child.once("error", lost);
    child.stdin.on("error", () => stopChild(child));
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
      notice.on("lost", (alternate: boolean) => {
        clearTimeout(timer);
        if (!sent && !alternate) send(true);
        else notice.emit(displayed ? "close" : sent ? "failed" : "refused");
      });
      notice.once("failed", done);
      // Some daemons dismiss the banner before forwarding its default
      // action. Keep the pipe route briefly, without treating close as click.
      notice.once("close", () => {
        clearTimeout(timer);
        if (displayed) setTimeout(done, 1500).unref();
        else done();
      });
      function send(alternate: boolean) {
        try {
          const child = connect(alternate);
          live.set(id, notice);
          timer = setTimeout(() => stopChild(child), 45000);
          timer.unref();
          child.stdin.write(`${JSON.stringify({ id, options })}\n`);
        } catch {
          clearTimeout(timer);
          if (!alternate && !sent && !worker) send(true);
          else notice.emit("refused");
        }
      }
      return Object.assign(notice, {
        show() { send(false); },
        close() {
          if (live.has(id)) worker?.stdin.write(`${JSON.stringify({ id })}\n`);
          done();
        },
      });
    },
    stop() {
      monitor?.stdin.destroy();
      monitor = undefined;
      if (worker) stopChild(worker);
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
    input.on("error", () => app.exit(0));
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
        try { writeSync(1, `${id} ${event}\n`); } catch { app.exit(0); }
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
