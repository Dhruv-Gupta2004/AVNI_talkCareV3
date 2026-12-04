export const SPEECH_ERRORS = {
  "not-allowed": "Microphone access was denied. Allow the microphone in your browser’s site settings, then try again.",
  "service-not-allowed": "Speech recognition is blocked by your browser. Check site permissions or try another supported browser.",
  "audio-capture": "No microphone is available. Connect one and check your Windows microphone settings.",
  "network": "The speech recognition service could not connect. Check your internet connection or try another browser. You can still type your message.",
  "no-speech": "No speech was detected. Try again and speak closer to your microphone.",
  "language-not-supported": "This speech language is unavailable in your browser. Choose another language.",
};

// One recognition session: no restart loop or duplicate submissions.
export function createSpeechController({ Recognition, onState, onTranscript, onSubmit, onError }) {
  let recognition = null;
  let active = false;
  let cancelled = false;
  let failed = false;
  let transcript = "";
  let startTimer;
  let limitTimer;

  function clearTimers() {
    clearTimeout(startTimer);
    clearTimeout(limitTimer);
  }

  return {
    start(language = "en-IN") {
      if (active || !Recognition) return false;
      active = true;
      cancelled = failed = false;
      transcript = "";
      onError("");
      onState("starting");
      if (recognition) {
        recognition.onstart = recognition.onresult = recognition.onerror = recognition.onend = null;
      }
      recognition = new Recognition();
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.lang = language;
      recognition.maxAlternatives = 1;
      recognition.onstart = () => {
        clearTimeout(startTimer);
        onState("listening");
      };
      recognition.onresult = (event) => {
        transcript = Array.from(event.results).map((result) => result[0].transcript).join(" ").trim();
        onTranscript(transcript);
      };
      recognition.onerror = (event) => {
        failed = true;
        clearTimers();
        if (!cancelled) onError(SPEECH_ERRORS[event.error] || "Voice input stopped unexpectedly. Please try again or type your message.");
        active = false;
        onState("idle");
      };
      recognition.onend = () => {
        if (!active) return;
        active = false;
        clearTimers();
        onState("idle");
        if (cancelled || failed) return;
        if (transcript) onSubmit(transcript);
        else onError(SPEECH_ERRORS["no-speech"]);
      };
      try {
        recognition.start();
        startTimer = setTimeout(() => {
          failed = true;
          onError("The microphone did not start. Check browser microphone permissions and try again.");
          this.cancel();
        }, 12000);
        limitTimer = setTimeout(() => this.stop(), 45000);
        return true;
      } catch {
        active = false;
        clearTimers();
        onState("idle");
        onError("Could not start voice input. Check your microphone and try again.");
        return false;
      }
    },
    stop() {
      if (!active) return;
      onState("processing");
      recognition.stop();
    },
    cancel() {
      cancelled = true;
      clearTimers();
      if (active) {
        active = false;
        recognition.abort();
        onState("idle");
      }
    },
    dispose() {
      if (recognition) {
        recognition.onstart = recognition.onresult = recognition.onerror = recognition.onend = null;
      }
      this.cancel();
    },
  };
}
