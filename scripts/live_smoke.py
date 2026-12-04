"""Live local-server audit using only generic prompts and newly generated audio."""
import argparse
import array
import asyncio
import base64
import io
import json
import math
import sys
import urllib.request
import wave
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "backend"))

import websockets
from tts_service import synthesize_sentence
from verify_system import record


async def conversation(url, text, history=None, recover_bad_message=False):
    endpoint = url.replace("http://", "ws://").replace("https://", "wss://").rstrip("/") + "/ws"
    async with websockets.connect(endpoint, max_size=16 * 1024 * 1024) as socket:
        if recover_bad_message:
            await socket.send("null")
            error = json.loads(await asyncio.wait_for(socket.recv(), 10))
            assert error["type"] == "error"
        await socket.send(json.dumps({"text": text, "history": history or []}))
        spoken = []
        audio_bytes = 0
        phonemes = 0
        while True:
            packet = json.loads(await asyncio.wait_for(socket.recv(), 75))
            if packet["type"] == "error":
                raise RuntimeError(packet.get("message"))
            if packet["type"] == "done":
                break
            if packet["type"] == "status":
                continue
            assert packet["type"] == "sentence"
            samples = array.array("f", base64.b64decode(packet["audio_base64"]))
            assert samples and all(math.isfinite(value) for value in samples)
            assert packet["sample_rate"] > 0
            audio_bytes += len(samples) * 4
            phonemes += len(packet["phonemes"])
            spoken.append(packet["text"])
        assert spoken and audio_bytes and phonemes
        return {"text": " ".join(spoken), "sentences": len(spoken), "audio_bytes": audio_bytes, "phonemes": phonemes}


def transcribe(url):
    # This phrase is created solely for this test. No local user recordings or
    # pre-existing project audio are read or uploaded.
    speech = synthesize_sentence({"text": "Hello Avni, please say hello back.", "emotion": "neutral", "pose": "idle"})
    floats = array.array("f", base64.b64decode(speech["audio_base64"]))
    pcm = array.array("h", (int(max(-1, min(1, value)) * 32767) for value in floats))
    audio = io.BytesIO()
    with wave.open(audio, "wb") as recording:
        recording.setnchannels(1)
        recording.setsampwidth(2)
        recording.setframerate(speech["sample_rate"])
        recording.writeframes(pcm.tobytes())
    request = urllib.request.Request(url.rstrip("/") + "/transcribe?language=en", data=audio.getvalue(), headers={"Content-Type": "audio/wav"}, method="POST")
    with urllib.request.urlopen(request, timeout=60) as response:
        result = json.load(response)
    assert "hello" in result["text"].lower()
    return result["text"]


async def main(url):
    with urllib.request.urlopen(url, timeout=5) as response:
        assert json.load(response)["status"] == "ok"
    introduction = await conversation(url, "Introduce yourself as Avni. Explain what your name stands for and what I can do with you, in three short conversational sentences.", recover_bad_message=True)
    assert "avni" in introduction["text"].lower()
    print("Introduction, typed chat, audio, lip-sync, and invalid-message recovery: passed")
    record("live_introduction", "passed", introduction)

    memory = await conversation(url, "What is my favorite color? Use its exact name in one short sentence.", [
        {"role": "user", "content": "My favorite color is cobalt."},
        {"role": "assistant", "content": "Your favorite color is cobalt."},
    ])
    assert "cobalt" in memory["text"].lower()
    print("Live conversation history: passed")
    record("live_memory", "passed", memory)

    transcript = transcribe(url)
    response = await conversation(url, "Reply in one short sentence to this transcribed message: " + transcript)
    record("live_voice_pipeline", "passed", {"source": "newly synthesized generic test greeting", "transcript": transcript, "reply": response})
    print("Live transcription -> chat -> speech -> phoneme timestamps: passed")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--url", default="http://127.0.0.1:8000/")
    arguments = parser.parse_args()
    try:
        asyncio.run(main(arguments.url))
    except Exception as error:
        record("live_checks", "failed", str(error))
        raise
    record("live_checks", "passed", "Generic prompts and newly generated speech only; physical microphone and speakers remain a manual check.")
