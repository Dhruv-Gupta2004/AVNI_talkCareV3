#  AVNI: Animated Vector Neural Interface

## Windows startup guide (verified in this folder)

This is a local web application: React/Vite on port 5173 and FastAPI on
port 8000. No database, Docker container, GPU, or local AI model is required.
Live replies require internet access and working Groq and Cartesia accounts.

### 1. Open the project

Open two PowerShell terminals. In each terminal, run:

```powershell
cd "C:\Users\dhrub\Desktop\All project\AVNI_talkCareV3"
```

Python 3.13.12 and Node.js 24.11.1 were found on this machine. The existing
`backend\venv` works and frontend dependencies are installed. You can skip
step 2 on this machine unless dependencies need reinstalling.

### 2. Install dependencies (first setup only)

Use Python 3.10+ and a Node version supported by Vite 7. The installed
Node 24.11.1 successfully built this project. Node 18 is not supported by
this project's Vite version.

```powershell
# Only create the environment if backend\venv does not already exist:
python -m venv backend\venv
.\backend\venv\Scripts\python.exe -m pip install -r .\backend\requirements.txt
cd frontend
npm.cmd ci
cd ..
```

The backend commands use its Python executable directly, so PowerShell
activation and execution-policy changes are unnecessary. Use `npm.cmd` if
PowerShell blocks `npm.ps1`. Run npm commands inside `frontend`, since the
project root has no package.json.

### 3. Configure live API access

Edit `backend\.env` locally. If it does not exist, copy `backend\.env.example`
to `backend\.env` first. Do not overwrite an existing .env with the example.

```dotenv
GROQ_API_KEY=your_valid_groq_key
CARTESIA_API_KEY=your_valid_cartesia_key
```

`CARTESIA_VOICE_ID` is optional; the code supplies a default voice.
After replacing the Groq key, live verification passed: Groq generated a
reply, Cartesia generated audio and phoneme timestamps, and the backend
WebSocket delivered a sentence payload followed by the completion signal.
Never paste keys into chat or commit them. Restart the backend after editing .env.

### 4. Start the backend (terminal 1)

From the project folder, run the short backend command:

```powershell
cd backend
.\venv\Scripts\python.exe -X utf8 main.py
```

If your terminal is already inside `backend`, run only the second line.
`main.py` starts Uvicorn on port 8000 with automatic reload.

Keep the terminal open. Visit <http://127.0.0.1:8000/> and confirm the
response contains `"status":"ok"`. This confirms the server is running;
it does not validate the API keys.

For a prerecorded demonstration without API access, use this command
instead of the live backend command:

```powershell
.\venv\Scripts\python.exe -X utf8 main_dummy.py
```

Run the demo command from the `backend` folder as well.

Demo mode plays the same saved introduction for every submitted message.
It tests audio and animation, but does not generate answers.
Only one backend can occupy port 8000 at a time.

### 5. Start the frontend (terminal 2)

Use a separate terminal opened in the project folder:

```powershell
cd frontend
npm.cmd run dev -- --configLoader runner --host 127.0.0.1 --port 5173 --strictPort
```

The runner config loader worked in the restricted environment used for this
inspection, where the default config loader encountered a parent-directory
access error. Open <http://127.0.0.1:5173/> and keep both terminals open.

### 6. Try the application and stop it

Type `Hello` and click Send. Allow audio playback if the browser requests it.
For voice input, click **Use microphone**, allow microphone access, speak,
then click **Stop & send**. Avni transcribes the recording and replies with
speech and animation. Choose English or Hindi in the language selector.
The standard path uses the browser's microphone recorder and Groq Whisper
through the new `POST /transcribe` backend route. Recordings are sent to Groq
for transcription using your existing key; they are not saved to disk by the app.
Clips stop automatically after 45 seconds. Browser SpeechRecognition is a
fallback when recording is unavailable. Typed chat remains available if neither
microphone API is supported.

