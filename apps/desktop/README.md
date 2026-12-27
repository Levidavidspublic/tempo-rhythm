# Tempo Flow desktop shell

The shell opens the web app. The web app does not call `window.tempoShell` yet.

## Reminder

When a reminder is due, the web app should call:

```js
window.tempoShell?.notify(title, body)
```

`title` and `body` are strings. The shell shows them as a system notification.

## Quick capture

The shell opens `/brain-dump?note=` and the captured text. The web app should read that query and put the text in the brain dump field:

```js
const note = new URLSearchParams(window.location.search).get("note")
```

The page still sees only `window.tempoShell`: `version`, `platform`, `notify(title, body)`, and `setBadge(count)`.
