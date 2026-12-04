import { useState, useRef, useCallback } from "react";
import Chat from "./chat/Chat";
import Character from "./Character/Character";
import Player from "./renderer/Player";
import Icon from "./components/Icon";

export default function App() {
  const [batch, setBatch] = useState([]);
  const [frame, setFrame] = useState({ text: "", viseme: "sil", emotion: "neutral", pose: "default" });
  const [activity, setActivity] = useState({ connection: "connecting", busy: false, listening: false });
  const [speaking, setSpeaking] = useState(false);
  const [muted, setMuted] = useState(false);
  const [audioError, setAudioError] = useState("");
  const playerRef = useRef(null);

  const prepareAudio = useCallback(() => {
    playerRef.current?.stop();
    playerRef.current?.unlock();
  }, []);
  const connected = activity.connection === "connected";
  const status = activity.listening ? "Listening to you" : speaking ? "Avni is speaking" : activity.busy ? "A thought is on its way" : connected ? "Ready when you are" : "Waiting for connection";

  return (
    <div className="app-shell">
      <header className="app-header">
        <a className="brand" href="/" aria-label="Avni home"><span className="brand-mark"><Icon name="sparkle" size={24} /></span><span>avni<span className="brand-dot">.</span></span></a>
        <span className="header-description">A voice. A little personality. A conversation.</span>
        <div className={`connection-badge ${connected ? "connected" : ""}`} role="status"><span />{connected ? "Connected" : activity.connection === "connecting" ? "Connecting" : "Reconnecting"}</div>
      </header>

      <main className="workspace">
        <Chat onBatchReady={setBatch} onBeforeSend={prepareAudio} onVoiceStart={prepareAudio} onActivity={setActivity} />
        <section className={`character-stage ${speaking ? "stage-speaking" : ""}`} aria-label="Animated Avni companion">
          <div className="stage-topline"><span className="stage-label"><Icon name="sparkle" size={16} /> YOUR ANIMATED COMPANION</span>
            <button type="button" className="sound-button" onClick={() => { playerRef.current?.unlock(); setMuted((value) => !value); }} aria-label={muted ? "Unmute Avni" : "Mute Avni"} aria-pressed={muted} title={muted ? "Unmute Avni" : "Mute Avni"}><Icon name={muted ? "muted" : "volume"} size={19} /><span>{muted ? "Sound off" : "Sound on"}</span></button>
          </div>
          <div className="stage-greeting"><p>Meet your everyday companion</p><h2>A little more <em>human.</em></h2></div>
          <div className="character-halo" aria-hidden="true" />
          <Character viseme={frame.viseme} pose={frame.pose} emotion={frame.emotion} />
          <div className="stage-bottom">
            {audioError && <div className="audio-notice" role="alert"><span>{audioError}</span><button type="button" onClick={() => playerRef.current?.unlock()}>Enable audio</button></div>}
            <div className={`presence ${speaking || activity.listening ? "presence-active" : ""}`}><span className="audio-bars" aria-hidden="true"><i /><i /><i /><i /><i /></span><span>{status}</span></div>
            <p className="stage-caption" aria-live="off">{speaking && frame.text ? `“${frame.text}”` : "Good conversations don’t need a script."}</p>
          </div>
        </section>
      </main>
      <footer className="app-footer"><span>Made for a more natural conversation.</span><span><Icon name="headphones" size={14} /> Best with sound on</span></footer>
      <Player ref={playerRef} batch={batch} muted={muted} onFrame={setFrame} onSpeaking={setSpeaking} onError={setAudioError} />
    </div>
  );
}
