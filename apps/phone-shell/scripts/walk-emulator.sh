#!/usr/bin/env bash
# Walk the nine phone-shell points in an emulator against a local web app.
# Never point this at a live or preview site.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
APP="$ROOT/apps/phone-shell"
URL="${EXPO_PUBLIC_TEMPO_URL:-}"

if [[ -z "$URL" ]]; then
  echo "Set EXPO_PUBLIC_TEMPO_URL to a local http address such as http://10.0.2.2:3000"
  exit 1
fi
case "$URL" in
  http://10.0.2.2:*|http://127.0.0.1:*|http://localhost:*) ;;
  *)
    echo "This walk accepts only a local test address."
    exit 1
    ;;
esac

if ! command -v adb >/dev/null; then
  echo "adb is missing. Run this script on a machine with an Android emulator."
  exit 1
fi
if ! adb devices | grep -q emulator; then
  echo "No emulator is connected."
  exit 1
fi

echo "1 full screen: launch the debug build and confirm Tempo fills the screen, including safe areas."
echo "2 sign-in: sign in with an invented local account, close the app, reopen, and confirm the session remains."
echo "3 back: open a second Tempo screen, press Back, and confirm the app stays open. From the first screen, Back leaves."
echo "4 offline: turn the network off, confirm the plain screen, tap 101 and 1201, then Try again. Typed words remain."
echo "5 media: on a page that asks, choose a photo or file and allow the microphone only at that moment."
echo "6 share: share text from another app and confirm /brain-dump is filled and still editable, with nothing saved."
echo "7 notifications: with a waiting reminder, lock the phone and confirm a generic Tempo notice. Tap it to open the task."
echo "8 links: an outside https link opens the browser. tel and mailto open their apps."
echo "9 secrets: confirm the app never shows a password, token, or cookie value."
echo "Hard gate: with the keyboard open on a small screen, help and medicine lines stay readable, and 101 and 1201 open the dialer."

cd "$APP"
EXPO_PUBLIC_TEMPO_URL="$URL" bunx expo start --android