**After this UI/voice update, stop and restart the live backend** using step 4
so it loads the transcription route. Then refresh the frontend with Ctrl+F5.
No new dependency installation is needed for this update. Use `main.py` for
microphone transcription; the prerecorded demo backend has no transcription route.
If access is denied, allow the microphone in the browser's site settings and
Windows Settings > Privacy & security > Microphone, then retry. If Avni's audio
is blocked, click **Enable audio**. Use the sound control to mute or unmute.

Press Ctrl+C in each terminal to stop the application. To restart, rerun
`.\venv\Scripts\python.exe -X utf8 main.py` in the backend terminal and the
`npm.cmd run dev` command with its flags from step 5 in the frontend terminal.
If a port is occupied, stop the previous server first.
If the frontend reports a disconnected backend, start the backend; it reconnects
automatically. An interrupted request must be sent again.

### Folder and file map

| Location | Purpose |
| --- | --- |
| `backend/main.py` | Main live backend: health check and `/ws` chat pipeline. |
| `backend/speech_routes.py` | Recorded audio transcription through Groq Whisper, with format and size checks. |
| `backend/llm_service.py` | Streams JSON sentences from Groq; current model is `openai/gpt-oss-120b`. |
| `backend/tts_service.py` | Cartesia `sonic-3` audio generation and phoneme timing. |
| `backend/llm_prompts.py` | Character instructions, emotions, and poses. |
| `backend/main_dummy.py` | Prerecorded demo backend; no API keys needed. |
| `backend/main2.py` | Alternative logging prototype; not the recommended entry point. |
| `backend/ProjectDetail.json`, `backend/data.json` | Saved speech/audio/phoneme payloads, not database files. |
| `backend/.env`, `.env.example`, `requirements.txt` | Local secrets, safe example, and backend dependencies. |
| `backend/venv`, `backend/__pycache__` | Installed Python packages and generated Python cache. |
| `frontend/src/App.jsx`, `main.jsx`, `ChatStore.jsx` | Application layout, entry point, and context. |
| `frontend/src/chat`, `websockets` | Message input, server response handling, WebSocket client. |
| `frontend/src/VoiceInput` | Microphone recording, transcription upload, and browser speech-recognition fallback. |
| `frontend/src/components` | Shared interface icons. |
| `frontend/src/renderer` | Audio queue, phoneme timing, and mouth-shape mappings. |
| `frontend/src/Character` | Inline SVG character artwork and its CSS. |
| `frontend/src/index.css`, `assets`, `public`, `index.html` | Global styles, starter assets, and HTML entry point. |
| `frontend/package.json`, `package-lock.json` | Frontend scripts and dependency lock. |
| `frontend/vite.config.js`, `eslint.config.js` | Development/build and lint configuration. |
| `frontend/node_modules`, `frontend/dist` | Installed packages and generated production build. |
| `frontend/tests`, `backend/tests` | Voice, audio, connection, and transcription regression checks. |
| `frontend/scripts/check-ui.mjs`, `frontend/test-results` | Local browser smoke checks and ignored screenshots. |
| `.git`, `.gitignore`, `.gitattributes` | Version history, ignored files, and line-ending rules. |
| `.vscode`, `.editorconfig` | Editor settings and formatting rules. |
| Root `package-lock.json` | Empty legacy lockfile; does not provide root npm scripts. |

### Recovering a stalled reply

An open connection does not prove an AI/speech request is progressing. The
interface now shows the current AI or speech stage and offers **Cancel reply**.
**New conversation** can also cancel an in-progress reply. If no response or
stage progress arrives for 25 seconds, the frontend unlocks the controls and
replaces the connection automatically. It does not resend the cancelled request.
Provider requests have short network timeouts and no automatic SDK retries;
backend AI and speech stages have 15-second limits and the complete reply has
a 60-second limit. Provider streams are closed after use or cancellation.

If an older browser tab is still stuck after an update, refresh with **Ctrl+F5**.
Runtime logs are saved in `.runtime/` when using the launcher. The live-browser
check `node scripts/check-live-ui.mjs` (from `frontend`) tests the actual running
app on port 5173, including two real replies and complete queued audio playback.
It uses external AI/TTS services with generic prompts. The regular browser
regression test uses fixtures, including intentional stalls and recovery.

