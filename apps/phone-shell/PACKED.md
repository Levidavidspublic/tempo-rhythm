# Packed debug APK

This page is the way to try the phone shell without Metro.

1. Start the Tempo web app on this machine only. Use an invented local account. Do not point the shell at a live or preview site.
2. From the repository root, install with `bun install`.
3. Set a local address, for example `EXPO_PUBLIC_TEMPO_URL=http://10.0.2.2:3000`.
4. Run `bun run apk:debug` inside `apps/phone-shell`.
5. The script stops if the address is missing or is not a local test address.
6. The script signs with the Android debug key only. It refuses a release keystore path.
7. Install `apps/phone-shell/android/app/build/outputs/apk/debug/app-debug.apk` on an emulator.
8. Turn the emulator network off. The shell shows its own offline screen. The help lines `101` and `1201` stay whole and open the dialer.
9. Turn the network back on and tap Try again. Words already typed stay on the page.

The JavaScript is packed into the APK. Opening the installed app does not need Metro.
