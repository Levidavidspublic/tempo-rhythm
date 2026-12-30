# Tempo Flow phone

The Expo project is `@tempo-flow/tempo-flow`. Preview and production both require `EXPO_PUBLIC_TEMPO_URL` and `EXPO_PUBLIC_INSFORGE_URL` in the preview environment.

The proposed iOS bundle identifier is `dev.tempoflow.phone`, matching the Android package. The project owner must confirm the identifier before anyone registers it with Apple.

The production profile pins the Android and iOS images listed for SDK 54 in [Expo’s build infrastructure reference](https://docs.expo.dev/build-reference/infrastructure/). Check both pins when upgrading Expo.

To inspect the local configuration from this directory, run `EXPO_OFFLINE=1 EXPO_NO_DOTENV=1 EXPO_NO_TELEMETRY=1 bunx expo config --type public`.

## Local phone checks

From the repository root, run `bun apps/phone/walk-run.ts` with the disposable walk environment, `AI_PROVIDER=fake`, `TEMPO_WALK_AREAS=phone`, the exported web directory in `PHONE_EXPORT` and an evidence directory in `PHONE_PICTURES`. Run each width separately with `TEMPO_WALK_WIDTHS=390` or `TEMPO_WALK_WIDTHS=1280`. Each run needs two fresh accounts. Both themes are exercised. Screenshot capture stays off by default.
