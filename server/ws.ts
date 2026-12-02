import { WebSocketServer, WebSocket } from 'ws';
import type { Server } from 'node:http';
import { db } from './db.ts';
import { getUserFromToken } from './auth.ts';

interface RoomClient {
  ws: WebSocket;
  userId: number;
  fullName: string;
  role: string;
  micOn: boolean;
  camOn: boolean;
  handRaised: boolean;
}

const rooms = new Map<string, Set<RoomClient>>();

function ensureRoomState(roomId: string) {
  let row = db.prepare('SELECT * FROM classroom_state WHERE room_id = ?').get(roomId) as
    | {
        room_id: string;
        lesson_id: number | null;
        active_page: number;
        strokes_json: string;
        chat_json: string;
        files_json: string;
        started_at: string | null;
        ended_at: string | null;
        summary: string;
      }
    | undefined;

  if (!row) {
    const lesson = db.prepare('SELECT id FROM lessons WHERE room_id = ?').get(roomId) as { id: number } | undefined;
    db.prepare(
      'INSERT INTO classroom_state (room_id, lesson_id, active_page, strokes_json, chat_json, files_json) VALUES (?, ?, 0, ?, ?, ?)'
    ).run(roomId, lesson?.id ?? null, '[]', '[]', '[]');
    row = db.prepare('SELECT * FROM classroom_state WHERE room_id = ?').get(roomId) as typeof row;
  }
  return row!;
}

function broadcastRoom(roomId: string, payload: Record<string, unknown>, excludeWs?: WebSocket): void {
  const clients = rooms.get(roomId);
  if (!clients) return;
  const serialized = JSON.stringify(payload);
  for (const c of clients) {
    if (c.ws !== excludeWs && c.ws.readyState === WebSocket.OPEN) {
      c.ws.send(serialized);
    }
  }
}

function getParticipantList(roomId: string) {
  const clients = rooms.get(roomId);
  if (!clients) return [];
  return Array.from(clients).map((c) => ({
    userId: c.userId,
    fullName: c.fullName,
    role: c.role,
    micOn: c.micOn,
    camOn: c.camOn,
    handRaised: c.handRaised,
  }));
}

