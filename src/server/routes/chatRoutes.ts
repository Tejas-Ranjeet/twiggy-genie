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

function getOrCreateSession(userId: string): {
  id: string;
  messages: ChatTurnMessage[];
  pendingConfirmationId: string | null;
} {
  const db = getDb();
  const row = db
    .prepare('SELECT * FROM chat_sessions WHERE user_id = ? ORDER BY updated_at DESC LIMIT 1')
    .get(userId) as ChatSessionRow | undefined;

  if (row) {
    return {
      id: row.id,
      messages: JSON.parse(row.messages_json || '[]'),
      pendingConfirmationId: row.pending_confirmation_id,
    };
  }

  const id = `sess_${userId}`;
  db.prepare(
    'INSERT INTO chat_sessions (id, user_id, messages_json, pending_confirmation_id, updated_at) VALUES (?, ?, ?, ?, ?)'
  ).run(id, userId, '[]', null, new Date().toISOString());

  return { id, messages: [], pendingConfirmationId: null };
}

function saveSession(
  sessionId: string,
  messages: ChatTurnMessage[],
  pendingConfirmationId: string | null
): void {
  const db = getDb();
  db.prepare(
    'UPDATE chat_sessions SET messages_json = ?, pending_confirmation_id = ?, updated_at = ? WHERE id = ?'
  ).run(JSON.stringify(messages.slice(-30)), pendingConfirmationId, new Date().toISOString(), sessionId);
}

chatRouter.get('/chat/history', (req: AuthenticatedRequest, res) => {
  const session = getOrCreateSession(req.user!.id);
  res.json({ messages: session.messages, pending_confirmation_id: session.pendingConfirmationId });
});

chatRouter.delete('/chat/history', (req: AuthenticatedRequest, res) => {
  const session = getOrCreateSession(req.user!.id);
  saveSession(session.id, [], null);
  res.json({ ok: true });
});

// Streaming SSE chat endpoint (G1)
chatRouter.post('/chat', async (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
  if (!message) {
    res.status(400).json({ error: 'message is required' });
    return;
  }

  const session = getOrCreateSession(user.id);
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
      res.json(result);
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

    emit('done', result);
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
