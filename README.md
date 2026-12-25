# Distributed Rate Limiter + API Playground

A Node.js rate limiter shared by two API servers through Redis, with a web page to test it.

```
Browser (playground) -> Gateway :3000 -> server-A :3001 -> Redis
                                      -> server-B :3002 -> Redis
```

## Run

Needs Node.js 18 or newer.

```
npm install
npm start
```

Open http://localhost:3000. This is memory mode: no Redis, and each server counts alone.

For the distributed version, install Docker and run:

```
docker compose up -d
npm run start:redis
```

Run the tests from a second terminal while the project is running:

```
npm test
```

## See the difference

Set the limit to 10 and send a burst of 40.

| Mode | Allowed | Why |
|---|---|---|
| `npm start` | 20 | Each server allows 10 |
| `npm run start:redis` | 10 | Both servers share one count |

## Files

| File | Job |
|---|---|
| `src/rateLimiter.js` | Middleware: allow the request or return 429 |
| `src/redisStore.js` | Shared counts, using atomic Lua scripts |
| `src/memoryStore.js` | Same algorithms in plain JavaScript |
| `src/server.js` | The API being protected |
| `src/gateway.js` | Load balancer, also serves the page |
| `public/index.html` | The playground |

## Algorithms

- **Token bucket:** the bucket starts full, each request takes a token, and tokens refill steadily. Allows short bursts.
- **Fixed window:** counts requests and resets when the window ends. Simple, but a client can send up to double the limit around a reset.

## If Redis goes down

Requests are let through by default (fail open). Set the environment variable `FAIL_MODE=closed` to return 503 instead.

## Before real use

This is a demo. The API keys are hardcoded and `/config` has no login. Fix both before putting it online.
