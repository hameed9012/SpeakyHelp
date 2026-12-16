# Build SpeakyHelp: a real-time AI interview copilot (desktop app)

You are building **SpeakyHelp**, a desktop app that listens to a live interview or call, transcribes it, suggests answers on demand, and reads coding problems from the screen. Build the whole thing end to end so it works when I run it. Work in milestones, run and test each one before moving on, and fix errors yourself instead of stopping to ask me.

## Hard rules (do not break these)
- The app window must be a **normal, capturable window**. Do NOT call `setContentProtection(true)`, `SetWindowDisplayAffinity`, or anything else that hides the window from screen sharing, screenshots or recording. Do not add any "stealth", "undetectable" or "hide from screen share" features. The window must show up in Zoom/Meet/Teams screen share like any other app.
- The UI must be an **original design**. Do not copy Locked In, Parakeet or any other product's layout, branding, icons, copy or assets.
- When I click **Start Interview**, show one short notice: "This session will be transcribed. Let the other participants know." with an OK button. Show it **only at session start**, never during an interview. No pop-ups, toasts or warnings of any kind while a session is running except real errors.
- Never hardcode the API key. Never log it.
- **Windows only.** Target Windows 10/11. Skip all macOS/Linux code paths.

## Design skills (use these)
Use these Claude Code skills while building the UI and the app: **Hallmark, Astryx, 12st dev, hairline**. If Hallmark isn't installed yet, install it first with `npx skills add nutlope/hallmark --skill hallmark --agent claude-code` (it's an anti-generic-AI-look design skill; it's built for web pages, so apply its typography, colour, spacing, motion and component-state rules to the overlay UI). Load each one before you start the UI work and follow its guidance throughout, so the app looks polished and professional, not like a default template. If any of these skills isn't installed or can't be found, tell me which one at the start instead of guessing what it does, and continue with the rest.

## Tech stack
- Electron + React + TypeScript, scaffolded with **electron-vite**. Tailwind CSS for styling.
- **Google Gemini** via the official `@google/genai` SDK for both transcription and answers (this is the testing backend).
- Before writing any Gemini or Electron audio-capture code, **look up the current docs** (use Context7 or the web) to confirm current model names, the Live API, and Electron's `desktopCapturer` / `setDisplayMediaRequestHandler` loopback-audio support. Do not rely on memory for model names. Put model names in one config file so I can change them.
- Wrap all AI calls behind a `providers/` interface (`TranscriptionProvider`, `LLMProvider`) so I can swap Gemini for Deepgram/OpenAI/Claude later without touching the UI.
- Package with **electron-builder** as a Windows NSIS installer.

## Features

