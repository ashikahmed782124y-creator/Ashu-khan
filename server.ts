import http from 'http';
import path from 'path';
import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export interface SquadPlayerState {
  id: string;
  name: string;
  color: string;
  mode: 'car' | 'foot';
  x: number;
  y: number;
  z: number;
  rotY: number;
  speed: number;
  headlights: boolean;
  horrorMode: boolean;
  region: string;
  lastSeen: number;
}

interface ClientSession {
  ws: WebSocket;
  playerId: string;
  roomCode: string;
}

const rooms = new Map<string, Map<string, SquadPlayerState>>();
const sessions = new Map<WebSocket, ClientSession>();

function normalizeRoomCode(code: string): string {
  return String(code || '')
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '')
    .slice(0, 16);
}

function broadcastToRoom(roomCode: string, payload: unknown, excludeWs?: WebSocket) {
  const message = JSON.stringify(payload);
  for (const [ws, session] of sessions.entries()) {
    if (session.roomCode === roomCode && ws !== excludeWs && ws.readyState === WebSocket.OPEN) {
      ws.send(message);
    }
  }
}

function getRoomRoster(roomCode: string): SquadPlayerState[] {
  const room = rooms.get(roomCode);
  if (!room) return [];
  return Array.from(room.values());
}

async function startServer() {
  const app = express();
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, rooms: rooms.size, connections: sessions.size });
  });

  app.get('/api/squad/:code', (req, res) => {
    const code = normalizeRoomCode(req.params.code);
    const roster = getRoomRoster(code);
    res.json({
      roomCode: code,
      exists: roster.length > 0,
      memberCount: roster.length,
      members: roster.map((m) => ({ id: m.id, name: m.name, region: m.region })),
    });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    ws.on('message', (raw) => {
      try {
        const data = JSON.parse(raw.toString());
        if (!data || typeof data.type !== 'string') return;

        if (data.type === 'squad:join') {
          const roomCode = normalizeRoomCode(data.roomCode) || 'BHARAT-01';
          const playerId = String(data.playerId || '').slice(0, 48);
          if (!playerId) return;

          // Clean up any previous room membership for this socket
          const prev = sessions.get(ws);
          if (prev && prev.roomCode !== roomCode) {
            const oldRoom = rooms.get(prev.roomCode);
            if (oldRoom) {
              oldRoom.delete(prev.playerId);
              if (oldRoom.size === 0) rooms.delete(prev.roomCode);
              else {
                broadcastToRoom(prev.roomCode, {
                  type: 'squad:member_left',
                  playerId: prev.playerId,
                  members: getRoomRoster(prev.roomCode),
                });
              }
            }
          }

          if (!rooms.has(roomCode)) {
            rooms.set(roomCode, new Map());
          }
          const room = rooms.get(roomCode)!;
          const playerState: SquadPlayerState = {
            id: playerId,
            name: String(data.name || 'Driver').slice(0, 20),
            color: String(data.color || '#1d4ed8').slice(0, 16),
            mode: data.mode === 'foot' ? 'foot' : 'car',
            x: Number(data.x) || 0,
            y: Number(data.y) || 0,
            z: Number(data.z) || 0,
            rotY: Number(data.rotY) || 0,
            speed: Number(data.speed) || 0,
            headlights: Boolean(data.headlights),
            horrorMode: Boolean(data.horrorMode),
            region: String(data.region || 'Assam & North-East').slice(0, 40),
            lastSeen: Date.now(),
          };

          room.set(playerId, playerState);
          sessions.set(ws, { ws, playerId, roomCode });

          // Send full current roster to joining client
          ws.send(
            JSON.stringify({
              type: 'squad:init',
              roomCode,
              members: getRoomRoster(roomCode),
            })
          );

          // Notify everyone else in the room
          broadcastToRoom(
            roomCode,
            {
              type: 'squad:member_joined',
              member: playerState,
              members: getRoomRoster(roomCode),
            },
            ws
          );
          return;
        }

        const session = sessions.get(ws);
        if (!session) return;
        const room = rooms.get(session.roomCode);
        if (!room) return;

        if (data.type === 'squad:update') {
          const member = room.get(session.playerId);
          if (!member) return;
          member.mode = data.mode === 'foot' ? 'foot' : 'car';
          member.x = Number(data.x) || 0;
          member.y = Number(data.y) || 0;
          member.z = Number(data.z) || 0;
          member.rotY = Number(data.rotY) || 0;
          member.speed = Number(data.speed) || 0;
          member.headlights = Boolean(data.headlights);
          member.horrorMode = Boolean(data.horrorMode);
          member.region = String(data.region || member.region).slice(0, 40);
          if (typeof data.color === 'string') member.color = data.color.slice(0, 16);
          if (typeof data.name === 'string') member.name = data.name.slice(0, 20);
          member.lastSeen = Date.now();

          broadcastToRoom(
            session.roomCode,
            {
              type: 'squad:member_update',
              member,
            },
            ws
          );
        } else if (data.type === 'squad:ping') {
          broadcastToRoom(session.roomCode, {
            type: 'squad:ping',
            playerId: session.playerId,
            name: String(data.name || 'Squadmate').slice(0, 20),
            x: Number(data.x) || 0,
            z: Number(data.z) || 0,
            region: String(data.region || '').slice(0, 40),
          });
        }
      } catch {
        // Ignore malformed packets
      }
    });

    ws.on('close', () => {
      const session = sessions.get(ws);
      if (!session) return;
      sessions.delete(ws);

      const room = rooms.get(session.roomCode);
      if (room) {
        room.delete(session.playerId);
        if (room.size === 0) {
          rooms.delete(session.roomCode);
        } else {
          broadcastToRoom(session.roomCode, {
            type: 'squad:member_left',
            playerId: session.playerId,
            members: getRoomRoster(session.roomCode),
          });
        }
      }
    });
  });

  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const port = Number(process.env.PORT) || 3000;
  server.listen(port, '0.0.0.0', () => {
    console.log(`Bharat Open World server running on http://0.0.0.0:${port}`);
  });
}

startServer();
