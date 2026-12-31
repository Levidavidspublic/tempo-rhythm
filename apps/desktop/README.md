# Tempo Flow desktop shell

The shell opens the web app. The web app does not call `window.tempoShell` yet.

## Reminder

The shell checks the signed-in inbox for due reminders on every screen. If this window is not in front, it shows that reminder as a desktop notification once. A normal browser does not run this watch.

### Delivery on Electron 45.8.2

The shell records delivery on the native `show` event. This confirms that the OS accepted the notification. It cannot tell whether a person saw a banner. The [Electron notification API](https://github.com/electron/electron/blob/v45.8.2/docs/api/notification.md) and the platform implementations describe the following behavior.

| System | What Electron reports |
| --- | --- |
| [Windows](https://github.com/electron/electron/blob/v45.8.2/shell/browser/notifications/win/windows_toast_notification.cc) | A successful toast Show call emits `show`. Setup and display errors can emit `failed`, including a later failure from Windows. |
| [macOS](https://github.com/electron/electron/blob/v45.8.2/shell/browser/notifications/mac/cocoa_notification.mm) | The notification center completion handler reports `show` on success or `failed` on error. The app needs code signing for notifications. |
| [Linux](https://github.com/electron/electron/blob/v45.8.2/shell/browser/notifications/linux/libnotify_notification.cc) | libnotify success emits `show`. Electron can forward a libnotify error as `failed`, although the API does not guarantee that event on Linux. If no presenter is available, there may be no event at all. |

Each inbox check offers up to 20 new notices in sequence. Only one delivery call can be open across the inbox. A definite refusal backs off for 30 seconds, 2 minutes, 10 minutes and then 30 minutes per try. When Linux reports that the notification service has returned, the app checks the inbox immediately. The normal check runs every 15 seconds while the window is away.

After three seconds without an answer, the shell pauses all delivery until ten minutes from the call. A late confirmation ends the pause. An error after possible display also starts a pause. On Windows and macOS the shell closes the old notice and uses the same native identifier for at most one replacement. If that try is also uncertain, the shell treats the occurrence as delivered. These rules affect only desktop banners. They never mark a reminder opened in the inbox.

Electron 45 exposes Notification only in a main process. On Linux both libnotify display and close can block synchronously. A successful probe cannot guarantee that the next call will return. The Linux build therefore launches one windowless copy of the app on demand with its own profile. It exchanges notice data over pipes, relays clicks and actions, and runs no web page. The shell stops a stalled worker after 45 seconds and kills it on Quit without waiting for a native reply.

The worker inherits `--no-sandbox` only when present on the parent command line. A private pipe lets a small Linux shell supervisor stop a blocked worker or service monitor when the app disappears. If the worker exits before sending, the app tries the same notification service through a separate system Python 3 process with PyGObject (Gio). If that optional transport is unavailable too, the reminder stays in the inbox and normal refusal backoff applies. After sending begins there is no fallback, because the service may already have displayed the notice.

When installed, `dbus-send` checks the service before any message is sent and `dbus-monitor` watches for its return after a refusal. Without a successful Notify reply, Linux has no server-issued ID with which to close or replace a possibly visible copy. For that uncertain case the app suppresses further banners for that occurrence. A failed probe is safe to retry.

The desktop profile retains up to 1,024 hashed occurrences in `reminders.json`. Hashes distinguish the server, person, reminder and scheduled time. Timestamps preserve a pending retry across restart. A successful inbox check protects waiting entries beyond 30 days. At capacity the shell evicts the oldest entry no longer waiting first. If the file cannot be replaced, the running app remembers deliveries in memory and retries the write on a subsequent inbox check.

### Opening a delivered reminder

Windows uses the installed `tempo` protocol for both the banner and its button. A signed Mac build reads the launch response and restores click handlers from Notification Center. The shell keeps up to 1,024 native tags, task UUIDs and hashes of the account and server in `notice-routes.json`. It opens Today if the tag is unknown or the signed-in account cannot be matched. An old banner created before routing was added may have no usable address.

Electron registers a default action on Linux when the service advertises actions. The Gio fallback supplies both the default action and a button. The app accepts an action that arrives just after dismissal, but dismissal alone never opens a task. On dunst, a mouse button bound only to `close_current` sends no action. Use a binding that invokes `do_action` to open the task. Standard Linux notification actions need the original D-Bus connection and cannot relaunch a stopped app.

When a reminder is due, the web app can also call:

```js
window.tempoShell?.notify(title, body)
```

`title` and `body` are strings. The shell shows them as a system notification.

## Quick capture

Quick capture is a shell window. It saves the note to Pages on the chosen server. The web app does not need a call for that.

After the note is saved, the web app can show a desktop notice with the same reminder call:

```js
window.tempoShell?.notify("Tempo Flow", "Saved to Pages.")
```

The page still sees only `window.tempoShell`: `version`, `platform`, `notify(title, body)`, and `setBadge(count)`.

## Build and verify the desktop app

The Windows, macOS and Linux packages start at the same compiled entry point.
With Bun 1.3.9, run `bun install --frozen-lockfile` at the repository root.
In `apps/desktop`, run `bun run test`, `bun run typecheck` and `bun run lint`.

Set **TEMPO_DESKTOP_SERVER** in the build environment to an HTTPS origin or an HTTP
loopback origin. The three test package commands (`bun run dist:linux`, `bun run dist:mac`,
and `bun run dist:win`) set `TEMPO_DESKTOP_TEST_BUILD=1` for the build. Set
`TEMPO_DESKTOP_SERVER` in each job before running its command. A missing or
production address stops packaging. For a test build without packaging,
set both variables before `bun run build`. A plain build without an address stops.

Only for a release build, set `TEMPO_DESKTOP_RELEASE=1` for that single build
command. Never put it in a shell profile or an `.env` file. It permits the
regular site and defaults to `https://www.tempoflow.dev` when the address is
unset. The build prints the regular site address when it selects it.
The test build setting always takes precedence.

On a page that says “Not found”, choose **Open** in the menu to return to Today.

The build writes the public origin into `dist/core/site.json`. The installed app
does not read the environment to choose a site. Each test origin gets its own
profile. The address is fixed unless the build sets **TEMPO_DESKTOP_CHANGE_SERVER=1** to enable Change server.

Use **Tempo → About Tempo Flow** (application menu on macOS) to see the desktop
version, the current server's web build revision and the server address. The
revision comes from a fresh health request and may say unavailable offline.
Reload or reopen the window to load a new web release. Packaging includes only
the shell and its assets. Linux checks releases manually. Windows requires a
configured publisher and macOS requires a verified Developer ID build for
automatic updates. Test packages are for local testing only.

### Cursor verification on Windows and macOS

Use the supplied `crew-d/desktop-all` checkout. Run `git branch --show-current`
and `git rev-parse HEAD` and compare with the handoff. Use a clean test account
on the computer with no app session, provider settings, signing keys or env
files. Use Node 24, Bun 1.3.9, Git, OpenSSL 3, PostgreSQL 16 with pgvector,
and the platform's native build tools. Use an ordinary OS user. Leave local
ports 3691, 3692, 47591 and 47592 free. Run long commands via the workspace's
heavy wrapper where present.

**Local web build** (macOS Terminal or Ubuntu in WSL2). From the repository
root, use a checkout with the same commit and native dependencies for that OS.
Windows needs a second, Linux-side copy in WSL with localhost forwarding enabled.
In WSL, ensure Node and Bun are in the noninteractive PATH. Use the actual
PostgreSQL bin path if different.

```sh
export PG_BIN=/usr/lib/postgresql/16/bin
if [ "$(uname)" = Darwin ]; then
  export PG_BIN="$(brew --prefix postgresql@16)/bin"
  export PATH="$(brew --prefix openssl@3)/bin:$PATH"
fi
bun --version
bun install --frozen-lockfile
mkdir -p apps/desktop/.local-tests
TEMPO_WALK_WEB_PORT=3691 TEMPO_WALK_PG_PORT=56591 \
TEMPO_WALK_INSFORGE_PORT=47591 TEMPO_WALK_CONVEX_PORT=47592 \
TEMPO_WALK_BUILD_ONLY=1 bun scripts/tempo-walk.ts
```

**Windows Cursor** (PowerShell in the Windows checkout). Set the path below
to the absolute Linux checkout in your default WSL distribution. Keep the
Windows app on Windows.

```powershell
$env:WALK_WSL_ROOT = '/home/tester/tempo'
$env:WALK_WSL_BUN = (wsl.exe -- bash -lc 'command -v bun').Trim()
$env:TEMPO_DESKTOP_SERVER = 'http://localhost:3691'
$env:CSC_IDENTITY_AUTO_DISCOVERY = 'false'
bun install --frozen-lockfile
Set-Location apps/desktop
bun run test
bun run typecheck
bun run lint
bun run dist:win
Get-ChildItem win/dist -Filter *.exe
Get-Content dist/core/site.json
Set-Location ../..
node apps/desktop/walk.cjs
```

Expect separate x64 and arm64 NSIS installers. Keep them local.

**Mac Cursor** (same Terminal as the web build, from the repository root).

```sh
export TEMPO_DESKTOP_SERVER=http://localhost:3691
export CSC_IDENTITY_AUTO_DISCOVERY=false
cd apps/desktop
bun run test
bun run typecheck
bun run lint
bun run dist:mac
ls mac/dist
cat dist/core/site.json
cd ../..
node apps/desktop/walk.cjs
```

Expect ad-hoc builds for Apple silicon and Intel, DMG and ZIP. Keep them local.

**Shared manual practice server.** After the local web build and the Windows WSL setup if applicable, run this from the repository root on Linux, macOS or Windows.

```sh
node apps/desktop/walk.cjs --practice --two-minutes
```

Keep the server running while closing, reopening or updating the desktop app built for `http://localhost:3691`. Choose any of the eight fresh practice accounts displayed in the terminal. Request a code in the app and enter `mail 1` in the terminal for the first account, or substitute its number. Access expires after two minutes with this flag or twelve hours without it. The same sign-in can renew for 30 days. Enter `end 1` to revoke that person's sessions on the server and check that reopening requires sign-in. Enter `stop` to discard the temporary database. Starting again creates fresh people.

**Walk on each machine.** Stop on a failed command or an unexpected site.
The driver runs the compiled Electron app with a disposable profile against
the local production web build, temporary Postgres, simulated mail and fake AI.
It seeds a synthetic account with the first-use receipt, requests a local code
and enters it in memory. It does not install a package. Watch for these checks.

1. Complete onboarding as River and open Today.
2. Open Pages, create a blank Garden idea page, type “Sketch the garden path
   before planting herbs.” and save. Verify exactly one saved row.
3. Start a new Chat, send “Help me plan the garden.” and check the stub reply.
4. Sign out and revisit Today. Confirm the sign-in form returns.

Inspect all four PNGs under the printed walk directory. Report the OS, CPU,
commit, package filenames, results and any failure. Share only inspected
screenshots. Never share the profile or fixture data. Separately check the
native tray, shortcut, notifications and About dialog in the local test build.
Use the normal OS signing policy. Never publish or install an unsigned update.

For a separate installer review, `mac/walk.sh "/path/to/Tempo Flow.dmg"`
records the local package hash and quarantine status. On a dedicated disposable
Windows test desktop only, `win/walk.ps1 -Installer <local-path>` installs the
selected local test build and captures the primary screen. It requires
`$env:TEMPO_WALK_ISOLATED = '1'`. Use it only with permission to install and
an empty test desktop. Neither installer helper proves the signed-in flow.
