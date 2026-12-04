export function getBackendUrl() {
  return import.meta.env?.VITE_WS_URL || `${location.protocol === "https:" ? "wss" : "ws"}://${location.hostname}:8000/ws`;
}

export function getTranscriptionUrl(language) {
  const endpoint = new URL(getBackendUrl());
  endpoint.protocol = endpoint.protocol === "wss:" ? "https:" : "http:";
  endpoint.pathname = endpoint.pathname.replace(/\/ws\/?$/, "") + "/transcribe";
  endpoint.search = new URLSearchParams({ language: language.split("-")[0] }).toString();
  return endpoint.toString();
}

// Each mounted chat owns one connection and one reconnect timer.
export function createChatConnection({ onMessage, onStatus, url, Socket = WebSocket }) {
  let socket;
  let timer;
  let closed = false;
  let attempts = 0;
  const endpoint = url || getBackendUrl();

  function connect() {
    if (closed) return;
    onStatus("connecting");
    const current = new Socket(endpoint);
    socket = current;
    current.onopen = () => {
      if (closed || current !== socket) return;
      attempts = 0;
      onStatus("connected");
    };
    current.onmessage = (event) => {
      if (closed || current !== socket) return;
      let data;
      try {
        data = JSON.parse(event.data);
      } catch {
        onMessage({ type: "error", message: "An unreadable response arrived. Please try again." });
        return;
      }
      if (data && typeof data === "object") onMessage(data);
    };
    current.onerror = () => { if (!closed && current === socket) current.close(); };
    current.onclose = () => {
      if (closed || current !== socket) return;
      onStatus("disconnected");
      clearTimeout(timer);
      timer = setTimeout(connect, Math.min(1000 * 2 ** attempts++, 5000));
    };
  }
  connect();

  return {
    reconnect() {
      if (closed) return;
      clearTimeout(timer);
      const previous = socket;
      socket = null;
      if (previous) {
        previous.onopen = previous.onmessage = previous.onerror = previous.onclose = null;
        previous.close();
      }
      // A half-open connection may never dispatch close. Do not wait for it
      // before unlocking controls and establishing a replacement connection.
      onStatus("disconnected");
      connect();
    },
    send(data) {
      if (socket?.readyState !== Socket.OPEN) return false;
      try {
        socket.send(JSON.stringify(data));
        return true;
      } catch {
        socket.close();
        return false;
      }
    },
    close() {
      closed = true;
      clearTimeout(timer);
      if (socket) {
        socket.onopen = socket.onmessage = socket.onerror = socket.onclose = null;
        socket.close();
      }
    },
  };
}
