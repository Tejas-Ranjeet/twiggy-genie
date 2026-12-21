import 'dotenv/config';
import { createApp } from './app.js';

const port = Number(process.env.PORT || 3000);
const app = createApp();

app.listen(port, () => {
  console.log(`Twiggy Genie server running at http://localhost:${port}`);
  console.log(`MCP Streamable HTTP endpoint at http://localhost:${port}/mcp`);
});
