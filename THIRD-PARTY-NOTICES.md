# Third-Party Notices

Tempo Flow ships under the MIT License (see `LICENSE`).
Exception: `apps/mobile` started from someone else's template. The MIT License
does not cover that folder, and it will be replaced.
The distributed application bundles the third-party packages listed below.
Each entry names the package, the version in `bun.lock` at the time of writing,
its SPDX license identifier, and where the full license text lives.

MIT and ISC licenses require this copyright notice to travel with the software.
Apache-2.0 additionally requires the license text and a statement of changes —
we vendor these packages unmodified unless a `Modifications` note says otherwise.

Full license texts ship inside each package's directory in the installed
`node_modules` tree (`LICENSE`/`LICENSE.md`) and at the linked upstream source.

Maintenance rule: `bun run check:notices` fails CI when a runtime dependency
appears in any workspace `package.json` without a matching `### <package>`
section here. Add the entry in the same PR that adds the dependency.

---

### @ai-sdk/provider-utils

- Version: 3.0.14
- License: Apache-2.0
- Source: https://github.com/vercel/ai
- Used by: package.json

### @auth/core

- Version: 0.37.4
- License: ISC
- Source: https://github.com/nextauthjs/next-auth
- Used by: package.json (convex/auth.ts Resend magic-link provider)

### @codemirror/commands

- Version: 6.11.1
- License: MIT
- Source: https://github.com/codemirror/commands
- Used by: apps/web/package.json
- Notes: Undo history and the default key bindings for the v3 page editor.

### @codemirror/lang-markdown

- Version: 6.5.2
- License: MIT
- Source: https://github.com/codemirror/lang-markdown
- Used by: apps/web/package.json
- Notes: Markdown (CommonMark + GFM) parsing for the live preview. Pulls in @codemirror/lang-html, @codemirror/autocomplete and their language packages transitively, all MIT.

### @codemirror/language

- Version: 6.12.4
- License: MIT
- Source: https://github.com/codemirror/language
- Used by: apps/web/package.json
- Notes: Syntax tree access and highlighting for the live preview.

### @codemirror/state

- Version: 6.7.6
- License: MIT
- Source: https://github.com/codemirror/state
- Used by: apps/web/package.json
- Notes: Editor state. The document is the exact notes.body text (line separator pinned to \n, so saves are byte-exact).

### @codemirror/view

- Version: 6.43.13
- License: MIT
- Source: https://github.com/codemirror/view
- Used by: apps/web/package.json
- Notes: Editor view and the Obsidian-style live preview decorations.

### @convex-dev/agent

- Version: 0.3.2
- License: Apache-2.0
- Source: https://github.com/get-convex/agent
- Used by: package.json

### @convex-dev/auth

- Version: 0.0.91
- License: Apache-2.0
- Source: https://labs.convex.dev/auth
- Used by: package.json, apps/web/package.json, apps/mobile/package.json

### @expo/cli

- Version: 54.0.23
- License: MIT
- Source: https://github.com/expo/expo/tree/main/packages/@expo/cli
- Used by: apps/mobile/package.json

### @expo/metro-runtime

- Version: 6.1.2
- License: MIT
- Source: https://github.com/expo/expo/tree/main/packages/@expo/metro-runtime
- Used by: apps/mobile/package.json

### @expo/vector-icons

- Version: 15.1.1
- License: MIT
- Source: https://expo.github.io/vector-icons
- Used by: apps/mobile/package.json

### @insforge/sdk

- Version: 1.5.2
- License: Apache-2.0
- Source: https://github.com/InsForge/insforge-sdk-js
- Used by: apps/web/package.json
- Notes: InsForge client SDK (auth, database, realtime) for the planned InsForge backend. Not imported yet.

### @json-render/core

- Version: 0.21.0
- License: Apache-2.0
- Source: https://github.com/vercel-labs/json-render
- Used by: packages/ui/package.json

### @json-render/react

- Version: 0.21.0
- License: Apache-2.0
- Source: https://github.com/vercel-labs/json-render
- Used by: packages/ui/package.json

### @milkdown/kit

- Version: 7.26.1
- License: MIT
- Source: https://github.com/Milkdown/milkdown
- Used by: apps/web/package.json
- Notes: Copyright (c) 2020-present Mirone. The page editor (docs/contracts/tempo-wave.md). Used unmodified.

