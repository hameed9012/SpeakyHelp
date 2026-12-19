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
- `src/main/providers/`: `LLMProvider` / `TranscriptionProvider` interfaces plus the Gemini implementation. One Live session per audio source, used only for `inputAudioTranscription`, with reconnect via session resumption. Live needs `httpOptions.apiVersion: 'v1beta'` (SDK 3.x defaults to v1, which 404s every Live handshake).
- `src/shared/`: pure, tested code (crop math, question detection, markdown export, types, model config).
- `src/renderer/`: React UI (`index.html` = panel, `snip.html` = snip overlay). Audio is captured at 16 kHz through `public/pcm-worklet.js` and sent to main over IPC.
- Model names are in `src/shared/config.ts` (`gemini-transcribe-live-1`, `gemini-3.5-flash-lite`; backups in `FALLBACK_TEXT_MODELS` race in when it is slow) and can be overridden in Settings.

## Commands
`npm run dev` · `npm test` · `npm run typecheck` · `npm run build` · `npm run dist` (NSIS installer into `dist/`)

Self-test hooks (main process): `SPEAKY_USERDATA=<dir>` isolates the profile. `SPEAKY_SELFTEST=<png>` screenshots the window and quits. `SPEAKY_SELFTEST_PROBE=<prefix>` also checks loopback/mic capture and the display crop.

## Status (2026-12-17)
Built, typechecks, 61 tests pass. Run end to end with a real key on 2026-12-17: live transcription (~1-2 s), Auto Mode answers start ~2.5 s after a question ends, hedged requests race a backup model after 0.8 s. Auto Mode silence is measured from transcription text, not audio volume (call noise used to block it), and a newer question never cancels an answer already streaming. UI (2026-12-19): two layouts. Idle = setup sheet (numbered settings steps) under the bar. Recording = see-through overlay (`LiveOverlay` in App.tsx): bar, ask box and feed bubbles, window height follows content via `win:fitHeight` (`win:layout` switches), gaps between bubbles pass clicks through (`data-solid` marks what takes the mouse). Also a floating command capsule (`CommandBar`, with `QuickMenu` for opacity, keep-on-top, click-through) over a "stage" sheet holding the one feed (`LiveView`) and a type-a-question box (`session:ask`, works without a session). Settings are numbered collapsible steps. Component CSS lives in `@layer components` so Tailwind utilities override it. Installed per-user via `npm run dist` + the NSIS installer. Per side, the ear/mic chips switch "send to AI" (`setAiHears`): lines get `offAi`, stay in the saved transcript and summary, never in answer prompts. The gear always opens `QuickMenu` (transparency, keep on top, click-through, all settings, quit); "All settings" is disabled during a call. The bar has shrink-to-pill (chevron, left) and a large-window toggle (`win:toggleLarge`, right). The pill (left-anchored) has expand, dot, Start/Stop, history, gear. AI options (Settings step 3): `autoStyle` (paragraphs/bullets), `answerLanguage` (prompt rule), `screenshotMode` (thinkingLevel HIGH vs MINIMAL; measured 6.8 s vs 3.7 s to first words), `skipNoise` (`src/shared/noise.ts`: no auto answer to fillers, fillers stripped from prompts, saved transcript untouched). Model fields are dropdowns filled from `models.list` (v1beta). Avast CyberCapture can block the fresh NSIS stub (spawn EPERM); then copy `dist/win-unpacked/resources/app.asar` over the installed one. Avast Web Shield re-signs HTTPS, hence the Windows CA store in main. Multi-monitor and 125/150% scaling are covered only by unit tests.

## Environment notes
- Requires Node 22.12+ (Electron 45 / Vite 8 / Vitest 5). Node 20 fails: Electron's binary can't download and Vitest crashes.
- Node is at `C:\Program Files\nodejs` (installed with winget). Git Bash may need `export PATH="/c/Program Files/nodejs:$PATH"`.
- npm 11 blocks install scripts: `npm install-scripts approve electron-winstaller protobufjs`.
- Design follows the Hallmark skill (`.claude/skills/hallmark`). Lint with `node .claude/skills/hallmark/scripts/sloplint.mjs src/renderer/src/styles.css --scope app`.
