# Tempo Flow desktop shell

The shell opens the web app. The web app does not call `window.tempoShell` yet.

## Reminder

When a reminder is due, the web app should call:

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
