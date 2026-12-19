# SpeakyHelp

A Windows desktop interview copilot. It listens to a live interview or call, transcribes both sides, writes ready-to-say answers in your voice, and solves coding problems from your screen.

Built with Electron, React, TypeScript, Tailwind CSS and Google Gemini (`@google/genai`).

## What it does

| Feature | How |
| --- | --- |
| Command bar + one live feed | Every control sits in one floating bar across the top of the screen (quick settings: opacity, keep on top, click-through, text size). Below it, the conversation, your answers and screenshot solutions appear in a single feed, in order, with a box to type a question at any time. A new answer is held in view while you read it out, so your own speech doesn't push it away. |
| Live transcript | System audio (the other person) and your mic are captured as two streams, each sent to its own Gemini Live API session with input transcription. Labelled **Interviewer** and **Me**, with timestamps. |
| Auto Mode (on by default) | When the interviewer finishes a question (question words or `?`, then about 1 s with no new words from them), a short spoken-style answer (usually 20 to 40 seconds to say) streams in, in your voice. It uses your resume and what you have already said out loud in the interview, and stays consistent with it. Small talk and repeats are skipped. |
| Answer now | `Ctrl+Enter` or the button answers the latest question at any time. Manual answers can be "Full answer" or "Talking points" (Settings). |
| Screenshot solve | `Ctrl+Shift+U` captures the display the app is on and sends it to Gemini vision: problem, approach, complexity, code in your language, and a short spoken explanation. |
| Snip | `Ctrl+Shift+S` dims every monitor. Drag a rectangle (size shown in pixels), release, optionally type a question, press Enter. Esc cancels. |
| Overlay | Always-on-top, draggable, resizable panel with opacity control and a small "pill" mode (`Ctrl+Shift+Space`). |
| History | Every session is saved as JSON + Markdown with screenshots. Search, open, export `.md`/`.txt`, delete, and generate a summary. |
| Practice | Gemini plays the interviewer for a role you enter, asks questions out loud (Windows text-to-speech), transcribes your answer and gives feedback. |

The SpeakyHelp window is a normal window. It appears in screen shares, screenshots and recordings like any other app.

## Setup

Requirements: Windows 10 or 11, Node.js 22.12+ (`winget install OpenJS.NodeJS.LTS`; Electron 45, Vite 8 and Vitest 5 do not run on Node 20), a Gemini API key from https://aistudio.google.com/apikey.

```powershell
npm install
```

If npm 11 reports blocked install scripts, approve them once:

```powershell
npm install-scripts approve electron-winstaller protobufjs
```

### API key

Either way works:

1. **In the app (recommended).** First launch shows onboarding. Paste the key, it is tested, then stored encrypted with Electron `safeStorage` (Windows DPAPI) in `%APPDATA%\speakyhelp\gemini.key`. You can change, test or remove it in Settings.
2. **`.env` for development.** Copy `.env.example` to `.env` and set `GEMINI_API_KEY=...`. It is used only when no key has been saved in the app. The key is never logged.

## Run

```powershell
npm run dev
```

Other scripts:

| Command | What it does |
| --- | --- |
| `npm run dev` | Dev mode with hot reload |
| `npm run build` | Type-check and build into `out/` |
| `npm test` | Unit tests (snip crop math, question detection, session save/load, export) |
| `npm run typecheck` | TypeScript only |
| `npm run dist` | Build the Windows NSIS installer into `dist/` |

## Build the installer

```powershell
npm run dist
```

Produces `dist\SpeakyHelp Setup 1.0.0.exe`. The installer is unsigned, so Windows SmartScreen will warn on first run: choose **More info → Run anyway**.

## Shortcuts (global, editable in Settings)

| Shortcut | Action |
| --- | --- |
| `Ctrl+Shift+Space` | Show / collapse the panel |
| `Ctrl+Enter` | Answer now (registered only while a session is running, so it doesn't block other apps) |
| `Ctrl+Shift+U` | Screenshot and solve |
| `Ctrl+Shift+S` | Snip a region |

## Models

Model names live in [`src/shared/config.ts`](src/shared/config.ts) and can be changed at runtime in **Settings → Advanced**:

- Live transcription: `gemini-transcribe-live-1` (dedicated transcription model on the `v1beta` Live API, about 1 s to first text). `gemini-4-live` also works but is much slower.
- Answers: `gemini-3.5-flash-lite` (about 0.6 s to first words)
- Screenshots: `gemini-3.5-flash-lite`

If the chosen model is slow or overloaded, the app starts a backup model (`gemini-3.5-flash-lite`, then `gemini-3.1-flash-lite`) after 0.8 s and uses whichever answers first, so an overloaded model doesn't stop an answer mid-interview.

## Project layout

```
src/
  main/                 Electron main process
    index.ts            windows, IPC, global shortcuts, loopback audio handler
    settings.ts         settings JSON + encrypted API key
    sessionStore.ts     sessions on disk (JSON, Markdown, screenshots)
    providers/          AI backends behind interfaces
      types.ts          LLMProvider, TranscriptionProvider
      gemini.ts         Gemini implementation (Live API + streaming text/vision)
    services/
      sessionController.ts  transcript building, Auto Mode, answers, summary, practice
      capture.ts        multi-monitor capture and the snip overlay windows
      prompts.ts        all prompts
      resume.ts         PDF / DOCX text extraction
  preload/index.ts      typed contextBridge API (contextIsolation on, nodeIntegration off)
  shared/               pure code used by both sides (and tested)
  renderer/             React UI (index.html = panel, snip.html = snip overlay)
tests/                  Vitest tests
```

To swap Gemini for another provider (Deepgram, OpenAI, Claude), implement `LLMProvider` / `TranscriptionProvider` in `src/main/providers/` and change the two constructors at the top of `src/main/index.ts`. The UI does not change.

## Where data lives

`%APPDATA%\speakyhelp\`:

- `settings.json`: settings, resume text, job description, notes
- `gemini.key`: the API key, DPAPI-encrypted
- `sessions\<id>\session.json`, `session.md`, `screenshots\*.png`

## Windows permissions you may need

- **Microphone:** Settings → Privacy & security → Microphone → turn on "Let desktop apps access your microphone".
- **System audio** needs no permission. It captures whatever plays through your default output device.

## Known limitations

- **Use headphones.** Without them your mic also hears the interviewer, so their words can appear twice (once as Me).
- System audio is everything your PC plays: notification sounds and other apps' audio are transcribed too.
- The Live API is used only for transcription, and only exists on the `v1beta` API version (the app sets this). With `gemini-transcribe-live-1` the app shows partial text while someone is talking. If you switch to a general Live model such as `gemini-4-live`, it also makes a small spoken reply each turn that the app discards, which costs a few tokens.
- Gemini Live connections last about 10 minutes. The app reconnects automatically using session resumption. Audio from the few hundred milliseconds of a reconnect is buffered and resent, and transcript text already shown is never lost.
- Question detection is heuristic. If Auto Mode misses a question, press `Ctrl+Enter`.
- Scanned (image-only) PDF resumes have no text. Paste the text instead.
- Snip overlays on monitors with different scaling use each display's own scale factor. Very unusual layouts (rotated displays) were not tested.
- The installer is not code-signed.