### Known prototype limitations

Conversation history is kept in browser memory for the current session and
the last 20 completed history messages are sent with each new request. New
conversation clears it. Describe yourself sends a natural introduction request
that works with the main live backend. Refreshing the page clears the conversation.
Automatic reconnection does not resend messages, to avoid duplicate replies.
Live transcription was tested using a newly synthesized generic greeting,
followed by a generated spoken answer. Browser voice flows were tested with
fixtures; your physical microphone and speaker permissions need checking in step 6.

### Regression checks

For the full saved audit from the project root, run:

```powershell
.\backend\venv\Scripts\python.exe -X utf8 scripts/verify_system.py --checks
```

Step results are saved in `verification/report.json`; command output is in
`verification/logs/`. Source checkpoints are saved as local ZIP files in
`verification/checkpoints/`, with SHA-256 manifests and API keys excluded.
These archives do not change Git history or overwrite the working files.

To start both servers in the background with runtime logs:

```powershell
.\scripts\start-system.ps1
```

To stop the servers started by that launcher:

```powershell
.\scripts\start-system.ps1 -Stop
```

The launcher stores process identities in `.runtime/servers.json` and checks
their start times before stopping them. It refuses to take over occupied ports.
The two-terminal startup commands above remain available. Stop existing
terminal servers before switching to the launcher.

From `frontend`, run `npm.cmd test`, `npm.cmd run lint`, and
`npm.cmd run build -- --configLoader runner`. From `backend`, run
`.\venv\Scripts\python.exe -m unittest discover -s tests -v`.
For browser checks, start a frontend server on port 5174 and run
`npm.cmd run test:browser` from another frontend terminal. This uses installed
Chrome or Edge and simulated speech/network responses without API charges.
Set `AVNI_TEST_URL` to override the preview address or `AVNI_BROWSER` to choose
the browser executable. Screenshots are written to ignored `frontend/test-results`.

The original project overview follows. Where setup details differ, use this
Windows guide and the actual source files.

> A real-time animated AI character that listens, thinks, and speaks with natural emotions and gestures.

