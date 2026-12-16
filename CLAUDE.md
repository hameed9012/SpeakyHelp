# SpeakyHelp: context for Claude sessions

Windows-only Electron + React + TypeScript interview copilot. The original spec is `SpeakyHelp_ClaudeCode_Prompt.md`; setup and usage are in `README.md`.

## Hard rules from the spec (never break)
- The window must stay capturable: no `setContentProtection`, no `SetWindowDisplayAffinity`, no stealth or hide-from-screen-share features.
- The consent notice appears only at session start. No pop-ups mid-session except real errors.
- Never hardcode or log the API key. It is stored with `safeStorage` (`src/main/settings.ts`); `GEMINI_API_KEY` in `.env` is a dev fallback.
- Original UI design. Don't copy other products.

## Architecture
- `src/main/index.ts`: windows, IPC, global shortcuts, Windows loopback audio (`setDisplayMediaRequestHandler` with `audio: 'loopback'`).
- `src/main/services/sessionController.ts`: transcript lines, Auto Mode (`QuestionDetector`), answer streaming, screenshot analysis, summary, practice.
- `src/main/providers/`: `LLMProvider` / `TranscriptionProvider` interfaces plus the Gemini implementation. One Live session per audio source, used only for `inputAudioTranscription`, with reconnect via session resumption.
- `src/shared/`: pure, tested code (crop math, question detection, markdown export, types, model config).
- `src/renderer/`: React UI (`index.html` = panel, `snip.html` = snip overlay). Audio is captured at 16 kHz through `public/pcm-worklet.js` and sent to main over IPC.
- Model names are in `src/shared/config.ts` (`gemini-4-live`, `gemini-3.8-flash`, checked against the docs 2026-12-16) and can be overridden in Settings.

## Commands
`npm run dev` · `npm test` · `npm run typecheck` · `npm run build` · `npm run dist` (NSIS installer into `dist/`)

Self-test hooks (main process): `SPEAKY_USERDATA=<dir>` isolates the profile. `SPEAKY_SELFTEST=<png>` screenshots the window and quits. `SPEAKY_SELFTEST_PROBE=<prefix>` also checks loopback/mic capture and the display crop.

## Status (2026-12-17)
Built, typechecks, 37 tests pass, installer builds, packaged app launches. Never run end to end with a real Gemini key; multi-monitor and 125/150% scaling are covered only by unit tests.

## Environment notes
- Node is at `C:\Program Files\nodejs` (installed with winget). Git Bash may need `export PATH="/c/Program Files/nodejs:$PATH"`.
- npm 11 blocks install scripts: `npm install-scripts approve electron-winstaller protobufjs`.
- Design follows the Hallmark skill (`.claude/skills/hallmark`). Lint with `node .claude/skills/hallmark/scripts/sloplint.mjs src/renderer/src/styles.css --scope app`.