### 1. Live transcription (the notetaker)
- Capture **two audio streams**: system audio (the other person, via Electron's Windows display-media loopback) and the microphone (me). Label them in the transcript as "Interviewer" and "Me".
- Use the **Gemini Live API** (WebSocket session via `@google/genai`) with input audio transcription enabled for real-time transcription. Resample audio to the format the Live API expects (check the docs, typically 16 kHz mono 16-bit PCM). Handle Live API session time limits by reconnecting/resuming automatically without losing transcript text. Show text as it arrives, with timestamps.
- Auto-scroll, with a "jump to latest" button if I scroll up.
- Audio device picker in settings for the mic.

### 2. Answers (Auto Mode is the default)
- **Auto Mode is ON by default.** Detect when the interviewer finishes a question (question words / question mark in the transcript + ~1.5s of silence on the interviewer stream) and immediately stream back an answer. Ignore small talk and filler that isn't a question. Don't re-answer the same question twice.
- In Auto Mode the output is a **complete, ready-to-say answer written in first person as me**: natural spoken sentences, no bullet points, no "you could mention...", no tips, no headings. It should sound like a real person talking, at a normal interview length (roughly 30–90 seconds spoken unless the question needs more).
- Answers are grounded in my context from settings: **resume/CV** (upload PDF or DOCX, or paste text; extract with `pdf-parse` / `mammoth`), **job description**, and **extra notes** (things about me not on the CV). Never invent jobs, degrees, companies or numbers that aren't in my context; if the question asks about something not covered, answer honestly and generally instead of making facts up.
- Keep conversation memory for the session so follow-up questions ("tell me more about that project") build on earlier answers.
- **Ctrl+Enter** (and an "Answer now" button) forces an answer to the latest question at any time.
- Auto Mode can be switched off in the top bar. With it off, answers only come from Ctrl+Enter. Optional style setting for manual mode: "Full answer" (default) or "Talking points".
- Show the answer in large, readable text built for reading aloud, with a font-size control. Newest answer on top, earlier ones collapsible below.

### 3. Screenshot analysis (coding problems)
- **Ctrl+Shift+U**: capture the full screen (the display the app is on), send the image to Gemini vision with a coding-interview prompt: restate the problem, approach, time/space complexity, clean solution code in my chosen language, then a short explanation I can say out loud.
- Language picker in settings (Python, JavaScript, Java, C++, etc.).
- Render code with syntax highlighting and a copy button.

### 4. Snip tool
- **Ctrl+Shift+S**: dim all screens with a transparent full-screen overlay window per display. I click and drag from one point to another to draw a rectangle (show the size while dragging), release to capture. Esc cancels.
- Crop the region accurately (handle display scaling/DPI and multiple monitors), then send it to Gemini the same way as feature 3, plus a free-text box where I can type a question about the snip.

### 5. Overlay UI
- A compact, always-on-top floating panel: rounded, dark translucent design, draggable from a top bar, resizable. Original design: pick your own clean look.
- Top bar: recording status dot + timer, start/stop session, snip button, screenshot button, settings, collapse.
- Body tabs: **Transcript** | **Answers** | **Screen**.
- Opacity slider and "collapse to small pill" mode.
- **Ctrl+Shift+Space** toggles the panel open/collapsed.
- All shortcuts are global (`globalShortcut`) and editable in settings. Show them in a "Shortcuts" section.

### 6. Sessions and history
- Each session saves locally (in `app.getPath('userData')`): full transcript, every AI suggestion, and screenshots, as JSON plus an exported **Markdown** file.
- History screen: list past sessions, open them, search the text, export to `.md` / `.txt`, delete.
- After a session ends, offer "Generate summary": key questions asked, how I answered, and what to improve.

### 7. Practice mode
- A mock interview mode where Gemini plays the interviewer for a role I enter, asks questions out loud (use the system's text-to-speech), transcribes my spoken answers, and gives feedback after each one.

### 8. Settings
- Gemini API key, stored encrypted with Electron `safeStorage`. A "Test key" button.
- Resume, job description, notes, answer style, coding language, mic device, shortcuts, theme, font size.
- First-run onboarding: enter API key, upload resume, show the consent notice, show shortcuts.

## Engineering requirements
- Keep the main and renderer processes cleanly separated. Use a typed `preload` bridge with `contextIsolation: true` and `nodeIntegration: false`.
- Stream AI responses token by token to the UI.
- Handle errors visibly: bad API key, no mic permission, rate limits, network loss (auto-retry the transcription stream).
- Write a `README.md` covering setup, `.env` / API key entry, `npm run dev`, building the installer, and known limitations.
- Add basic tests for the snip cropping math, question detection, and session save/load.

## Milestones (test each before moving on)
1. Scaffold the app, overlay window, settings with API key storage, global shortcuts.
2. Mic + system audio capture → live transcript on screen.
3. Auto Mode full first-person answers (default on), plus the manual Ctrl+Enter answer, using resume/job context.
4. Ctrl+Shift+U screenshot → coding answer.
5. Snip tool with accurate multi-monitor/DPI cropping.
6. Sessions, history, export, summary.
7. Practice mode.
8. Polish the UI, onboarding, error handling, README, Windows installer build.

## Make sure everything actually works
Don't mark anything done until you've verified it:
- `npm run dev` launches with no errors in the terminal or DevTools console. `npm run build` and the Windows installer build both succeed. TypeScript has zero errors and the tests pass.
- Test the Live API end to end with a real key: play a YouTube interview video through the speakers and confirm the "Interviewer" transcript appears live, Auto Mode detects the questions, and full first-person answers stream in.
- Test the mic stream separately and confirm it's labelled "Me".
- Test Ctrl+Shift+U and the snip tool on a LeetCode problem page, including on a second monitor and at 125%/150% Windows display scaling.
- Test every global shortcut, saving/reopening a session, export, and the summary.
- Test failure cases: wrong API key, mic unplugged, internet cut mid-session (it should reconnect and keep the transcript).
- Confirm the app window appears normally in a screen share/screenshot.

When you finish, give me a short report: what works, how to run it, and anything that needs my action (like Windows mic permissions).
