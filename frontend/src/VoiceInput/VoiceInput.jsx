import { useState, useRef, useEffect } from "react";
import Icon from "../components/Icon";
import { createSpeechController } from "./speechController";
import { createRecordingController } from "./recordingController";

export default function VoiceInput({ disabled, setChatInput, handleSend, onVoiceStart, onListeningChange, onError }) {
  const [state, setState] = useState("idle");
  const [language, setLanguage] = useState("en-IN");
  const controllerRef = useRef(null);
  const callbacksRef = useRef({ setChatInput, handleSend, onListeningChange, onError });
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  const canRecord = !!window.MediaRecorder && !!navigator.mediaDevices?.getUserMedia;
  const supported = (canRecord || !!Recognition) && window.isSecureContext;
  const active = state !== "idle";

  useEffect(() => {
    callbacksRef.current = { setChatInput, handleSend, onListeningChange, onError };
  }, [setChatInput, handleSend, onListeningChange, onError]);

  useEffect(() => {
    if (!supported) return;
    const callbacks = {
      onState: (next) => {
        setState(next);
        callbacksRef.current.onListeningChange(next !== "idle");
      },
      onTranscript: (text) => callbacksRef.current.setChatInput(text),
      onSubmit: (text) => callbacksRef.current.handleSend(text),
      onError: (message) => callbacksRef.current.onError(message),
    };
    const controller = canRecord ? createRecordingController({ ...callbacks, mediaDevices: navigator.mediaDevices, Recorder: window.MediaRecorder }) : createSpeechController({ ...callbacks, Recognition });
    controllerRef.current = controller;
    return () => controller.dispose();
  }, [Recognition, supported, canRecord]);

  useEffect(() => {
    if (disabled) controllerRef.current?.cancel();
  }, [disabled]);

  function toggle() {
    if (active) controllerRef.current?.stop();
    else {
      onVoiceStart();
      controllerRef.current?.start(language);
    }
  }

  return (
    <div className="voice-controls">
      <div className="voice-controls-row">
        <button type="button" className={`voice-button ${active ? "is-listening" : ""}`} onClick={toggle}
          disabled={!supported || disabled || state === "processing"} aria-pressed={active}>
          <Icon name={active ? "stop" : "mic"} size={18} />
          {state === "starting" ? "Starting microphone…" : state === "processing" ? "Finishing…" : active ? "Stop & send" : "Use microphone"}
        </button>
        <label className="language-control">
          <span className="sr-only">Voice input language</span>
          <select value={language} onChange={(event) => setLanguage(event.target.value)} disabled={active || disabled}>
            <option value="en-IN">English (India)</option>
            <option value="en-US">English (US)</option>
            <option value="hi-IN">Hindi</option>
          </select>
        </label>
        {active && <button type="button" className="icon-button" aria-label="Cancel voice input" onClick={() => controllerRef.current?.cancel()}><Icon name="close" size={17} /></button>}
      </div>
      <p className={`voice-hint ${active ? "active-hint" : ""}`} aria-live="polite">
        {!supported ? "Voice recognition is unavailable in this browser. You can still type below." :
          state === "starting" ? "Allow microphone access if your browser asks." :
          state === "processing" ? "Turning your voice into a message…" :
          active ? (canRecord ? "Recording… click Stop & send when you’re done." : "Listening… pause to send, or click Stop & send.") :
          canRecord ? "Speak, then stop to send. Audio is transcribed by Groq." : "Speak naturally. Your words appear below before sending."}
      </p>
    </div>
  );
}
