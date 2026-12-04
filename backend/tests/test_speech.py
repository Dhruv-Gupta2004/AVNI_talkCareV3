import unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

from fastapi import FastAPI
from fastapi.testclient import TestClient
import speech_routes


class TranscriptionTests(unittest.TestCase):
    def setUp(self):
        app = FastAPI()
        app.include_router(speech_routes.router)
        self.client = TestClient(app)

    def test_recorded_audio_is_transcribed_with_selected_language(self):
        with patch.object(speech_routes.client.audio.transcriptions, "create", new_callable=AsyncMock) as create:
            create.return_value = SimpleNamespace(text="  Hello Avni  ")
            result = self.client.post("/transcribe?language=hi", content=b"audio" * 100, headers={"Content-Type": "audio/webm;codecs=opus"})
            self.assertEqual(result.status_code, 200)
            self.assertEqual(result.json(), {"text": "Hello Avni"})
            self.assertEqual(create.call_args.kwargs["language"], "hi")
            self.assertEqual(create.call_args.kwargs["file"][1], b"audio" * 100)

    def test_bad_format_language_and_empty_audio_do_not_call_provider(self):
        with patch.object(speech_routes.client.audio.transcriptions, "create", new_callable=AsyncMock) as create:
            for url, body, media_type, status in [
                ("/transcribe", b"text" * 100, "text/plain", 415),
                ("/transcribe?language=invalid", b"audio" * 100, "audio/webm", 400),
                ("/transcribe", b"", "audio/webm", 400),
            ]:
                response = self.client.post(url, content=body, headers={"Content-Type": media_type})
                self.assertEqual(response.status_code, status)
            create.assert_not_awaited()

    def test_oversize_is_rejected_before_provider_call(self):
        with patch.object(speech_routes, "MAX_AUDIO_BYTES", 200), patch.object(speech_routes.client.audio.transcriptions, "create", new_callable=AsyncMock) as create:
            result = self.client.post("/transcribe", content=b"a" * 201, headers={"Content-Type": "audio/webm"})
            self.assertEqual(result.status_code, 413)
            create.assert_not_awaited()

    def test_empty_transcript_is_a_useful_error(self):
        with patch.object(speech_routes.client.audio.transcriptions, "create", new_callable=AsyncMock) as create:
            create.return_value = SimpleNamespace(text=" ")
            result = self.client.post("/transcribe", content=b"a" * 100, headers={"Content-Type": "audio/webm"})
            self.assertEqual(result.status_code, 422)
            self.assertIn("No speech", result.json()["detail"])


if __name__ == "__main__":
    unittest.main()