### @openuidev/react-lang

- Version: 1.0.1
- License: MIT
- Source: https://github.com/thesysdev/openui
- Used by: apps/web/package.json
- Note: brings @openuidev/lang-core, @openuidev/observability and @openuidev/devtools (all MIT, same repository). Runtime usage reports are opt-in and off; lang-core's install report is a postinstall script, which Bun does not run for dependencies.

### @lezer/highlight

- Version: 1.2.5
- License: MIT
- Source: https://github.com/lezer-parser/highlight
- Used by: apps/web/package.json
- Notes: Highlight tags for the Markdown syntax tree.

### @lezer/markdown

- Version: 1.7.2
- License: MIT
- Source: https://github.com/lezer-parser/markdown
- Used by: apps/web/package.json
- Notes: Markdown grammar with the GFM extensions (tables, task lists, strikethrough).

### pocket-tts

- Version: 4.0.1, model english_2026-10
- License: CC-BY-4.0 (model), MIT (tool)
- Source: https://github.com/kyutai-labs/pocket-tts
- Used by: apps/web/public/guide/voice (fixed recordings)
- Notes: Pocket TTS by Kyutai. Voice "marius": voice-donations/Selfie.wav of https://huggingface.co/kyutai/tts-voices, Unmute Voice Donation Project, CC0. Changed: cut, same loudness, saved as MP3.

