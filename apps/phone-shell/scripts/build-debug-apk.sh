#!/usr/bin/env bash
# Build a debug APK with the JavaScript packed inside.
# Local address only. Debug key only. Never a live or preview site.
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
    echo "This debug APK accepts only a local test address."
    exit 1
    ;;
esac

if [[ -n "${TEMPO_RELEASE_STORE_FILE:-}" || -n "${MYAPP_RELEASE_STORE_FILE:-}" ]]; then
  echo "This script signs with the debug key only. Unset any release keystore path."
  exit 1
fi

if ! command -v java >/dev/null; then
  echo "Java is missing. The debug APK needs a JDK and the Android SDK."
  exit 1
fi
if [[ -z "${ANDROID_HOME:-}${ANDROID_SDK_ROOT:-}" ]] && ! command -v adb >/dev/null; then
  echo "Android SDK is missing. Set ANDROID_HOME on a machine that can build an APK."
  exit 1
fi

cd "$APP"
export EXPO_PUBLIC_TEMPO_URL="$URL"
bun x expo prebuild --platform android --no-install
cd android
./gradlew assembleDebug
echo "Debug APK: $APP/android/app/build/outputs/apk/debug/app-debug.apk"
echo "The JavaScript is inside the APK. Metro is not required to open it."
