# AVNI — Animated Vector Neural Interface

<p align="center">
  <b>A real-time, voice-enabled animated companion powered by React, FastAPI, Groq, and Cartesia.</b>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white" alt="React">
  <img src="https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white" alt="FastAPI">
  <img src="https://img.shields.io/badge/Groq-LLM-F55036" alt="Groq">
  <img src="https://img.shields.io/badge/Cartesia-TTS-111111" alt="Cartesia">
  <img src="https://img.shields.io/badge/WebSocket-live-25A8E0" alt="WebSocket">
  <img src="https://img.shields.io/badge/license-MIT-green" alt="MIT License">
</p>

<p align="center">
  <a href="#quick-start">Quick Start</a> •
  <a href="#features">Features</a> •
  <a href="#how-it-works">How It Works</a> •
  <a href="#project-structure">Structure</a> •
  <a href="#testing">Testing</a> •
  <a href="#troubleshooting">Troubleshooting</a>
</p>

> AVNI is a local full-stack conversational character. Groq generates replies, Cartesia provides expressive speech and phoneme timing, and React synchronizes the SVG character's mouth, emotion, pose, and audio playback.

---

## Features

- **Natural text chat** — streaming responses with session-level conversation history.
- **Microphone conversations** — browser recording with Groq Whisper transcription.
- **English and Hindi voice** — select the recording language from the interface.
- **Animated expressions** — emotions and poses are selected for each response sentence.
- **Precise lip sync** — Cartesia phoneme timestamps drive SVG mouth shapes.
- **Low-latency pipeline** — sentences are sent for speech synthesis as they arrive.
- **Streaming status** — the UI displays thinking and speech-generation stages.
- **Connection recovery** — automatic reconnect, stalled-request detection, and reply cancellation.
- **Audio controls** — mute, unmute, browser audio unlock, and playback queue management.
- **Demo mode** — a prerecorded backend for UI and animation checks without API keys.
- **Regression coverage** — frontend, backend, browser, and system-verification checks.

## How It Works

```mermaid
flowchart LR
    U[User: text or microphone] --> F[React / Vite UI]
    F -->|WebSocket JSON| B[FastAPI backend]
    F -->|POST /transcribe| B
    B -->|Streaming chat| G[Groq LLM]
    G -->|JSONL sentences| B
    B -->|Text + emotion + pose| C[Cartesia TTS]
    C -->|PCM audio + phoneme timing| B
    B -->|Sentence payload / status / done| F
    F -->|AudioContext + character state| A[Animated AVNI]
```

1. The frontend sends text and recent conversation history over `/ws`.
2. Groq streams structured JSONL sentences.
3. AVNI validates each sentence's text, emotion, and pose.
4. Cartesia synthesizes audio and phoneme timestamps for each sentence.
5. FastAPI sends the complete sentence payload to the frontend.
6. React queues the audio and synchronizes it with the SVG character.

## Tech Stack

| Component | Technology |
| --- | --- |
| Frontend | React 19, Vite 7, JavaScript, CSS, inline SVG |
| Backend | Python, FastAPI, Uvicorn, WebSockets |
| Language model | Groq, `openai/gpt-oss-120b` |
| Transcription | Groq Whisper, `whisper-large-v3-turbo` |
| Speech | Cartesia `sonic-3`, 44.1 kHz raw PCM |
| Storage | Browser memory only — no database required |

## Quick Start

### Requirements

- Python 3.10+
- Node.js 20.19+ or 22.12+
- Internet access for live Groq and Cartesia services
- A modern browser for Web Audio and optional microphone access

### 1. Install dependencies

**Windows (PowerShell)**

```powershell
python -m venv backend\venv
.\backend\venv\Scripts\python.exe -m pip install -r backend\requirements.txt

cd frontend
npm.cmd ci
cd ..
```

**macOS / Linux**

```bash
python3 -m venv backend/venv
backend/venv/bin/python -m pip install -r backend/requirements.txt

cd frontend
npm ci
cd ..
```

Node 18 is not supported by Vite 7. Activation of the Python virtual environment is not required.

### 2. Configure API keys

Copy the example file once:

```powershell
Copy-Item backend\.env.example backend\.env
```

On macOS/Linux:

```bash
cp backend/.env.example backend/.env
```

Add valid credentials to `backend/.env`:

```dotenv
GROQ_API_KEY=your_groq_key
CARTESIA_API_KEY=your_cartesia_key

# Optional; AVNI uses a default Tessa voice when omitted.
CARTESIA_VOICE_ID=your_voice_id
```

Never commit `.env` or share API keys. Restart the backend after changing credentials.

### 3. Start the backend

**Windows**

```powershell
cd backend
.\venv\Scripts\python.exe -X utf8 main.py
```

**macOS / Linux**

```bash
cd backend
./venv/bin/python -X utf8 main.py
```

Open <http://127.0.0.1:8000/>. A healthy response is:

```json
{"status":"ok","message":"2D Character backend is running."}
```

### 4. Start the frontend

In a second terminal:

```powershell
cd frontend
npm.cmd run dev -- --configLoader runner --host 127.0.0.1 --port 5173 --strictPort
```

Or without Windows-specific commands:

