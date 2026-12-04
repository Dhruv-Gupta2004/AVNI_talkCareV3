import { useEffect, useRef, useImperativeHandle } from "react";
import { AudioPlayer } from "./audioPlayer";

// Audio and animation stay independent of the conversation's visual layout.
export default function Player({ ref, batch, muted, onFrame, onSpeaking, onError }) {
  const playerRef = useRef(null);
  const countRef = useRef(0);
  const firstItemRef = useRef(null);
  const callbacksRef = useRef({ onFrame, onSpeaking, onError });
  useEffect(() => { callbacksRef.current = { onFrame, onSpeaking, onError }; }, [onFrame, onSpeaking, onError]);

  useEffect(() => {
    const player = new AudioPlayer({
      createContext: () => new (window.AudioContext || window.webkitAudioContext)(),
      onFrame: (frame) => callbacksRef.current.onFrame(frame),
      onSpeaking: (value) => callbacksRef.current.onSpeaking(value),
      onError: (error) => callbacksRef.current.onError(error),
    });
    playerRef.current = player;
    return () => player.dispose();
  }, []);

  useImperativeHandle(ref, () => ({
    unlock: () => playerRef.current?.unlock(),
    stop: () => playerRef.current?.stop(),
  }), []);

  useEffect(() => { playerRef.current?.setMuted(muted); }, [muted]);
  useEffect(() => {
    if (!batch.length) {
      countRef.current = 0;
      firstItemRef.current = null;
      playerRef.current?.stop();
      return;
    }
    if (firstItemRef.current !== batch[0]) {
      playerRef.current?.stop();
      countRef.current = 0;
      firstItemRef.current = batch[0];
    }
    playerRef.current?.enqueue(batch.slice(countRef.current));
    countRef.current = batch.length;
  }, [batch]);
  return null;
}
