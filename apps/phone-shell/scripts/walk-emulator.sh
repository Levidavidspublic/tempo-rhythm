#!/usr/bin/env bash
# Walk the nine phone-shell points in an emulator against a local web app.
# Never point this at a live or preview site.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
APP="$ROOT/apps/phone-shell"
URL="${EXPO_PUBLIC_TEMPO_URL:-}"
PKG="dev.tempoflow.phone"
OUT="${TMPDIR:-/tmp}/tempo-phone-shell-walk"
mkdir -p "$OUT"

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

shot() {
  adb exec-out screencap -p > "$OUT/$1.png"
  echo "saved $OUT/$1.png"
}

echo "Building a debug install against $URL"
cd "$APP"
EXPO_PUBLIC_TEMPO_URL="$URL" bun x expo run:android --no-bundler >/tmp/tempo-phone-shell-build.log 2>&1 || {
  echo "Debug build failed. See /tmp/tempo-phone-shell-build.log"
  exit 1
}

adb shell am force-stop "$PKG"
adb shell am start -n "$PKG/.MainActivity"
sleep 4
shot 1-fullscreen
echo "1 full screen: Tempo should fill the screen inside the safe areas. Screenshot 1-fullscreen.png"

echo "2 sign-in: sign in with an invented local account, then:"
echo "   adb shell am force-stop $PKG && adb shell am start -n $PKG/.MainActivity"
echo "   The same person should still be signed in. The shell must not show a cookie or token."

adb shell input keyevent 4
sleep 1
shot 3-back
echo "3 back: from a later Tempo screen, Back stays in the app. From the first screen, Back leaves. Screenshot 3-back.png"

adb shell svc wifi disable || true
adb shell svc data disable || true
sleep 2
shot 4-offline
echo "4 offline: the plain screen should show 101 and 1201. Tap them, then Try again."
echo "   Words typed before the drop must still be on the page."
adb shell svc wifi enable || true
adb shell svc data enable || true

echo "5 media: on a page that asks, choose a photo or file. Allow camera, photos, or microphone only then."

adb shell am start -a android.intent.action.SEND -t text/plain --es android.intent.extra.TEXT "Walk share text" -n "$PKG/.MainActivity"
sleep 3
shot 6-share
echo "6 share: /brain-dump should show the shared text, still editable, and nothing saved. Screenshot 6-share.png"

echo "7 notifications: with a waiting reminder, lock the emulator and confirm the notice says Tempo / Time to check in."
echo "   Tap it and confirm the matching task opens. After sign-out, scheduled Tempo notices are gone."

adb shell am start -a android.intent.action.VIEW -d "https://example.com" -n "$PKG/.MainActivity" || true
sleep 1
shot 8-links
echo "8 links: an outside https address opens the browser. tel:101 and mailto open their apps."

echo "9 secrets: the app and these screenshots must not show a password, token, or cookie value."
echo "Hard gate: open the keyboard on a small screen. Help and medicine lines stay whole and tappable, and 101 and 1201 open the dialer."
echo "Screenshots are in $OUT"