![Status](https://img.shields.io/badge/status-stable-green) ![License](https://img.shields.io/badge/license-MIT-blue)

## ✨ Features

- **Live Character Animation** – Watch a 2D animated character respond in real-time with realistic lip-sync
- **AI-Powered Responses** – Leverages Groq's Llama LLM for intelligent, contextual conversations
- **Emotional Expression** – Character conveys emotions (neutral, happy, sad, etc.) through voice and pose
- **Natural Speech** – Cartesia TTS generates expressive, high-quality audio with precise phoneme timing
- **Streaming Pipeline** – No lag: LLM generates → TTS synthesizes → frontend renders, all in parallel
- **Voice Input** – Chat with the character using your microphone
- **Conversation Memory** – Multi-turn dialogue with full conversation history

## 🏗️ Architecture

AVNI follows a **streaming pipeline architecture** for minimal latency:

```
┌─────────────────┐
│   React/Vite    │ (Frontend - Animation & UI)
│   Web App       │
└────────┬────────┘
         │ WebSocket
         │ (persistent two-way channel)
         ▼
┌─────────────────────────────────┐
│   FastAPI WebSocket Server      │ (Backend Orchestrator)
│       (main.py)                  │
└────────┬────────────────────────┘
         │
    ┌────┴───┬──────────────┐
    ▼        ▼              ▼
  ┌───────┐ ┌────────┐ ┌──────────┐
  │ Groq  │ │Cartesia│ │ Frontend │
  │ Llama │ │   TTS  │ │ Renderer │
  │  LLM  │ │        │ │          │
  └───────┘ └────────┘ └──────────┘
```

### Why WebSocket?
- **HTTP**: One request → one response → close connection
- **WebSocket**: Persistent connection where the server can push data to the client anytime

This is crucial because we stream multiple sentence payloads as they become ready, without the frontend knowing how many are coming.

### Pipeline Flow
While the frontend **plays sentence 1**, the backend is already:
1. Generating sentence 2 in the LLM
2. Running TTS on sentence 3
3. All stages run in parallel → feels instant and alive

## 🚀 Quick Start

After completing the first-time setup above, open two PowerShell terminals
in the project folder.

**Terminal 1 — backend:**

```powershell
cd backend
.\venv\Scripts\python.exe -X utf8 main.py
```

**Terminal 2 — frontend:**

```powershell
cd frontend
npm.cmd run dev -- --configLoader runner --host 127.0.0.1 --port 5173 --strictPort
```

Open <http://127.0.0.1:5173/>. Backend health is available at
<http://127.0.0.1:8000/>. Keep both terminals open; Ctrl+C stops each server.

## 📁 Project Structure

```
talkCharv3/
├── backend/
│   ├── main.py                 # WebSocket server orchestration
│   ├── llm_service.py          # Groq Llama integration (streaming)
│   ├── tts_service.py          # Cartesia TTS integration
│   ├── llm_prompts.py          # Character personality & config
│   ├── ProjectDetail.json      # Reserved for future extensibility
│   └── .env                    # API keys (create this)
│
├── frontend/
│   ├── src/
│   │   ├── App.jsx             # Main app component
│   │   ├── chat/Chat.jsx       # Chat input & message handling
│   │   ├── Character/
│   │   │   └── Character.jsx   # 2D character renderer
│   │   ├── renderer/
│   │   │   ├── Player.jsx      # Animation player & phoneme sync
│   │   │   └── viseme_map.js   # Phoneme↔viseme (mouth shape) mapping
│   │   ├── VoiceInput/
│   │   │   └── VoiceInput.jsx  # Microphone capture
│   │   └── websockets/
│   │       └── websocket.js    # WebSocket client
│   ├── package.json
│   ├── vite.config.js
│   └── index.html
│
└── README.md
```

## 🔌 Communication Protocol

### Frontend → Backend (WebSocket Message)

**Simple message** (no history):
```json
{
  "text": "What is machine learning?"
}
```

**With conversation history**:
```json
{
  "text": "Tell me more about that",
  "history": [
    {"role": "user", "content": "What is machine learning?"},
    {"role": "assistant", "content": "Machine learning is..."}
  ]
}
```

### Backend → Frontend (WebSocket Message)

**For each sentence**:
```json
{
  "type": "sentence",
  "text": "Machine learning is a subset of AI.",
  "emotion": "neutral",
  "pose": "idle",
  "audio_base64": "...",
  "sample_rate": 44100,
  "phonemes": [
    {"phoneme": "M", "start": 0.0, "end": 0.08},
    {"phoneme": "AH", "start": 0.08, "end": 0.15},
    ...
  ]
}
```

**When done**:
```json
{
  "type": "done"
}
```

**On error**:
```json
{
  "type": "error",
  "message": "Something went wrong: ..."
}
```

## ⚙️ Configuration

### Character Personality
Edit `backend/llm_prompts.py` to customize:
- Character name and personality
- Available emotions
- Available poses
- System prompt (character instructions)

Example emotions: `neutral`, `happy`, `sad`, `surprised`, `angry`
Example poses: `idle`, `wave`, `sit`, `stand`

### Animation Customization
- **Character visual**: Edit `frontend/src/Character/Character.jsx`
- **Mouth shapes (visemes)**: Update `frontend/src/renderer/viseme_map.js`
- **Animation timing**: Adjust in `frontend/src/renderer/Player.jsx`

## 🔧 How It Works (Technical Deep Dive)

### 1. LLM Streaming (llm_service.py)
- Sends user message to Groq's Llama model
- Receives response **token-by-token** (not waiting for full response)
- Parses JSONL format: each line is `{"text": "...", "emotion": "...", "pose": "..."}`
- Validates and fixes common LLM formatting errors
- Yields sentences one at a time as they become complete

### 2. TTS Processing (tts_service.py)
- Takes each sentence dict from LLM
- Maps our emotion names → Cartesia's emotion values ＋ speed ratios
- Builds SSML-like transcript with emotion/speed tags
- Calls Cartesia's streaming API with `add_phoneme_timestamps=True`
- Collects audio chunks and phoneme events
- Converts audio to base64 and packages with metadata

### 3. WebSocket Orchestration (main.py)
- Accepts WebSocket connection from frontend
- Runs LLM and TTS stages **concurrently** using `asyncio`:
  - LLM is async (doesn't block)
  - TTS is blocking → runs in `ThreadPoolExecutor` background thread
- Sends final payload to frontend as soon as each sentence is ready
- Maintains connection throughout conversation

### 4. Frontend Rendering (React)
- Receives sentence payloads from WebSocket
- Triggers character animation
- Maps phonemes to visemes (mouth shapes)
- Plays audio while syncing lip movement
- Displays emotion and pose transitions

## 🎮 Usage Examples

### Chat Mode
```
User: "Hello! What's your name?"
Character: [Animated speaking response with emotions]

User: "Can you explain quantum computing?"
Character: [Detailed explanation with natural expressions]
```

### Voice Input
Click the microphone icon and speak naturally. Your voice is transcribed and sent to the character.

### Multi-turn Conversation
The character remembers previous messages in the conversation and can reference them.

## 📊 Performance Considerations

- **Latency**: First sentence typically appears in **300-500ms**
- **Throughput**: Handles **concurrent users** (limited by API rate limits)
- **Audio Quality**: 44100 Hz PCM f32le (high quality, ~200KB per 10 seconds)
- **Animation**: 60 FPS smooth rendering on modern browsers

## 🛠️ Troubleshooting

### Backend issues:
- **"GROQ_API_KEY is missing"**: Create `.env` file with your API key
- **"CARTESIA_API_KEY is missing"**: Add Cartesia key to `.env`
- **WebSocket connection refused**: Check backend is running on `localhost:8000`

### Frontend issues:
- **WebSocket connection failed**: Ensure CORS is enabled (it is by default)
- **No character animation**: Check browser console for JavaScript errors
- **Audio not playing**: Check browser audio permissions

### Common fixes:

Stop the backend with Ctrl+C, then restart it from the `backend` folder:

```powershell
.\venv\Scripts\python.exe -X utf8 main.py
```

Refresh the browser with Ctrl+F5. If dependencies need reinstalling, follow
step 2 of the Windows startup guide. Check API keys locally in `backend/.env`.

## 🔐 Security Notes

- **CORS**: Currently allows all origins. **For production**, replace `"*"` with your frontend URL in `main.py`
- **API Keys**: Never commit `.env` files. Keep them local only
- **Input validation**: All user inputs are sanitized before reaching the LLM

## 🚀 Deployment

### Backend (example: Railway or Heroku)
```bash
# In backend directory
pip freeze > requirements.txt
# Push to your platform with .env secrets configured
```

### Frontend (example: Vercel or Netlify)
```bash
cd frontend
npm run build
# Deploy the dist/ folder
```

**Important**: Update the frontend's WebSocket URL from `localhost:8000` to your production backend URL.

## 🤝 Contributing

This is a prototype project. Improvements welcome! Some ideas:
- [ ] Multi-character support
- [ ] Gesture recognition (wave hand to make character wave back)
- [ ] Background music/environmental audio
- [ ] 3D character models (Three.js integration)
- [ ] Language support beyond English

## 📝 License

MIT License – Feel free to use and modify!

## 🎯 Future Roadmap

- **v4**: 3D character models with rig-based animation
- **v5**: Real-time dialogue (voice input → live response without typing)
- **v6**: Multi-language support with auto-translation
- **v7**: Character customization (appearance, voice, personality)

## 📚 References

- [FastAPI Documentation](https://fastapi.tiangolo.com/)
- [Groq API](https://console.groq.com)
- [Cartesia TTS](https://cartesia.ai/)
- [React Documentation](https://react.dev)
- [WebSocket Protocol](https://www.rfc-editor.org/rfc/rfc6455)

---

**Made with ❤️ as an experiment in AI-powered interactive characters**

Questions? Check out the inline code comments in `backend/main.py` – it's extensively documented!
