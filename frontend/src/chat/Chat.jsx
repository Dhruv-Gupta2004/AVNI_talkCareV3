import { useState, useEffect, useRef, useCallback } from "react";
import { createChatConnection } from "../websockets/websocket";
import VoiceInput from "../VoiceInput/VoiceInput";
import Icon from "../components/Icon";

const INTRODUCTION = "Introduce yourself as Avni. Explain what your name stands for and what I can do with you, in three short conversational sentences.";

export default function Chat({ onBatchReady, onBeforeSend, onVoiceStart, onActivity }) {
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState([]);
  const [connection, setConnection] = useState("connecting");
  const [busy, setBusy] = useState(false);
  const [stage, setStage] = useState("thinking");
  const [listening, setListening] = useState(false);
  const [error, setError] = useState("");
  const socketRef = useRef(null);
  const busyRef = useRef(false);
  const pendingRef = useRef(null);
  const historyRef = useRef([]);
  const batchRef = useRef([]);
  const sequenceRef = useRef(0);
  const endRef = useRef(null);
  const timeoutRef = useRef(null);

  const resetRequest = useCallback((message) => {
    clearTimeout(timeoutRef.current);
    pendingRef.current = null;
    busyRef.current = false;
    setBusy(false);
    batchRef.current = [];
    onBatchReady([]);
    onBeforeSend();
    setError(message);
    socketRef.current?.reconnect();
  }, [onBeforeSend, onBatchReady]);

  useEffect(() => {
    const connection = createChatConnection({
      onStatus: (status) => {
        setConnection(status);
        if ((status === "disconnected" || status === "connecting") && busyRef.current) {
          clearTimeout(timeoutRef.current);
          busyRef.current = false;
          pendingRef.current = null;
          setBusy(false);
          setError("The connection was interrupted. Reconnecting… Please resend your message when connected.");
        }
      },
      onMessage: (data) => {
        if (!pendingRef.current) return;
        clearTimeout(timeoutRef.current);
        if (data.type === "status") {
          setStage(data.stage === "speech" ? "speech" : "thinking");
        } else if (data.type === "sentence" && typeof data.text === "string") {
          const pending = pendingRef.current;
          pending.reply = `${pending.reply} ${data.text}`.trim();
          setMessages((previous) => {
            const existing = previous.some((message) => message.id === pending.id);
            return existing ? previous.map((message) => message.id === pending.id ? { ...message, text: pending.reply } : message) :
              [...previous, { id: pending.id, role: "assistant", text: pending.reply }];
          });
          batchRef.current = [...batchRef.current, data];
          onBatchReady(batchRef.current);
        } else if (data.type === "done" || data.type === "error") {
          const pending = pendingRef.current;
          if (pending.reply) historyRef.current = [...historyRef.current, { role: "user", content: pending.text }, { role: "assistant", content: pending.reply }].slice(-20);
          if (data.type === "error") setError(data.message || "Avni could not complete the reply. Please try again.");
          else if (!pending.reply) setError("No reply was returned. Please try your message again.");
          pendingRef.current = null;
          busyRef.current = false;
          setBusy(false);
          return;
        }
        // A stalled request must not leave the input permanently locked.
        timeoutRef.current = setTimeout(() => {
          resetRequest("The reply stalled. Please try again; your controls are ready.");
        }, 25000);
      },
    });
    socketRef.current = connection;
    return () => { clearTimeout(timeoutRef.current); connection.close(); };
  }, [onBatchReady, resetRequest]);

  useEffect(() => { onActivity({ connection, busy, listening }); }, [connection, busy, listening, onActivity]);
  useEffect(() => { endRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, [messages, busy]);

  const handleSend = useCallback((value) => {
    const text = value.trim();
    if (!text || busyRef.current) return false;
    if (!socketRef.current?.send({ text, history: historyRef.current })) {
      setError("Avni is not connected yet. Check that the backend is running on port 8000.");
      return false;
    }
    onBeforeSend();
    setError("");
    setInput("");
    busyRef.current = true;
    setBusy(true);
    setStage("thinking");
    const id = ++sequenceRef.current;
    pendingRef.current = { id: `reply-${id}`, text, reply: "" };
    batchRef.current = [];
    onBatchReady([]);
    setMessages((previous) => [...previous, { id: `user-${id}`, role: "user", text }]);
    timeoutRef.current = setTimeout(() => {
      resetRequest("The reply stalled. Please try again; your controls are ready.");
    }, 25000);
    return true;
  }, [onBeforeSend, onBatchReady, resetRequest]);

  function clearConversation() {
    if (busyRef.current) resetRequest("");
    onBeforeSend();
    setMessages([]);
    historyRef.current = [];
    batchRef.current = [];
    onBatchReady([]);
    setInput("");
    setError("");
  }

  const disabled = connection !== "connected" || busy;
  return (
    <section className="conversation-panel" aria-label="Conversation with Avni">
      <div className="conversation-heading">
        <div><p className="eyebrow">A LITTLE CONNECTION, ANYTIME</p><h1>Let’s talk.</h1></div>
        <button className="icon-button new-chat" type="button" onClick={clearConversation} disabled={listening || !messages.length} aria-label="New conversation" title="New conversation"><Icon name="plus" /></button>
      </div>
      <p className="panel-intro">A thought, a question, or just a hello.<br />Avni is here to keep you company.</p>

      <div className="conversation-scroll" role="log" aria-label="Conversation history" aria-live="polite" aria-relevant="additions text">
        {!messages.length ? <div className="welcome-card">
          <span className="welcome-icon"><Icon name="chat" size={24} /></span>
          <h2>Every conversation <br />starts somewhere.</h2>
          <p>Type a message or use your voice. <br />I’ll take it from there.</p>
          <div className="prompt-list">
            <button type="button" onClick={() => handleSend("Hello Avni! How are you today?")} disabled={disabled || listening}>Say hello <span>👋</span></button>
            <button type="button" onClick={() => handleSend(INTRODUCTION)} disabled={disabled || listening}>Describe yourself <Icon name="sparkle" size={17} /></button>
          </div>
        </div> : messages.map((message) => <article key={message.id} className={`message message-${message.role}`}>
          <span className="message-author">{message.role === "user" ? "You" : "Avni"}</span>
          <p>{message.text}</p>
        </article>)}
        {busy && <div className="thinking-message" role="status"><span className="thinking-dots"><i /><i /><i /></span> {stage === "speech" ? "Preparing Avni’s voice…" : "Avni is thinking…"}<button className="cancel-reply" type="button" onClick={() => resetRequest("Reply cancelled. You can send another message.")}>Cancel reply</button></div>}
        <div ref={endRef} />
      </div>

      <div className="composer-area">
        {!!messages.length && <button type="button" className="intro-button" onClick={() => handleSend(INTRODUCTION)} disabled={disabled || listening}><Icon name="sparkle" size={16} /> Describe yourself</button>}
        {connection !== "connected" && <p className="connection-notice" role="status">{connection === "connecting" ? "Connecting to Avni…" : "Backend disconnected. Reconnecting automatically…"}</p>}
        {error && <div className="error-notice" role="alert"><p>{error}</p><button type="button" className="icon-button" aria-label="Dismiss error" onClick={() => setError("")}><Icon name="close" size={16} /></button></div>}
        <VoiceInput disabled={disabled} setChatInput={setInput} handleSend={handleSend} onVoiceStart={onVoiceStart} onListeningChange={setListening} onError={setError} />
        <form className={`message-composer ${listening ? "composer-listening" : ""}`} onSubmit={(event) => { event.preventDefault(); handleSend(input); }}>
          <label className="sr-only" htmlFor="message-input">Your message</label>
          <textarea id="message-input" rows="2" value={input} maxLength={4000} onChange={(event) => setInput(event.target.value)}
            placeholder={listening ? "Listening to your voice…" : "What’s on your mind?"} disabled={busy} readOnly={listening}
            onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); if (!listening) handleSend(input); } }} />
          <button className="send-button" type="submit" disabled={disabled || listening || !input.trim()} aria-label="Send message" title="Send message"><Icon name="send" size={20} /></button>
        </form>
        <p className="composer-hint">Enter to send <span>·</span> Shift + Enter for a new line</p>
      </div>
    </section>
  );
}
