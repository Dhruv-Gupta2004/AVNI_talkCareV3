# Avni frontend

React/Vite interface for the animated Avni companion. The main backend runs
on port 8000. See the root README for the complete Windows startup guide.

Start the backend in a separate PowerShell terminal from the project folder:

```powershell
cd backend
.\venv\Scripts\python.exe -X utf8 main.py
```

Then run the frontend command below from the `frontend` folder:

```powershell
npm.cmd run dev -- --configLoader runner --host 127.0.0.1 --port 5173 --strictPort
```

Open http://127.0.0.1:5173/. Start a typed conversation, choose Describe
yourself, or click Use microphone and then Stop & send. Microphone recordings
are transcribed by the live backend through Groq; restart the backend after
updating this code. Voice errors appear in the conversation panel.

The frontend preserves the SVG artwork and synchronizes its mouth shapes
to the Web Audio clock. It queues sentence audio, keeps a readable transcript,
sends recent conversation history, reconnects when the backend restarts,
and provides audio mute and recovery controls. Conversations stay in memory.

The default backend URL uses the page hostname on port 8000. Set
`VITE_WS_URL` to override it, for example `ws://127.0.0.1:8000/ws`.
The transcription HTTP URL is derived from that same address.

```powershell
npm.cmd test
npm.cmd run lint
npm.cmd run build -- --configLoader runner
```

To run the dependency-free browser checks, launch the frontend on port 5174:

```powershell
npm.cmd run dev -- --configLoader runner --host 127.0.0.1 --port 5174 --strictPort
```

In another terminal in `frontend`, run `npm.cmd run test:browser`. It uses
installed Chrome or Edge with deterministic speech/network fixtures and writes
desktop and mobile screenshots to ignored `test-results/`. These checks do not
verify your physical microphone, Windows privacy settings, or speaker volume.
