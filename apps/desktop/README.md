# Tempo Flow desktop shell

The shell opens the web app. The web app does not call `window.tempoShell` yet.

## Reminder

The shell watches the page for a due reminder. If this window is not in front, it shows that reminder as a desktop notification once. A normal browser does not run this watch.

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
