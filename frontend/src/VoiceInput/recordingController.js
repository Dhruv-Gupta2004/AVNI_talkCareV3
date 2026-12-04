import { getTranscriptionUrl } from "../websockets/websocket.js";

const RECORDING_ERRORS = {
  NotAllowedError: "Microphone access was denied. Allow it in your browser’s site settings and Windows microphone privacy settings.",
  NotFoundError: "No microphone was found. Connect a microphone and try again.",
  NotReadableError: "Your microphone could not be opened. Close other apps using it, then try again.",
};

export function createRecordingController({ mediaDevices, Recorder, onState, onTranscript, onSubmit, onError, request = fetch, urlForLanguage = getTranscriptionUrl }) {
  let stream;
  let recorder;
  let limit;
  let epoch = 0;
  let active = false;
  let upload;

  function release() {
    clearTimeout(limit);
    stream?.getTracks().forEach((track) => track.stop());
    stream = null;
  }

  const controller = {
    async start(language) {
      if (active) return;
      active = true;
      const session = ++epoch;
      onError("");
      onState("starting");
      try {
        const captured = await mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
        if (session !== epoch) { captured.getTracks().forEach((track) => track.stop()); return; }
        stream = captured;
        const mimeType = ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus", "audio/mp4"].find((type) => Recorder.isTypeSupported(type));
        const sessionRecorder = mimeType ? new Recorder(stream, { mimeType }) : new Recorder(stream);
        recorder = sessionRecorder;
        const chunks = [];
        recorder.ondataavailable = (event) => { if (session === epoch && event.data.size) chunks.push(event.data); };
        recorder.onerror = () => { if (session !== epoch) return; controller.cancel(); onError("The microphone recording failed. Please try again."); };
        recorder.onstop = async () => {
          if (session !== epoch) return;
          const type = sessionRecorder.mimeType || mimeType || "audio/webm";
          release();
          const recording = new Blob(chunks, { type });
          if (recording.size < 100) { active = false; onState("idle"); onError("The recording was too short. Please try again."); return; }
          onState("processing");
          const requestController = new AbortController();
          upload = requestController;
          const timeout = setTimeout(() => requestController.abort(), 55000);
          try {
            const response = await request(urlForLanguage(language), { method: "POST", headers: { "Content-Type": type }, body: recording, signal: requestController.signal });
            if (session !== epoch) return;
            if (response.status === 404) throw Error("Restart the backend to enable microphone transcription, then try again.");
            const data = await response.json();
            if (session !== epoch) return;
            if (!response.ok) throw Error(data.detail || "Voice transcription failed. Please try again.");
            if (typeof data.text !== "string" || !data.text.trim()) throw Error("No speech was detected. Please try again.");
            active = false;
            onState("idle");
            onTranscript(data.text.trim());
            onSubmit(data.text.trim());
          } catch (error) {
            if (session !== epoch) return;
            active = false;
            onState("idle");
            onError(error.name === "AbortError" ? "Voice transcription took too long. Please try again." : error instanceof TypeError ? "Could not reach the backend for voice input. Check that it is running on port 8000." : error.message);
          } finally { clearTimeout(timeout); }
        };
        recorder.start();
        onState("listening");
        limit = setTimeout(() => controller.stop(), 45000);
      } catch (error) {
        if (session !== epoch) return;
        release();
        active = false;
        onState("idle");
        onError(RECORDING_ERRORS[error.name] || "Could not start the microphone. Please check your device and site permissions.");
      }
    },
    stop() {
      if (!active) return;
      clearTimeout(limit);
      if (recorder?.state === "recording") { onState("processing"); recorder.stop(); }
      else controller.cancel();
    },
    cancel() {
      epoch++;
      active = false;
      upload?.abort();
      if (recorder?.state === "recording") { recorder.onstop = null; recorder.stop(); }
      release();
      onState("idle");
    },
    dispose() { controller.cancel(); },
  };
  return controller;
}