The optional English reader uses [Kyutai Pocket TTS without voice cloning](https://huggingface.co/kyutai/pocket-tts-without-voice-cloning/tree/0fc18535ef60b43603130f82832a2b6dbbe6b04b/languages/english_2m_refl_2026-10) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The build converts the 2M REFL model to streaming ONNX graphs and extracts the tokenizer vocabulary. The only preset is Marius from Kyutai’s [Unmute voice donations](https://huggingface.co/kyutai/tts-voices#voice-donations), CC0. The output is synthetic speech.

### onnxruntime-web

The optional voice worker includes [ONNX Runtime Web 1.24.3](https://github.com/microsoft/onnxruntime/tree/v1.24.3/js/web) and its WebAssembly runtime. See also the [third-party notices](https://github.com/microsoft/onnxruntime/blob/v1.24.3/ThirdPartyNotices.txt).

MIT License

Copyright (c) Microsoft Corporation

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

### @pixiv/three-vrm

- Version: 3.7.0
- License: MIT
- Source: https://github.com/pixiv/three-vrm
- Used by: apps/web/package.json
- Notes: Copyright (c) 2019-2026 pixiv Inc. Loads the figure of the guide, only while it is shown.

### @polar-sh/nextjs

- Version: 0.9.4
- License: Apache-2.0
- Source: https://www.npmjs.com/package/@polar-sh/nextjs
- Note: No `license` field in package.json; the published package ships an Apache-2.0 LICENSE file.
- Used by: apps/web/package.json

### @radix-ui/react-accordion

- Version: 1.2.12
- License: MIT
- Source: https://radix-ui.com/primitives
- Used by: apps/web/package.json

### @radix-ui/react-dialog

- Version: 1.3.6
- License: MIT
- Source: https://radix-ui.com/primitives
- Used by: apps/web/package.json

### @radix-ui/react-icons

- Version: 1.3.2
- License: MIT
- Source: https://www.npmjs.com/package/@radix-ui/react-icons
- Used by: apps/web/package.json

### @radix-ui/react-label

- Version: 2.1.8
- License: MIT
- Source: https://radix-ui.com/primitives
- Used by: apps/web/package.json

### @radix-ui/react-slot

- Version: 1.2.4
- License: MIT
- Source: https://radix-ui.com/primitives
- Used by: apps/web/package.json

### @react-native-async-storage/async-storage

- Version: 2.2.0
- License: MIT
- Source: https://github.com/react-native-async-storage/async-storage#readme
- Used by: apps/mobile/package.json

### @react-navigation/native

- Version: 7.1.33
- License: MIT
- Source: https://reactnavigation.org
- Used by: apps/mobile/package.json

### @rn-primitives/slot

- Version: 1.2.0
- License: MIT
- Source: https://www.npmjs.com/package/@rn-primitives/slot
- Used by: apps/mobile/package.json

### @rn-primitives/types

- Version: 1.2.0
- License: MIT
- Source: https://www.npmjs.com/package/@rn-primitives/types
- Used by: apps/mobile/package.json

### @vercel/oidc

- Version: 4.0.8
- License: Apache-2.0
- Source: https://www.npmjs.com/package/@vercel/oidc
- Used by: apps/web/package.json

### ai

- Version: 5.0.82
- License: Apache-2.0
- Source: https://github.com/vercel/ai
- Used by: package.json

### class-variance-authority

- Version: 0.7.1
- License: Apache-2.0
- Source: https://github.com/joe-bell/cva#readme
- Used by: apps/web/package.json, apps/mobile/package.json

### clsx

- Version: 2.1.1
- License: MIT
- Source: https://github.com/lukeed/clsx
- Used by: apps/web/package.json, apps/mobile/package.json

### cmdk

- Version: 1.1.1
- License: MIT
- Source: https://github.com/pacocoursey/cmdk
- Used by: apps/web/package.json
- Notes: The list behind shadcn/ui's command part. Uses Radix.

### compression

- Version: 1.8.1
- License: MIT
- Source: https://github.com/expressjs/compression
- Used by: apps/mobile/package.json

### firebase

- Version: 13.4.0
- License: Apache-2.0
- Source: https://firebase.google.com/
- Used by: apps/web/package.json

### convex

- Version: 1.32.0
- License: Apache-2.0
- Source: https://convex.dev
- Used by: package.json, apps/web/package.json, apps/mobile/package.json

### convex-test

- Version: 0.0.38
- License: Apache-2.0
- Source: https://github.com/get-convex/convex-test
- Used by: package.json

### convex-helpers

- Version: 0.1.104
- License: Apache-2.0
- Source: https://github.com/get-convex/convex-helpers
- Used by: package.json

### expo

- Version: 54.0.33
- License: MIT
- Source: https://github.com/expo/expo/tree/main/packages/expo
- Used by: apps/mobile/package.json

### expo-constants

- Version: 18.0.13
- License: MIT
- Source: https://docs.expo.dev/versions/latest/sdk/constants/
- Used by: apps/mobile/package.json

### expo-font

- Version: 14.0.11
- License: MIT
- Source: https://docs.expo.dev/versions/latest/sdk/font/
- Used by: apps/mobile/package.json

### expo-linear-gradient

- Version: 15.0.8
- License: MIT
- Source: https://docs.expo.dev/versions/latest/sdk/linear-gradient/
- Used by: apps/mobile/package.json

### expo-linking

- Version: 8.0.11
- License: MIT
- Source: https://docs.expo.dev/versions/latest/sdk/linking
- Used by: apps/mobile/package.json

### expo-localization

- Version: 17.0.8
- License: MIT
- Source: https://docs.expo.dev/versions/latest/sdk/localization/
- Used by: apps/mobile/package.json

### expo-router

- Version: 6.0.23
- License: MIT
- Source: https://docs.expo.dev/routing/introduction/
- Used by: apps/mobile/package.json

### expo-secure-store

- Version: 15.0.8
- License: MIT
- Source: https://docs.expo.dev/versions/latest/sdk/securestore/
- Used by: apps/mobile/package.json

### expo-splash-screen

- Version: 31.0.13
- License: MIT
- Source: https://docs.expo.dev/versions/latest/sdk/splash-screen/
- Used by: apps/mobile/package.json

### expo-status-bar

- Version: 3.0.9
- License: MIT
- Source: https://docs.expo.dev/versions/latest/sdk/status-bar/
- Used by: apps/mobile/package.json

### expo-updates

- Version: 29.0.16
- License: MIT
- Source: https://docs.expo.dev/versions/latest/sdk/updates/
- Used by: apps/mobile/package.json

### lucide-react

- Version: 0.546.0
- License: ISC
- Source: https://lucide.dev
- Used by: apps/web/package.json

### lucide-react-native

- Version: 0.546.0
- License: ISC
- Source: https://lucide.dev
- Used by: apps/mobile/package.json

### nativewind

- Version: 4.2.2
- License: MIT
- Source: https://nativewind.dev
- Used by: apps/mobile/package.json

### next

- Version: 16.2.4
- License: MIT
- Source: https://nextjs.org
- Used by: apps/web/package.json

### panelui-web (copied source, not a dependency)

- Version: 0.2.0 (shadcn registry items kpi and day-grid, https://panelui.dev/r/web/)
- License: MIT, (c) Khalid Abdi
- Source: https://github.com/panel-ui/PanelUI
- Used by: apps/web/components/panelui/kpi.tsx, apps/web/components/panelui/day-grid.tsx (each file keeps the attribution header)

### radix-ui

- Version: 1.9.1
- License: MIT
- Source: https://github.com/radix-ui/primitives
- Used by: apps/web/package.json
- Notes: The one primitive base of the parts in apps/web/components/ui. Pulls in the @radix-ui/* packages, all MIT, and @floating-ui/*, MIT.

### react

- Version: 19.1.0
- License: MIT
- Source: https://react.dev/
- Used by: apps/web/package.json, apps/mobile/package.json

### react-day-picker

- Version: 10.0.3
- License: MIT
- Source: https://github.com/gpbl/react-day-picker
- Used by: apps/web/package.json
- Notes: The month behind shadcn/ui's calendar part. Pulls in date-fns and @date-fns/tz, both MIT.

### react-dom

- Version: 19.1.0
- License: MIT
- Source: https://react.dev/
- Used by: apps/web/package.json, apps/mobile/package.json

### react-markdown

- Version: 10.1.0
- License: MIT
- Source: https://github.com/remarkjs/react-markdown
- Used by: apps/web/package.json
- Notes: the unified, remark, micromark, hast and unist packages it pulls in transitively are all MIT. Raw HTML stays disabled (no rehype-raw installed).

### react-native

- Version: 0.81.5
- License: MIT
- Source: https://reactnative.dev/
- Used by: apps/mobile/package.json

### react-native-purchases

- Version: 9.11.2
- License: MIT
- Source: https://github.com/revenuecat/react-native-purchases.git
- Used by: apps/mobile/package.json

### react-native-reanimated

- Version: 4.1.6
- License: MIT
- Source: https://docs.swmansion.com/react-native-reanimated
- Used by: apps/mobile/package.json

### react-native-safe-area-context

- Version: 5.6.2
- License: MIT
- Source: https://github.com/AppAndFlow/react-native-safe-area-context#readme
- Used by: apps/mobile/package.json

### react-native-screens

- Version: 4.16.0
- License: MIT
- Source: https://github.com/software-mansion/react-native-screens#readme
- Used by: apps/mobile/package.json

### react-native-svg

- Version: 15.12.1
- License: MIT
- Source: https://github.com/react-native-community/react-native-svg
- Used by: apps/mobile/package.json

### react-native-web

- Version: 0.21.2
- License: MIT
- Source: https://github.com/necolas/react-native-web.git
- Used by: apps/mobile/package.json

### react-native-webview

- Version: 13.15.0
- License: MIT
- Source: https://github.com/react-native-webview/react-native-webview#readme
- Used by: apps/mobile/package.json

### react-native-worklets

- Version: 0.5.1
- License: MIT
- Source: https://docs.swmansion.com/react-native-worklets
- Used by: apps/mobile/package.json

### react-resizable-panels

- Version: 4.28.1
- License: MIT
- Source: https://github.com/bvaughn/react-resizable-panels
- Used by: apps/web/package.json
- Notes: shadcn/ui's resizable part.

### remark-gfm

- Version: 4.0.1
- License: MIT
- Source: https://github.com/remarkjs/remark-gfm
- Used by: apps/web/package.json
- Notes: GFM (tables, task lists, strikethrough, autolinks) for the read view (OVERNIGHT-RUN.md decision 2).

### shadcn/ui

- Version: registry style new-york for Tailwind v4, copied 2026-12-24 with shadcn 4.24.1
- License: MIT
- Copyright: Copyright (c) 2023 shadcn
- Source: https://github.com/shadcn-ui/ui
- Used by: apps/web/components/ui
- Modifications: restyled with Tempo's own tokens, sizes and focus ring; floating parts open inside the Workspace; `combobox.tsx`, `date-picker.tsx` and `portal.ts` are ours, put together from these parts.

### sonner

- Version: 2.0.8
- License: MIT
- Source: https://github.com/emilkowalski/sonner
- Used by: apps/web/package.json
- Notes: shadcn/ui's toast part.

### styled-jsx

- Version: 5.1.7
- License: MIT
- Source: https://github.com/vercel/styled-jsx
- Used by: apps/web/package.json

### tailwind-merge

- Version: 3.5.0
- License: MIT
- Source: https://github.com/dcastil/tailwind-merge
- Used by: apps/web/package.json, apps/mobile/package.json

### tailwind-variants

- Version: 3.3.1
- License: MIT
- Source: https://github.com/heroui-inc/tailwind-variants
- Used by: apps/web/package.json (PanelUI's KPI and Day Grid, apps/web/components/panelui)

### vaul

- Version: 1.1.2
- License: MIT
- Source: https://github.com/emilkowalski/vaul
- Used by: apps/web/package.json
- Notes: shadcn/ui's drawer part. Uses Radix.

### web-push

- Version: 4.0.0
- License: MPL-2.0
- Source: https://github.com/web-push-libs/web-push
- Used by: apps/web/package.json
- Notes: Copyright 2015 Marco Castelluccio. Browser notifications, on the server only. Used unmodified. MPL-2.0: a change to one of its own files must be published under MPL-2.0. Source at the link above.

### zod

- Version: 4.3.6
- License: MIT
- Source: https://github.com/colinhacks/zod
- Used by: package.json, packages/ui/package.json, packages/utils/package.json

### @fullcalendar/react

7.2.0 · MIT · FullCalendar Standard, including DayGrid.

### @fullcalendar/core

7.2.0 · MIT · FullCalendar Standard.

### @full-ui/headless-calendar

7.2.0 · MIT · FullCalendar Standard.

### temporal-polyfill

1.0.9 · MIT · FullCalendar peer dependency.

### temporal-spec

1.0.1 · Apache-2.0 · Temporal types. See https://www.apache.org/licenses/LICENSE-2.0.

### temporal-utils

1.0.5 · MIT · Temporal helpers.

MIT License

Copyright (c) 2026 Adam Shaw

Permission is hereby granted, free of charge, to any person obtaining
a copy of this software and associated documentation files (the
"Software"), to deal in the Software without restriction, including
without limitation the rights to use, copy, modify, merge, publish,
distribute, sublicense, and/or sell copies of the Software, and to
permit persons to whom the Software is furnished to do so, subject to
the following conditions:

The above copyright notice and this permission notice shall be
included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE
LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION
OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION
WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

### three

- Version: 0.188.0
- License: MIT
- Source: https://github.com/mrdoob/three.js
- Used by: apps/web/package.json
- Notes: Copyright © 2010-2026 three.js authors. Draws the figure of the guide, only while it is shown.

### OpenMan

The agent control page draws on [OpenMan](https://github.com/nickvasilescu/openman/tree/12ea5bddfedc95328eb9b8b6e3ad4ea357e76278)
for parent tasks, project instructions and files, skills, and repeating work.
Tempo implements these concepts independently. No OpenMan runtime is bundled.

```text
MIT License

Copyright (c) 2026 Organic Intelligence, Inc.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

```

### OpenMan

Adapted plan events, step deduplication and file kind detection in Morning.tsx
from src/lib/agent/types.ts, src/lib/agent/server/relay.ts and
src/components/artifacts/util.ts at
https://github.com/nickvasilescu/openman/tree/12ea5bddfedc95328eb9b8b6e3ad4ea357e76278.

MIT License

Copyright (c) 2026 Organic Intelligence, Inc.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

---

## Files that are not packages

### TinyASR (speaking instead of typing)

- Files: `apps/web/public/ear/tinyasr.wasm`, `apps/web/public/ear/tinyasr-relaxed.wasm` (from the source at commit
  82df8aaa266baacd80f54f80459028dd24e55b31), and the English and Hebrew packs that `scripts/ear-files.ts` puts beside
  the app (revision 688bb321efd4609a4ff1378647faba0a6ce4e48e). Unchanged.
- License: Apache-2.0, text in `apps/web/public/ear/LICENSE.txt`
- Source: https://github.com/dkaraush/tinyasr and https://huggingface.co/TelegramMessenger/TinyASR
- Its makers trained the packs mainly on YODAS v3 (ESPnet, CC BY 3.0).

### Silero VAD

- File: `voice.pack`, put beside the app by `scripts/ear-files.ts`. Unchanged.
- License: MIT. Copyright (c) 2020-present Silero Team
- Source: https://github.com/snakers4/silero-vad
