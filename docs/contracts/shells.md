# One contract for the Mac, Windows, Linux and headless versions

GO by Amit, 27 December, 11:37. Four Cursor cloud agents, one for each version. This page is the only thing they have to agree on. EXTRAPOLATED where not marked AMIT.

AMIT: one agent does Mac, one Windows, one Linux, one headless, "from the same contract". The code updates itself.

## 1. What each version is

| Row | Version | In one line |
|---|---|---|
| 41 | Mac | The Electron shell as a Mac app, for Apple and Intel processors |
| 42 | Windows | The same shell as a Windows program with an installer |
| 43 | Linux | The same shell as AppImage and deb. **Also owns the shared core** |
| 44 | Headless | No window. The server, the web app and its database, started with one command, in Docker and on Railway |

**The shell holds no product.** It opens Tempo's web app from a server: `https://www.tempoflow.dev`, or the address of a person's own headless server. So a new release of the web app reaches every desktop without an update. Only the shell itself needs the updater.

## 2. Folders. Nobody writes in another one

| Folder | Owner |
|---|---|
| `apps/desktop/core/**`, `apps/desktop/package.json`, `apps/desktop/test/**` | Linux agent |
| `apps/desktop/mac/**` | Mac agent |
| `apps/desktop/win/**` | Windows agent |
| `apps/desktop/linux/**` | Linux agent |
| `self-host/**`, `docs/guide/self-host.md` | Headless agent |

`bun.lock` and the root `package.json`: only the Linux agent, in one commit. `convex/`, `.github/`, `apps/mobile/`, `apps/web/` and `packages/`: nobody here. If something is missing there, write it down for the lead.

**Branches**, all from `proto/tempo-wave-20261223`: `shell/core`, `shell/mac`, `shell/win`, `shell/linux`, `shell/headless`. Push every hour. The Linux agent pushes `shell/core` first, within its first hour, with every name of section 3 in place even where the inside is still small. Mac and Windows start with their own folder, then merge `shell/core` in and build on it.

## 3. The core: names that may not change

`apps/desktop/core/index.ts` gives:

| Name | What it does |
|---|---|
| `startShell(platform: ShellPlatform)` | Starts everything. Each version calls only this |
| `interface ShellPlatform` | `id: 'mac' \| 'win' \| 'linux'`, `trayIcon: string`, `buildMenu(actions: ShellActions)`, `canAutoUpdate(): boolean` |
| `interface ShellActions` | `openWindow()`, `quickCapture()`, `changeServer()`, `checkForUpdate()`, `quit()` |

The web page sees only `window.tempoShell`: `version`, `platform`, `notify(title, body)`, `setBadge(count)`. Nothing else, no file, no program, no key.

**What the shell does:**
1. First start: one screen with "Use Tempo Flow" and "Use my own server". An own address must be https, or this same computer.
2. One window that remembers its size and place. A second start brings the first one forward.
3. A small icon in the tray or menu bar: open, quick capture, quit.
4. One key combination for quick capture that works from any program. The person can change it or turn it off.
5. Messages from Tempo appear as the system's own notifications.
6. Links `tempo://` open the right page.
7. No connection: a calm page that says so, and tries again by itself. Nothing typed is lost.
8. A link to another site opens in the person's browser, never inside the shell.

**Safety, all of it:** `contextIsolation` and `sandbox` on, `nodeIntegration` off, `webSecurity` on, a preload with only section 3, every message between the page and the shell checked for its sender, no new windows, permissions refused except notifications and, after a question, the microphone and screen sharing. No `eval`, no remote module. Dependencies pinned. Read Electron's present security list in its documentation before writing.

## 4. The updater

- `electron-updater` with GitHub Releases of this repository, only final releases.
- Looks once a day and when asked. Loads quietly, asks once, installs at the next start. Never in the middle of work.
- `canAutoUpdate()` is false where it cannot work, for example an unsigned Mac app. Then the shell says "A new version is here" with a link.
- **Nobody publishes a release here.** Prove the updater against a small server on the same machine with version 0.0.1 and 0.0.2.

## 5. Signing

No agent has a certificate, buys one or asks for one. Build unsigned test versions, and write in `apps/desktop/<version>/SIGNING.md` in at most ten lines what Amit has to do. Mac: his Apple developer account. Windows: a certificate costs money, so name the choices and their prices with a source, buy nothing.

## 6. Headless

- `self-host/compose.yml`: web server, database, background jobs. Same code and same database steps as tempoflow.dev, no second version of the product.
- `self-host/start`: one command. Makes its own secrets on the first start, never prints them, never writes them into the image.
- The first person who signs up is the owner, and after that sign-up is closed.
- Sign-in without an email service: the code appears in the server's own log, as the text says.
- The person brings their own AI key. Nothing calls home.
- `self-host/railway.json` and a page in `docs/guide/self-host.md`: Railway, Docker on Hostinger, and a plain Linux computer. Under 400 words.
- Backup and restore, one command each.
- What tempoflow.dev gets from its hosted service and a person's own server does not have: list it first, then replace it with the smallest thing that works. No hosted service may be needed.

Amit tries it himself on Railway and on Hostinger. No agent makes anything there.

## 7. Done means

For each desktop version: it is installed on the real system from the built file, opens, signs in as an invented person on a server that runs on that machine, a task made in it is there after a restart, quick capture works from another program, a notification appears, no connection shows the calm page, and the update from 0.0.1 to 0.0.2 works or says honestly why not. Screenshots go into the agent's answer, not into the repo.

For headless: on a clean machine, only following the guide, under 30 minutes, signed in and with one task that survives a restart. Then backup, delete, restore, and the counts are equal.

After that: the Mac agent tries `apps/phone` in the iPhone simulator, the Linux agent in the Android emulator, once the branch `crew-c/phone` is there.

## 8. Rules

- Push only to your own branch. Never open a pull request that merges, never merge, never publish. The build lead takes the branch.
- The repo is public: no key, no private name, no security finding in it. Report findings in your answer.
- No paid service. Included usage only. Never touch a hosted system of Tempo.
- Never skip or weaken a test. Say plainly what was not tried.
- Look up the present documentation of Electron, electron-builder and electron-updater. Do not write from memory.
