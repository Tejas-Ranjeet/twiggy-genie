import crypto from 'node:crypto';
import { Router } from 'express';
import { AuthenticatedRequest, requireAuth } from '../auth.js';
import { getDb } from '../db.js';
import { runGenieTurn, type ChatTurnMessage } from '../agent/genie.js';
import { orderEvents } from '../services/commerce.js';

export const chatRouter = Router();

chatRouter.use(requireAuth);

interface ChatSessionRow {
  id: string;
  user_id: string;
  messages_json: string;
  pending_confirmation_id: string | null;
  updated_at: string;
}

function getSessionById(userId: string, sessionId?: string): {
  id: string;
  messages: ChatTurnMessage[];
  pendingConfirmationId: string | null;
  updatedAt: string;
} {
  const db = getDb();
  let row: ChatSessionRow | undefined;

  if (sessionId) {
    row = db
      .prepare('SELECT * FROM chat_sessions WHERE id = ? AND user_id = ?')
      .get(sessionId, userId) as unknown as ChatSessionRow | undefined;
  }

  if (!row) {
    row = db
      .prepare('SELECT * FROM chat_sessions WHERE user_id = ? ORDER BY updated_at DESC LIMIT 1')
      .get(userId) as unknown as ChatSessionRow | undefined;
  }

  if (row) {
    return {
      id: row.id,
      messages: JSON.parse(row.messages_json || '[]'),
      pendingConfirmationId: row.pending_confirmation_id,
      updatedAt: row.updated_at,
    };
  }

  return createNewSession(userId);
}

function createNewSession(userId: string) {
  const db = getDb();
  const id = `sess_${crypto.randomBytes(6).toString('hex')}`;
  const now = new Date().toISOString();
  db.prepare(
    'INSERT INTO chat_sessions (id, user_id, messages_json, pending_confirmation_id, updated_at) VALUES (?, ?, ?, ?, ?)'
  ).run(id, userId, '[]', null, now);
  return { id, messages: [] as ChatTurnMessage[], pendingConfirmationId: null, updatedAt: now };
}

function saveSession(
  sessionId: string,
  messages: ChatTurnMessage[],
  pendingConfirmationId: string | null
): void {
  const db = getDb();
  db.prepare(
    'UPDATE chat_sessions SET messages_json = ?, pending_confirmation_id = ?, updated_at = ? WHERE id = ?'
  ).run(JSON.stringify(messages.slice(-40)), pendingConfirmationId, new Date().toISOString(), sessionId);
}

const GENERIC_GREETINGS = /^(hi+|hello+|hey+|hlo+|yo+|sup+|namaste|hola|good\s*(morning|afternoon|evening|night)|test|ok|okay|thanks?|thank\s*you)[!.?\s]*$/i;

function deriveSessionTitle(msgs: ChatTurnMessage[]): string {
  if (msgs.length === 0) return 'New conversation';
  const userMsgs = msgs.filter((m) => m.role === 'user');
  const meaningful = userMsgs.find((m) => {
    const t = m.content.trim();
    return t.length > 3 && !GENERIC_GREETINGS.test(t) && !/^\d+$/.test(t);
  });
  const chosen = meaningful?.content.trim() || userMsgs[0]?.content.trim() || '';
  if (!chosen) return 'New conversation';
  const clean = chosen.replace(/\s+/g, ' ');
  const capped = clean.length > 52 ? `${clean.slice(0, 49).trim()}…` : clean;
  return capped.charAt(0).toUpperCase() + capped.slice(1);
}

// List all saved chat sessions for the user
chatRouter.get('/chat/sessions', (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const rows = db
    .prepare('SELECT * FROM chat_sessions WHERE user_id = ? ORDER BY updated_at DESC LIMIT 50')
    .all(req.user!.id) as unknown as ChatSessionRow[];

  const sessions = rows.map((r) => {
    const msgs: ChatTurnMessage[] = JSON.parse(r.messages_json || '[]');
    return {
      id: r.id,
      title: deriveSessionTitle(msgs),
      message_count: msgs.length,
      updated_at: r.updated_at,
    };
  });

  res.json({ sessions });
});

// Create a brand-new chat session while keeping old ones
chatRouter.post('/chat/sessions', (req: AuthenticatedRequest, res) => {
  const session = createNewSession(req.user!.id);
  res.status(201).json({
    session_id: session.id,
    messages: [],
    pending_confirmation_id: null,
  });
});

// Delete a specific session
chatRouter.delete('/chat/sessions/:id', (req: AuthenticatedRequest, res) => {
  const db = getDb();
  db.prepare('DELETE FROM chat_sessions WHERE id = ? AND user_id = ?').run(
    String(req.params.id),
    req.user!.id
  );
  res.json({ ok: true });
});

chatRouter.get('/chat/history', (req: AuthenticatedRequest, res) => {
  const sessionId = typeof req.query.session_id === 'string' ? req.query.session_id : undefined;
  const session = getSessionById(req.user!.id, sessionId);
  res.json({
    session_id: session.id,
    messages: session.messages,
    pending_confirmation_id: session.pendingConfirmationId,
  });
});

chatRouter.delete('/chat/history', (req: AuthenticatedRequest, res) => {
  // Preserve previous conversations by starting a new session instead of wiping old history
  const session = createNewSession(req.user!.id);
  res.json({ ok: true, session_id: session.id });
});

// Streaming SSE chat endpoint (G1)
chatRouter.post('/chat', async (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
  if (!message) {
    res.status(400).json({ error: 'message is required' });
    return;
  }

  const reqSessionId = typeof req.body?.session_id === 'string' ? req.body.session_id : undefined;
  const session = getSessionById(user.id, reqSessionId);
  const stream = req.body?.stream !== false;

  if (!stream) {
    try {
      const result = await runGenieTurn(user, session.messages, message, {
        pendingConfirmationId: session.pendingConfirmationId,
      });
      const updatedMessages: ChatTurnMessage[] = [
        ...session.messages,
        { role: 'user', content: message },
        { role: 'assistant', content: result.reply },
      ];
      saveSession(session.id, updatedMessages, result.pending_confirmation_id);
      res.json({ ...result, session_id: session.id });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Agent error' });
    }
    return;
  }

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  const emit = (event: string, data: unknown) => {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  try {
    const result = await runGenieTurn(user, session.messages, message, {
      pendingConfirmationId: session.pendingConfirmationId,
      callbacks: {
        onToolStart: (item) => emit('tool_start', item),
        onToolResult: (item) => emit('tool_result', item),
        onToken: (text) => emit('token', { text }),
        onCart: (cart) => emit('cart', cart),
        onOrder: (order) => emit('order', order),
      },
    });

    const updatedMessages: ChatTurnMessage[] = [
      ...session.messages,
      { role: 'user', content: message },
      { role: 'assistant', content: result.reply },
    ];
    saveSession(session.id, updatedMessages, result.pending_confirmation_id);

    emit('done', { ...result, session_id: session.id });
    res.end();
  } catch (err: any) {
    emit('error', { error: err?.message || 'Agent error' });
    res.end();
  }
});

// G3: User-wide live order status stream pushed into the chat UI
chatRouter.get('/orders/stream/live', (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  const listener = (order: unknown) => {
    res.write(`event: order_update\ndata: ${JSON.stringify(order)}\n\n`);
  };
  const eventName = `user:${user.id}:order`;
  orderEvents.on(eventName, listener);

  const heartbeat = setInterval(() => {
    res.write(': keepalive\n\n');
  }, 15000);

  req.on('close', () => {
    clearInterval(heartbeat);
    orderEvents.off(eventName, listener);
  });
});