```bash
cd frontend
npm run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

Open <http://127.0.0.1:5173/>.

### Try demo mode

From `backend`, the API-free prerecorded backend can be started with:

```powershell
.\venv\Scripts\python.exe -X utf8 main_dummy.py
```

Demo mode repeats saved audio and does not generate real answers or accept voice transcription. Stop one backend before starting another on port 8000.

## Using AVNI

1. Type a message and select **Send**.
2. Select **Use microphone**, allow permission, speak, then select **Stop & send**.
3. Choose English or Hindi before recorded transcription.
4. Use the sound control to mute or unmute.
5. Select **Enable audio** if the browser initially blocks playback.
6. Use **Cancel reply** or **New conversation** to stop an active response.

Recordings stop automatically after 45 seconds and are limited to 10 MB. Browser SpeechRecognition is a fallback; typed chat remains available if voice APIs are unsupported.

## API Protocol

### WebSocket input

```json
{
  "text": "What is machine learning?",
  "history": [
    {"role": "user", "content": "Hello"},
    {"role": "assistant", "content": "Hi! How can I help?"}
  ]
}
```

- `text`: maximum 4,000 characters.
- `history`: maximum 20 turns.
- History content: maximum 16,000 characters per turn.

### Sentence payload

```json
{
  "type": "sentence",
  "text": "Machine learning helps computers learn from examples.",
  "emotion": "neutral",
  "pose": "idle",
  "audio_base64": "...",
  "sample_rate": 44100,
  "phonemes": [
    {"phoneme": "M", "start": 0.0, "end": 0.08}
  ]
}
```

The backend also sends `status`, `done`, and `error` message types.

### Transcription endpoint

```text
POST /transcribe?language=en
```

Supported languages: `en` and `hi`. Supported recording types include WebM, OGG, MP4/M4A, WAV, and MP3.

## Project Structure

```text
AVNI_talkCareV3/
├── backend/
│   ├── main.py              # WebSocket server and HTTP health route
│   ├── speech_routes.py     # Groq microphone transcription
│   ├── llm_service.py       # Streaming Groq responses
│   ├── llm_prompts.py       # Personality, emotions, and poses
│   ├── tts_service.py       # Cartesia speech and phoneme timestamps
│   ├── main_dummy.py        # API-free demonstration backend
│   ├── main2.py             # Alternative prototype
│   └── tests/               # Backend regression tests
├── frontend/
│   ├── src/App.jsx          # Application layout
│   ├── src/chat/            # Chat and connection handling
│   ├── src/VoiceInput/      # Microphone and fallback recording
│   ├── src/Character/       # SVG character artwork
│   ├── src/renderer/        # Audio queue and lip-sync renderer
│   ├── src/websockets/      # WebSocket client
│   ├── tests/               # Frontend tests
│   └── scripts/check-ui.mjs # Browser smoke checks
├── scripts/                 # Launcher and verification helpers
├── verification/            # Reports, logs, and checkpoints
└── README.md
```

## Configuration

| Area | File |
| --- | --- |
| Character personality | `backend/llm_prompts.py` |
| Groq model/settings | `backend/llm_service.py` |
| Cartesia voice/emotions | `backend/tts_service.py` |
| SVG character | `frontend/src/Character/Character.jsx` |
| Mouth/viseme mapping | `frontend/src/renderer/viseme_map.js` |
| Audio synchronization | `frontend/src/renderer/Player.jsx` |
| Global styling | `frontend/src/index.css` |

Set `VITE_WS_URL` to override the WebSocket address, for example:

```dotenv
VITE_WS_URL=ws://127.0.0.1:8000/ws
```

## Testing

**Frontend**

```powershell
cd frontend
npm.cmd test
npm.cmd run lint
npm.cmd run build -- --configLoader runner
```

**Backend**

```powershell
cd backend
.\venv\Scripts\python.exe -m unittest discover -s tests -v
```

**Browser checks**

```powershell
# Terminal 1
cd frontend
npm.cmd run dev -- --configLoader runner --host 127.0.0.1 --port 5174 --strictPort

# Terminal 2
cd frontend
npm.cmd run test:browser
```

Set `AVNI_TEST_URL` to change the preview address or `AVNI_BROWSER` to choose the browser executable.

**Full audit**

```powershell
.\backend\venv\Scripts\python.exe -X utf8 scripts/verify_system.py --checks
```

## Troubleshooting

| Problem | Solution |
| --- | --- |
| Backend cannot connect to Groq or Cartesia | Verify both keys in `backend/.env`, then restart `main.py`. |
| Frontend reports disconnected | Start the backend and open <http://127.0.0.1:8000/>. Refresh the frontend with `Ctrl+F5`. |
| Microphone denied | Allow microphone access in browser settings and Windows privacy settings. |
| Audio blocked | Click **Enable audio**, interact with the page, and check the mute control. |
| Reply stalls | Select **Cancel reply** or **New conversation**, then retry the request. |
| Port 8000/5173 is busy | Stop the existing server before starting another process on that port. |
| `npm.ps1` is blocked | Use `npm.cmd` in PowerShell. |

AVNI enforces a 15-second AI stage, 15-second speech stage, and 60-second complete reply limit. The UI also replaces a stalled connection after 25 seconds without resending the cancelled request.

## Security and Scope

- Keep API keys out of Git, logs, and screenshots.
- CORS currently allows all origins for local development; restrict it before production deployment.
- Conversation history is kept only in browser memory and cleared on refresh or **New conversation**.
- Voice recordings are sent to Groq for transcription and are not saved to disk by the app.
- The prototype has no database or persistent per-user memory and does not include production authentication or rate limiting.

## Contributing

1. Fork the repository and create a focused branch.
2. Keep API keys and generated screenshots out of commits.
3. Run frontend tests, lint, build, backend tests, and browser checks.
4. Describe UI and provider behavior in the pull request.

## License

MIT License — use and modify this project freely.

## References

- [React](https://react.dev/) — frontend UI
- [Vite](https://vite.dev/) — development and build tooling
- [FastAPI](https://fastapi.tiangolo.com/) — backend framework
- [Groq](https://console.groq.com/) — Groq and Whisper services
- [Cartesia](https://cartesia.ai/) — expressive TTS and phoneme timing

---

<p align="center">Built to make digital conversations feel a little more human.</p>
