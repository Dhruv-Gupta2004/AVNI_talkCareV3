import json
import asyncio
from pathlib import Path
from fastapi import FastAPI, WebSocket, WebSocketDisconnect

app = FastAPI()


@app.get("/")
async def root():
    return {"status": "ok", "mode": "prerecorded demo"}



@app.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket):
    await websocket.accept()

    try:
        while True:
            # Wait for a message from frontend
            data = await websocket.receive_text()
            print(f"Received from frontend: {data}")

            # Load JSON array from file
            with Path(__file__).with_name("ProjectDetail.json").open(encoding="utf-8") as file:
                payloads = json.load(file)

            # Send each JSON object one by one
            for payload in payloads:
                payload["type"] = "sentence"
                await websocket.send_json(payload)
                await asyncio.sleep(0.3)

            # ✅ After finishing, send a special marker
            await websocket.send_json(
                {"type": "done"}
            )

    except WebSocketDisconnect:
        print("Client disconnected")


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("main_dummy:app", host="127.0.0.1", port=8000)
