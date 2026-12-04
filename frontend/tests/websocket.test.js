import test from "node:test";
import assert from "node:assert/strict";
import { createChatConnection } from "../src/websockets/websocket.js";

test("offline sends fail, valid history is sent once, and malformed replies surface errors", () => {
  let socket;
  class Socket {
    static OPEN = 1;
    constructor() { socket = this; this.readyState = 0; }
    send(value) { this.sent = JSON.parse(value); }
    close() { this.closed = true; }
  }
  const received = [], statuses = [];
  const client = createChatConnection({ Socket, url: "ws://test/ws", onMessage: (data) => received.push(data), onStatus: (state) => statuses.push(state) });
  assert.equal(client.send({ text: "hello" }), false);
  socket.readyState = 1;
  socket.onopen();
  const payload = { text: "remember?", history: [{ role: "user", content: "hello" }] };
  assert.equal(client.send(payload), true);
  assert.deepEqual(socket.sent, payload);
  socket.onmessage({ data: "invalid json" });
  assert.equal(received[0].type, "error");
  assert.deepEqual(statuses, ["connecting", "connected"]);
  client.close();
  assert.equal(socket.closed, true);
  assert.equal(socket.onclose, null);
});

test("disconnect reconnects without replaying a submitted user message", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const sockets = [];
  class Socket {
    static OPEN = 1;
    constructor() { this.readyState = 1; this.sent = []; sockets.push(this); }
    send(value) { this.sent.push(value); }
    close() {}
  }
  const client = createChatConnection({ Socket, url: "ws://test/ws", onMessage() {}, onStatus() {} });
  client.send({ text: "only once" });
  sockets[0].onclose();
  t.mock.timers.tick(1000);
  assert.equal(sockets.length, 2);
  assert.equal(sockets[0].sent.length, 1);
  assert.equal(sockets[1].sent.length, 0);
  client.close();
});

test("late events from an old socket cannot affect a reconnected chat", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const sockets = [], received = [], statuses = [];
  class Socket {
    static OPEN = 1;
    constructor() { this.readyState = 1; sockets.push(this); }
    close() { this.closed = true; }
  }
  const client = createChatConnection({ Socket, url: "ws://test/ws", onMessage: (data) => received.push(data), onStatus: (value) => statuses.push(value) });
  const old = sockets[0];
  old.onclose();
  t.mock.timers.tick(1000);
  sockets[1].onopen();
  old.onmessage({ data: '{"type":"sentence","text":"stale"}' });
  old.onerror();
  old.onclose();
  assert.deepEqual(received, []);
  assert.equal(statuses.at(-1), "connected");
  assert.equal(sockets[1].closed, undefined);
  client.close();
});

test("a half-open socket cannot delay reconnect or leave controls locked", () => {
  const sockets = [], statuses = [];
  class Socket {
    static OPEN = 1;
    constructor() { this.readyState = 1; sockets.push(this); }
    close() { this.closing = true; /* Deliberately never emits close. */ }
  }
  const connection = createChatConnection({ Socket, url: "ws://test/ws", onMessage() {}, onStatus: (value) => statuses.push(value) });
  sockets[0].onopen();
  connection.reconnect();
  assert.equal(sockets.length, 2);
  assert.ok(statuses.includes("disconnected"));
  assert.equal(sockets[0].onmessage, null);
  sockets[1].onopen();
  assert.equal(statuses.at(-1), "connected");
  connection.close();
});
