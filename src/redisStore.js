// Counts live in Redis, so every server sees the same numbers.
// Each check is a Lua script: Redis runs it as ONE step, so two servers
// can never read the same count at the same moment and both say "allowed".
const { createClient } = require('redis');

const TOKEN_BUCKET = `
local limit    = tonumber(ARGV[1])
local windowMs = tonumber(ARGV[2])
local t   = redis.call('TIME')                 -- Redis clock, same for all servers
local now = t[1] * 1000 + math.floor(t[2] / 1000)
local refillPerMs = limit / windowMs

local saved  = redis.call('HMGET', KEYS[1], 'tokens', 'last')
local tokens = tonumber(saved[1]) or limit
local last   = tonumber(saved[2]) or now
tokens = math.min(limit, tokens + math.max(0, now - last) * refillPerMs)

local allowed, retryAfter = 0, 0
if tokens >= 1 then
  allowed = 1
  tokens = tokens - 1
else
  retryAfter = math.ceil((1 - tokens) / refillPerMs)
end

redis.call('HSET', KEYS[1], 'tokens', tostring(tokens), 'last', tostring(now))
redis.call('PEXPIRE', KEYS[1], windowMs)       -- idle clients clean themselves up
return { allowed, math.floor(tokens), retryAfter }
`;

const FIXED_WINDOW = `
local limit    = tonumber(ARGV[1])
local windowMs = tonumber(ARGV[2])
local count = tonumber(redis.call('GET', KEYS[1])) or 0

if count >= limit then
  return { 0, 0, redis.call('PTTL', KEYS[1]) }
end
count = redis.call('INCR', KEYS[1])
if count == 1 then redis.call('PEXPIRE', KEYS[1], windowMs) end
return { 1, limit - count, 0 }
`;

class RedisStore {
  constructor(url) {
    this.name = 'redis';
    // disableOfflineQueue: if Redis is down, fail at once instead of hanging.
    this.redis = createClient({ url, disableOfflineQueue: true });
    this.redis.on('error', (err) => {
      if (!this.warned) console.error('Redis problem:', err.message || err.code);
      this.warned = true;
    });
    this.redis.on('ready', () => {
      this.warned = false;
      console.log('Redis connected');
    });
    this.redis.connect().catch(() => {}); // keeps retrying in the background
  }

  async getConfig() {
    const raw = await this.redis.get('rl:config');
    return raw ? JSON.parse(raw) : null;
  }

  async setConfig(config) {
    await this.redis.set('rl:config', JSON.stringify(config));
  }

  async check(client, { algorithm, limit, windowMs, version }) {
    const script = algorithm === 'fixed-window' ? FIXED_WINDOW : TOKEN_BUCKET;
    // The version is in the key, so saving new settings starts fresh counts.
    const key = `rl:${version}:${algorithm}:${client}`;
    const [allowed, remaining, retryAfterMs] = await this.redis.eval(script, {
      keys: [key],
      arguments: [String(limit), String(windowMs)],
    });
    return { allowed: allowed === 1, remaining, retryAfterMs };
  }
}

module.exports = RedisStore;
