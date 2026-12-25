// Express middleware: runs before the API and decides allow (next) or block (429).
const DEFAULT_CONFIG = {
  algorithm: 'token-bucket',
  limit: 10,
  windowMs: 60000,
  version: 'default',
};

function rateLimiter(store) {
  return async (req, res, next) => {
    let result;
    let config;
    try {
      config = (await store.getConfig()) || DEFAULT_CONFIG;
      result = await store.check(req.client_id, config);
    } catch (err) {
      // Redis is down. "open" = let requests through, "closed" = block them.
      if (process.env.FAIL_MODE === 'closed') {
        return res.status(503).json({ error: 'Rate limiter unavailable' });
      }
      res.set('X-RateLimit-Status', 'unavailable');
      return next();
    }

    res.set('X-RateLimit-Limit', String(config.limit));
    res.set('X-RateLimit-Remaining', String(result.remaining));
    if (result.allowed) return next();

    const seconds = Math.max(1, Math.ceil(result.retryAfterMs / 1000));
    res.set('Retry-After', String(seconds));
    res.status(429).json({ error: 'Too Many Requests', retryAfterSeconds: seconds });
  };
}

module.exports = { rateLimiter, DEFAULT_CONFIG };