export function attachClassroomWebSocket(httpServer: Server): void {
  const wss = new WebSocketServer({ server: httpServer, path: '/ws/classroom' });

  wss.on('connection', (ws, req) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const roomId = url.searchParams.get('roomId') || '';
    const token = url.searchParams.get('token') || '';
    const cookieHeader = req.headers.cookie;

    let user = getUserFromToken(token);
    if (!user && cookieHeader) {
      const match = cookieHeader.match(/nexora_session=([^;]+)/);
      if (match?.[1]) {
        user = getUserFromToken(decodeURIComponent(match[1]));
      }
    }

    if (!user || !roomId) {
      ws.close(4001, 'Unauthorized classroom socket');
      return;
    }

    // Verify user is authorized for this lesson/room
    const lesson = db.prepare('SELECT * FROM lessons WHERE room_id = ?').get(roomId) as
      | { id: number; teacher_id: number; status: string; title: string }
      | undefined;

    if (user.role === 'student') {
      const booked = lesson
        ? db
            .prepare('SELECT id FROM bookings WHERE lesson_id = ? AND student_id = ? AND booking_status != ?')
            .get(lesson.id, user.id, 'cancelled')
        : null;
      if (!booked && lesson) {
        // Check if general room access or deny unbooked student
        const anyBooking = db
          .prepare('SELECT id FROM bookings WHERE student_id = ? LIMIT 1')
          .get(user.id);
        if (!anyBooking) {
          ws.close(4003, 'Not enrolled in this classroom');
          return;
        }
      }
    } else if (user.role === 'teacher' && lesson && lesson.teacher_id !== user.id) {
      ws.close(4003, 'Only assigned teacher may host this classroom');
      return;
    }

    const client: RoomClient = {
      ws,
      userId: user.id,
      fullName: user.fullName,
      role: user.role,
      micOn: user.role === 'teacher',
      camOn: true,
      handRaised: false,
    };

    if (!rooms.has(roomId)) {
      rooms.set(roomId, new Set());
    }
    rooms.get(roomId)!.add(client);

    const state = ensureRoomState(roomId);
    ws.send(
      JSON.stringify({
        type: 'init',
        activePage: state.active_page,
        strokes: JSON.parse(state.strokes_json),
        chat: JSON.parse(state.chat_json),
        files: JSON.parse(state.files_json),
        startedAt: state.started_at,
        endedAt: state.ended_at,
        summary: state.summary,
        participants: getParticipantList(roomId),
      })
    );

    broadcastRoom(roomId, {
      type: 'participants',
      participants: getParticipantList(roomId),
    });

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(String(raw)) as Record<string, unknown>;
        const current = ensureRoomState(roomId);

        if (msg.type === 'stroke:add' && msg.stroke) {
          const strokes = JSON.parse(current.strokes_json) as Array<Record<string, unknown>>;
          const stroke = msg.stroke as Record<string, unknown>;
          if (!strokes.some((s) => s.id === stroke.id)) {
            strokes.push(stroke);
            db.prepare("UPDATE classroom_state SET strokes_json = ?, updated_at = datetime('now') WHERE room_id = ?").run(
              JSON.stringify(strokes),
              roomId
            );
            broadcastRoom(roomId, { type: 'stroke:add', stroke }, ws);
          }
        } else if (msg.type === 'stroke:undo') {
          const strokes = JSON.parse(current.strokes_json) as Array<Record<string, unknown>>;
          const page = Number(msg.page ?? current.active_page);
          const idx = [...strokes].reverse().findIndex((s) => Number(s.page ?? 0) === page);
          if (idx !== -1) {
            strokes.splice(strokes.length - 1 - idx, 1);
            db.prepare("UPDATE classroom_state SET strokes_json = ?, updated_at = datetime('now') WHERE room_id = ?").run(
              JSON.stringify(strokes),
              roomId
            );
            broadcastRoom(roomId, { type: 'strokes:replace', strokes });
          }
        } else if (msg.type === 'board:clear') {
          const page = Number(msg.page ?? current.active_page);
          const strokes = (JSON.parse(current.strokes_json) as Array<Record<string, unknown>>).filter(
            (s) => Number(s.page ?? 0) !== page
          );
          db.prepare("UPDATE classroom_state SET strokes_json = ?, updated_at = datetime('now') WHERE room_id = ?").run(
            JSON.stringify(strokes),
            roomId
          );
          broadcastRoom(roomId, { type: 'strokes:replace', strokes });
        } else if (msg.type === 'page:change') {
          const page = Math.max(0, Number(msg.page ?? 0));
          db.prepare("UPDATE classroom_state SET active_page = ?, updated_at = datetime('now') WHERE room_id = ?").run(
            page,
            roomId
          );
          broadcastRoom(roomId, { type: 'page:change', page }, ws);
        } else if (msg.type === 'chat:send' && typeof msg.text === 'string') {
          const chat = JSON.parse(current.chat_json) as Array<Record<string, unknown>>;
          const entry = {
            id: `${Date.now()}-${client.userId}`,
            userId: client.userId,
            senderName: client.fullName,
            role: client.role,
            text: msg.text.slice(0, 1000),
            createdAt: new Date().toISOString(),
          };
          chat.push(entry);
          db.prepare("UPDATE classroom_state SET chat_json = ?, updated_at = datetime('now') WHERE room_id = ?").run(
            JSON.stringify(chat),
            roomId
          );
          broadcastRoom(roomId, { type: 'chat:new', entry });
        } else if (msg.type === 'file:share' && typeof msg.name === 'string') {
          const files = JSON.parse(current.files_json) as Array<Record<string, unknown>>;
          const fileEntry = {
            id: `${Date.now()}`,
            name: msg.name,
            senderName: client.fullName,
            url: typeof msg.url === 'string' ? msg.url : '#',
            createdAt: new Date().toISOString(),
          };
          files.push(fileEntry);
          db.prepare("UPDATE classroom_state SET files_json = ?, updated_at = datetime('now') WHERE room_id = ?").run(
            JSON.stringify(files),
            roomId
          );
          broadcastRoom(roomId, { type: 'file:new', file: fileEntry });
        } else if (msg.type === 'media:toggle') {
          if (typeof msg.micOn === 'boolean') client.micOn = msg.micOn;
          if (typeof msg.camOn === 'boolean') client.camOn = msg.camOn;
          if (typeof msg.handRaised === 'boolean') client.handRaised = msg.handRaised;
          broadcastRoom(roomId, { type: 'participants', participants: getParticipantList(roomId) });
        } else if (msg.type === 'lesson:start' && (client.role === 'teacher' || client.role === 'admin')) {
          const startedAt = new Date().toISOString();
          db.prepare("UPDATE classroom_state SET started_at = ?, updated_at = datetime('now') WHERE room_id = ?").run(
            startedAt,
            roomId
          );
          if (lesson) {
            db.prepare("UPDATE lessons SET status = 'live' WHERE id = ?").run(lesson.id);
          }
          broadcastRoom(roomId, { type: 'lesson:started', startedAt });
        } else if (msg.type === 'lesson:end' && (client.role === 'teacher' || client.role === 'admin')) {
          const endedAt = new Date().toISOString();
          const summary = typeof msg.summary === 'string' ? msg.summary : '';
          db.prepare("UPDATE classroom_state SET ended_at = ?, summary = ?, updated_at = datetime('now') WHERE room_id = ?").run(
            endedAt,
            summary,
            roomId
          );
          if (lesson) {
            db.prepare("UPDATE lessons SET status = 'completed', summary = ? WHERE id = ?").run(summary, lesson.id);
            db.prepare("UPDATE bookings SET booking_status = 'completed' WHERE lesson_id = ? AND booking_status = 'confirmed'").run(lesson.id);
            // Move pending earnings for this completed lesson into available bucket
            db.prepare(`
              UPDATE teacher_earnings_ledger
              SET balance_bucket = 'available', eligibility_status = 'eligible', eligible_at = datetime('now')
              WHERE booking_id IN (SELECT id FROM bookings WHERE lesson_id = ?) AND balance_bucket = 'pending'
            `).run(lesson.id);
          }
          broadcastRoom(roomId, { type: 'lesson:ended', endedAt, summary });
        }
      } catch {
        // Ignore malformed messages
      }
    });

    ws.on('close', () => {
      const set = rooms.get(roomId);
      if (set) {
        set.delete(client);
        if (set.size === 0) {
          rooms.delete(roomId);
        } else {
          broadcastRoom(roomId, { type: 'participants', participants: getParticipantList(roomId) });
        }
      }
    });
  });
}
