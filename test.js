// Start the project first, then in another terminal: npm test
const BASE = 'http://127.0.0.1:3000';

const setConfig = (config) =>
  fetch(`${BASE}/config`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(config),
  });

async function burst(n, key = 'demo-key-1') {
  const replies = await Promise.all(Array.from({ length: n }, () =>
    fetch(`${BASE}/api/test`, { headers: { 'x-api-key': key } })));
  return replies.map((r) => r.status);
}

const countOf = (statuses, code) => statuses.filter((s) => s === code).length;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

let failed = 0;
function check(name, actual, expected) {
  const ok = actual === expected;
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}: got ${actual}, expected ${expected}`);
}

async function main() {
  const { store } = await (await fetch(`${BASE}/config`)).json();
  const servers = store === 'redis' ? 1 : 2; // memory mode: each server has its own limit
  console.log(`Store: ${store}\n`);

  for (const algorithm of ['token-bucket', 'fixed-window']) {
    await setConfig({ algorithm, limit: 10, windowMs: 60000 });
    const statuses = await burst(40);
    check(`${algorithm}, 40 at once, allowed`, countOf(statuses, 200), 10 * servers);
    check(`${algorithm}, 40 at once, blocked`, countOf(statuses, 429), 40 - 10 * servers);
    check(`${algorithm}, other user not affected`, countOf(await burst(2, 'demo-key-2'), 200), 2);

    await setConfig({ algorithm, limit: 4, windowMs: 2000 });
    await burst(20);
    await sleep(2200);
    check(`${algorithm}, allowed again after the window`, countOf(await burst(20), 200), 4 * servers);
  }

  check('wrong key gets 401', (await burst(1, 'nope'))[0], 401);
  check('bad settings get 400', (await setConfig({ algorithm: 'x', limit: 0 })).status, 400);
  await setConfig({ algorithm: 'token-bucket', limit: 10, windowMs: 60000 });

  console.log(failed ? `\n${failed} failed` : '\nAll passed');
  process.exitCode = failed ? 1 : 0;
}

main().catch(() => {
  console.error('Could not reach the project. Run "npm start" first.');
  process.exitCode = 1;
});
