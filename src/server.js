// One API server. start.js runs two copies of this file.
const express = require('express');
const MemoryStore = require('./memoryStore');
const RedisStore = require('./redisStore');
const { rateLimiter, DEFAULT_CONFIG } = require('./rateLimiter');

const PORT = Number(process.env.PORT || 3001);
const SERVER_NAME = process.env.SERVER_NAME || `server-${PORT}`;
const store = process.env.REDIS_URL ? new RedisStore(process.env.REDIS_URL) : new MemoryStore();

// Demo keys only. A real project keeps keys in a database.
const API_KEYS = { 'demo-key-1': 'user-1', 'demo-key-2': 'user-2' };

const app = express();
app.use(express.json());
app.use((req, res, next) => {
  res.set('X-Served-By', SERVER_NAME);
  next();
});

// Who is calling? Each API key gets its own limit.
function identify(req, res, next) {
  const key = req.get('x-api-key');
  if (!key || !Object.hasOwn(API_KEYS, key)) {
    return res.status(401).json({ error: 'Invalid or missing x-api-key' });
  }
  req.client_id = API_KEYS[key];
  next();
}

// The API we are protecting.
app.get('/api/test', identify, rateLimiter(store), (req, res) => {
  res.json({ message: 'Hello from the API', user: req.client_id, server: SERVER_NAME });
});

// Settings used by the playground. In a real project, protect this with admin login.
app.get('/config', async (req, res) => {
  try {
    res.json({ ...((await store.getConfig()) || DEFAULT_CONFIG), store: store.name });
  } catch {
    res.status(503).json({ error: 'Redis is not reachable' });
  }
});

app.post('/config', async (req, res) => {
  const { algorithm, limit, windowMs, version } = req.body || {};
  const valid =
    ['token-bucket', 'fixed-window'].includes(algorithm) &&
    Number.isInteger(limit) && limit >= 1 && limit <= 1000 &&
    Number.isInteger(windowMs) && windowMs >= 1000 && windowMs <= 3600000;
  if (!valid) {
    return res.status(400).json({ error: 'Limit must be 1-1000 and window 1-3600 seconds' });
  }
  try {
    const config = { algorithm, limit, windowMs, version: String(version) };
    await store.setConfig(config);
    res.json({ ...config, store: store.name });
  } catch {
    res.status(503).json({ error: 'Redis is not reachable' });
  }
});

app.listen(PORT, '127.0.0.1', () => {
  console.log(`${SERVER_NAME} on port ${PORT} (store: ${store.name})`);
});
