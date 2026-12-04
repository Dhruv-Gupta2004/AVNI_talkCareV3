"""Short microphone recordings use the existing Groq account for transcription."""
import logging

from fastapi import APIRouter, HTTPException, Request
from groq import APIConnectionError, AuthenticationError, RateLimitError

from llm_service import client

router = APIRouter()
MAX_AUDIO_BYTES = 10 * 1024 * 1024
AUDIO_EXTENSIONS = {
    "audio/webm": "webm", "video/webm": "webm", "audio/ogg": "ogg",
    "audio/mp4": "mp4", "audio/x-m4a": "m4a", "audio/wav": "wav",
    "audio/x-wav": "wav", "audio/mpeg": "mp3",
}


@router.post("/transcribe")
async def transcribe(request: Request, language: str = "en"):
    if language not in {"en", "hi"}:
        raise HTTPException(400, "Choose English or Hindi for voice input.")
    content_type = request.headers.get("content-type", "").split(";")[0].strip().lower()
    if content_type not in AUDIO_EXTENSIONS:
        raise HTTPException(415, "This recording format is unsupported. Try another browser.")

    chunks = []
    size = 0
    async for chunk in request.stream():
        size += len(chunk)
        if size > MAX_AUDIO_BYTES:
            raise HTTPException(413, "The recording is too large. Please record a shorter message.")
        chunks.append(chunk)
    if size < 100:
        raise HTTPException(400, "The recording is empty or too short. Please try again.")

    try:
        result = await client.audio.transcriptions.create(
            file=(f"voice.{AUDIO_EXTENSIONS[content_type]}", b"".join(chunks), content_type),
            model="whisper-large-v3-turbo",
            language=language,
            response_format="json",
            temperature=0,
            timeout=45,
        )
        text = result.text.strip()
    except AuthenticationError as exc:
        raise HTTPException(502, "Voice transcription could not authenticate. Check the Groq API key and restart the backend.") from exc
    except RateLimitError as exc:
        raise HTTPException(429, "Voice transcription is busy. Please wait a moment and try again.") from exc
    except APIConnectionError as exc:
        raise HTTPException(502, "Could not reach voice transcription. Check the backend internet connection.") from exc
    except Exception as exc:
        logging.exception("Voice transcription failed")
        raise HTTPException(502, "Voice transcription failed. Please try again or type your message.") from exc
    if not text:
        raise HTTPException(422, "No speech was detected. Please speak closer to your microphone and try again.")
    return {"text": text}
