// Small load balancer. Serves the playground page and sends API requests
// to server-A and server-B in turn. (Nginx would do this job in production.)
const express = require('express');
const path = require('path');
const { randomUUID } = require('crypto');

const PORT = Number(process.env.PORT || 3000);
const SERVERS = ['http://127.0.0.1:3001', 'http://127.0.0.1:3002'];
const COPY_HEADERS = [
  'x-served-by', 'x-ratelimit-limit', 'x-ratelimit-remaining', 'x-ratelimit-status', 'retry-after',
];
let turn = 0;

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, '..', 'public')));

async function relay(upstream, res) {
  for (const name of COPY_HEADERS) {
    const value = upstream.headers.get(name);
    if (value) res.set(name, value);
  }
  res.status(upstream.status).json(await upstream.json());
}

app.get('/api/test', async (req, res) => {
  const server = SERVERS[turn++ % SERVERS.length];
  try {
    const headers = { 'x-api-key': req.get('x-api-key') || '' };
    await relay(await fetch(`${server}/api/test`, { headers }), res);
  } catch {
    res.status(502).json({ error: 'API server is not reachable' });
  }
});

app.get('/config', async (req, res) => {
  try {
    await relay(await fetch(`${SERVERS[0]}/config`), res);
  } catch {
    res.status(502).json({ error: 'API server is not reachable' });
  }
});

// Send new settings to every server, because in memory mode each keeps its own copy.
app.post('/config', async (req, res) => {
  const body = JSON.stringify({ ...req.body, version: randomUUID() });
  try {
    const replies = await Promise.all(SERVERS.map((server) =>
      fetch(`${server}/config`, {
        method: 'POST', headers: { 'content-type': 'application/json' }, body,
      })));
    await relay(replies.find((reply) => !reply.ok) || replies[0], res);
  } catch {
    res.status(502).json({ error: 'API server is not reachable' });
  }
});

app.listen(PORT, '127.0.0.1', () => {
  console.log(`Playground: http://localhost:${PORT}`);
});
