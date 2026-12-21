import { Router } from 'express';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { AuthenticatedRequest, requireAuth } from '../auth.js';
import { createTwiggyMcpServer } from './tools.js';

export const mcpRouter = Router();

mcpRouter.use(requireAuth);

mcpRouter.post('/', async (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  const server = createTwiggyMcpServer(user.id);
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
  });

  res.on('close', () => {
    transport.close().catch(() => {});
    server.close().catch(() => {});
  });

  try {
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (err: any) {
    if (!res.headersSent) {
      res.status(500).json({
        jsonrpc: '2.0',
        error: { code: -32603, message: err?.message || 'Internal MCP server error' },
        id: null,
      });
    }
  }
});

mcpRouter.get('/', (_req, res) => {
  res.status(405).json({
    jsonrpc: '2.0',
    error: { code: -32000, message: 'Method not allowed. Use POST /mcp for Streamable HTTP.' },
    id: null,
  });
});

mcpRouter.delete('/', (_req, res) => {
  res.status(200).json({ ok: true });
});
