// Counts live in this process only. Easy to read, but two servers
// do not know about each other's counts. Compare with redisStore.js.
class MemoryStore {
  constructor() {
    this.name = 'memory';
    this.data = new Map();
    this.config = null;
  }

  async getConfig() {
    return this.config;
  }

  async setConfig(config) {
    this.config = config;
    this.data.clear();
  }

  async check(client, { algorithm, limit, windowMs }) {
    const now = Date.now();
    return algorithm === 'fixed-window'
      ? this.fixedWindow(client, limit, windowMs, now)
      : this.tokenBucket(client, limit, windowMs, now);
  }

  // Bucket starts full. Each request takes 1 token. Tokens refill steadily.
  tokenBucket(client, limit, windowMs, now) {
    const refillPerMs = limit / windowMs;
    const bucket = this.data.get(client) || { tokens: limit, last: now };
    bucket.tokens = Math.min(limit, bucket.tokens + (now - bucket.last) * refillPerMs);
    bucket.last = now;

    const allowed = bucket.tokens >= 1;
    if (allowed) bucket.tokens -= 1;
    this.data.set(client, bucket);

    return {
      allowed,
      remaining: Math.floor(bucket.tokens),
      retryAfterMs: allowed ? 0 : Math.ceil((1 - bucket.tokens) / refillPerMs),
    };
  }

  // Count requests in the current window. Count resets when the window ends.
  fixedWindow(client, limit, windowMs, now) {
    let win = this.data.get(client);
    if (!win || now >= win.resetAt) win = { count: 0, resetAt: now + windowMs };

    const allowed = win.count < limit;
    if (allowed) win.count += 1;
    this.data.set(client, win);

    return {
      allowed,
      remaining: limit - win.count,
      retryAfterMs: allowed ? 0 : win.resetAt - now,
    };
  }
}

module.exports = MemoryStore;
