import asyncio
import json
import unittest
from unittest.mock import patch
from types import SimpleNamespace
import time

from fastapi import WebSocketDisconnect
import main
import llm_service
from llm_prompts import EMOTIONS, POSES, SYSTEM_PROMPT
from tts_service import CARTESIA_EMOTION_MAP


class FakeSocket:
    client = "regression-test"

    def __init__(self, messages):
        self.messages = iter(messages)
        self.sent = []

    async def accept(self):
        pass

    async def receive_text(self):
        try:
            return next(self.messages)
        except StopIteration:
            raise WebSocketDisconnect()

    async def send_text(self, value):
        self.sent.append(json.loads(value))


async def reply(text, history):
    yield {"text": "Hello!", "emotion": "happy", "pose": "wave"}


class ChatTests(unittest.TestCase):
    def test_invalid_messages_are_recoverable_and_valid_chat_still_works(self):
        invalid = ["bad json", "null", "[]", "42", '{"text": 123}', '{"text": " "}',
                   json.dumps({"text": "x" * 4001}), '{"text":"hello","history":"wrong"}',
                   '{"text":"hello","history":[{"role":"system","content":"wrong"}]}']
        socket = FakeSocket(invalid + ['{"text":"hello","history":[]}'])
        with patch.object(main, "generate_response", reply), patch.object(main, "synthesize_sentence", side_effect=lambda item: {**item, "audio_base64": "AAAAAA==", "sample_rate": 44100, "phonemes": []}):
            asyncio.run(main.websocket_endpoint(socket))
        self.assertEqual([packet["type"] for packet in socket.sent if packet["type"] != "status"], ["error"] * len(invalid) + ["sentence", "done"])
        self.assertIn({"type": "status", "stage": "speech"}, socket.sent)

    def test_pipeline_error_does_not_break_the_next_request(self):
        socket = FakeSocket(['{"text":"first"}', '{"text":"second"}'])
        with patch.object(main, "generate_response", reply), patch.object(main, "synthesize_sentence", side_effect=[RuntimeError("provider unavailable"), {"text": "Recovered", "audio_base64": "AAAAAA=="}]):
            asyncio.run(main.websocket_endpoint(socket))
        self.assertEqual([packet["type"] for packet in socket.sent if packet["type"] != "status"], ["error", "sentence", "done"])

    def test_stalled_ai_returns_error_and_next_request_recovers(self):
        async def responses(text, history):
            if text == "stall":
                await asyncio.sleep(10)
            yield {"text": "Recovered", "emotion": "neutral", "pose": "idle"}
        socket = FakeSocket(['{"text":"stall"}', '{"text":"retry"}'])
        with patch.object(main, "LLM_TIMEOUT_SECONDS", .01), patch.object(main, "generate_response", responses), patch.object(main, "synthesize_sentence", return_value={"text": "Recovered", "audio_base64": "AAAAAA=="}):
            asyncio.run(main.websocket_endpoint(socket))
        packets = [packet for packet in socket.sent if packet["type"] != "status"]
        self.assertEqual([packet["type"] for packet in packets], ["error", "sentence", "done"])
        self.assertIn("AI service", packets[0]["message"])

    def test_stalled_speech_returns_error_and_next_request_recovers(self):
        calls = 0
        def speech(sentence):
            nonlocal calls
            calls += 1
            if calls == 1:
                time.sleep(.08)
            return {"text": "Recovered", "audio_base64": "AAAAAA=="}
        socket = FakeSocket(['{"text":"first"}', '{"text":"retry"}'])
        with patch.object(main, "TTS_TIMEOUT_SECONDS", .02), patch.object(main, "generate_response", reply), patch.object(main, "synthesize_sentence", speech):
            asyncio.run(main.websocket_endpoint(socket))
        packets = [packet for packet in socket.sent if packet["type"] != "status"]
        self.assertEqual([packet["type"] for packet in packets], ["error", "sentence", "done"])
        self.assertIn("speech service", packets[0]["message"])

    def test_cancelled_llm_generator_closes_provider_connection(self):
        class Stream:
            closed = False
            def __aiter__(self): return self
            async def __anext__(self):
                return SimpleNamespace(choices=[SimpleNamespace(delta=SimpleNamespace(content='{"text":"Hello","emotion":"happy","pose":"idle"}\n'))])
            async def close(self): self.closed = True
        stream = Stream()
        async def create(**kwargs): return stream
        async def run():
            response = llm_service.generate_response("generic greeting")
            await anext(response)
            await response.aclose()
        with patch.object(llm_service.client.chat.completions, "create", create): asyncio.run(run())
        self.assertTrue(stream.closed)

    def test_non_object_llm_lines_are_ignored(self):
        for value in [None, [], 5, "text"]:
            self.assertIsNone(llm_service._validate(value))

    def test_prompt_examples_use_supported_emotions_and_poses(self):
        for line in SYSTEM_PROMPT.splitlines():
            if line.strip().startswith('{"text"'):
                value = json.loads(line)
                self.assertIn(value["emotion"], EMOTIONS)
                self.assertIn(value["pose"], POSES)

    def test_every_character_emotion_has_a_voice_mapping(self):
        for emotion in EMOTIONS:
            self.assertIn(emotion, CARTESIA_EMOTION_MAP)
