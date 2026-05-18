import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { WebSocketServer } from "ws";
import { RoomManager } from "./roomManager.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const distDir = path.join(rootDir, "dist");
const port = Number(process.env.CATAN_WS_PORT || 8787);
const rooms = new RoomManager();
const sockets = new Map();

function send(socket, payload) {
  if (socket.readyState === socket.OPEN) {
    socket.send(JSON.stringify(payload));
  }
}

function broadcast(gameId, payload) {
  for (const [socket, meta] of sockets.entries()) {
    if (meta.gameId === gameId) {
      send(socket, payload);
    }
  }
}

function contentType(filePath) {
  const extension = path.extname(filePath);
  if (extension === ".html") return "text/html; charset=utf-8";
  if (extension === ".js") return "text/javascript; charset=utf-8";
  if (extension === ".css") return "text/css; charset=utf-8";
  if (extension === ".png") return "image/png";
  if (extension === ".svg") return "image/svg+xml";
  return "application/octet-stream";
}

const server = http.createServer((request, response) => {
  if (request.url === "/health") {
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify({ ok: true }));
    return;
  }

  if (!fs.existsSync(distDir)) {
    response.writeHead(200, { "content-type": "text/plain; charset=utf-8" });
    response.end("CATAN 3D WebSocket server is running. Start Vite with npm run dev:client.");
    return;
  }

  const urlPath = decodeURIComponent(new URL(request.url ?? "/", `http://${request.headers.host}`).pathname);
  const requestedPath = urlPath === "/" ? "index.html" : urlPath.slice(1);
  const filePath = path.normalize(path.join(distDir, requestedPath));

  if (!filePath.startsWith(distDir) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    response.end(fs.readFileSync(path.join(distDir, "index.html")));
    return;
  }

  response.writeHead(200, { "content-type": contentType(filePath) });
  response.end(fs.readFileSync(filePath));
});

const wss = new WebSocketServer({ server });

wss.on("connection", (socket) => {
  const connectionId = crypto.randomUUID();
  sockets.set(socket, { connectionId, gameId: null, playerId: null });
  send(socket, { type: "connected", connectionId });

  socket.on("message", (raw) => {
    let message;
    try {
      message = JSON.parse(String(raw));
    } catch {
      send(socket, { type: "error", message: "Invalid JSON message." });
      return;
    }

    try {
      if (message.type === "createGame") {
        const created = rooms.createGame({
          connectionId,
          name: message.name,
          color: message.color,
        });
        sockets.set(socket, { connectionId, gameId: created.gameId, playerId: created.player.id });
        send(socket, { type: "created", ...created });
        broadcast(created.gameId, { type: "room", room: created.state });
        return;
      }

      if (message.type === "joinGame") {
        const joined = rooms.joinGame({
          connectionId,
          gameId: message.gameId,
          accessCode: message.accessCode,
          name: message.name,
          color: message.color,
        });
        sockets.set(socket, { connectionId, gameId: joined.gameId, playerId: joined.player.id });
        send(socket, { type: "joined", ...joined });
        broadcast(joined.gameId, { type: "room", room: joined.state });
        return;
      }

      if (message.type === "gameAction") {
        const meta = sockets.get(socket);
        if (!meta?.gameId) {
          throw new Error("Join a game before sending actions.");
        }
        broadcast(meta.gameId, { type: "gameAction", action: message.action, actorPlayerId: meta.playerId });
        return;
      }

      if (message.type === "stateSync") {
        const meta = sockets.get(socket);
        if (!meta?.gameId) {
          throw new Error("Join a game before syncing state.");
        }
        const room = rooms.setSnapshot(meta.gameId, message.snapshot);
        if (room) {
          broadcast(meta.gameId, { type: "room", room });
        }
        return;
      }

      send(socket, { type: "error", message: "Unsupported message type." });
    } catch (error) {
      send(socket, { type: "error", message: error instanceof Error ? error.message : "Server error." });
    }
  });

  socket.on("close", () => {
    const publicRoom = rooms.leave(connectionId);
    const meta = sockets.get(socket);
    sockets.delete(socket);
    if (publicRoom && meta?.gameId) {
      broadcast(meta.gameId, { type: "room", room: publicRoom });
    }
  });
});

server.listen(port, () => {
  console.log(`CATAN 3D WebSocket server listening on http://localhost:${port}`);
});
