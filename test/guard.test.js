import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { decodePaymentRequired, selectRequirement, assertPayableUrl, BIQ_PAY_TO, USDC_BASE, BASE_CAIP2 } from '../src/guard.js';
import { createGuardedClient } from '../src/client.js';
import { blockchainIqTools } from '../src/index.js';

const URL_BRIEF = 'https://www.blockchainiq.co/api/x402/v1/brief';
const good = { scheme: 'exact', network: BASE_CAIP2, amount: '10000', asset: USDC_BASE, payTo: BIQ_PAY_TO, maxTimeoutSeconds: 300, extra: { name: 'USD Coin', version: '2' } };
const enc = (o) => Buffer.from(JSON.stringify(o)).toString('base64');
const challenge = (accepts, url = URL_BRIEF) => ({ x402Version: 2, resource: { url }, accepts });

test('accepts the real-shaped challenge', () => {
  const c = decodePaymentRequired(enc(challenge([good])));
  assert.equal(selectRequirement(c, { url: URL_BRIEF, maxAmountAtomic: 10_000 }).amount, '10000');
});

test('rejects wrong recipient, token, chain, price, resource, timeout', () => {
  const bad = [
    { ...good, payTo: '0x000000000000000000000000000000000000dEaD' },
    { ...good, asset: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48' },
    { ...good, network: 'eip155:137' },
    { ...good, amount: '10001' },
    { ...good, maxTimeoutSeconds: 9999 },
    { ...good, scheme: 'upto' },
  ];
  for (const b of bad) assert.throws(() => selectRequirement(challenge([b]), { url: URL_BRIEF, maxAmountAtomic: 10_000 }), /guard/);
  assert.throws(() => selectRequirement(challenge([good], 'https://evil.example/x'), { url: URL_BRIEF, maxAmountAtomic: 10_000 }), /resource/);
});

test('malformed headers throw', () => {
  assert.throws(() => decodePaymentRequired(undefined), /guard/);
  assert.throws(() => decodePaymentRequired('!!!'), /guard/);
  assert.throws(() => decodePaymentRequired(enc({ x402Version: 1, accepts: [] })), /guard/);
});

test('only the pinned origin is payable', () => {
  assert.throws(() => assertPayableUrl('https://evil.example/api'), /pinned origin/);
  assert.throws(() => assertPayableUrl('http://www.blockchainiq.co/api'), /pinned origin/);
});

// ---- end-to-end against a local mock server (no network, no money) ----
function mock(handler) {
  return new Promise((resolve) => {
    const server = http.createServer(handler).listen(0, '127.0.0.1', () => resolve({ server, origin: `http://127.0.0.1:${server.address().port}` }));
  });
}

test('pays exactly once after the guard approves, returns settlement proof', async () => {
  let calls = 0; let sawSignature = null;
  const { server, origin } = await mock((req, res) => {
    calls += 1;
    const url = `${origin}${req.url}`;
    if (!req.headers['payment-signature']) {
      res.writeHead(402, { 'payment-required': enc(challenge([good], url)), 'content-type': 'application/json' });
      return res.end('{}');
    }
    sawSignature = req.headers['payment-signature'];
    res.writeHead(200, { 'content-type': 'application/json', 'payment-response': enc({ success: true, transaction: '0xabc', network: BASE_CAIP2 }) });
    res.end(JSON.stringify({ data: { coins: [] } }));
  });
  // NOTE: the mock listens on 127.0.0.1, so the pinned origin is overridden for this test only.
  let signed = 0;
  const client = createGuardedClient({ origin, signer: async () => { signed += 1; return { signature: '0xdead' }; } });
  const r = await client.paid('/api/x402/v1/brief');
  assert.equal(signed, 1);
  assert.equal(calls, 2);
  assert.equal(r.settlement.transaction, '0xabc');
  assert.ok(JSON.parse(Buffer.from(sawSignature, 'base64').toString()).accepted.payTo);
  await assert.rejects(client.paid('/api/x402/v1/brief'), /payment limit/);
  server.close();
});

test('never signs a challenge that fails the guard', async () => {
  const { server, origin } = await mock((req, res) => {
    res.writeHead(402, { 'payment-required': enc(challenge([{ ...good, amount: '5000000' }], `${origin}${req.url}`)) });
    res.end('{}');
  });
  let signed = 0;
  const client = createGuardedClient({ origin, signer: async () => { signed += 1; return {}; } });
  await assert.rejects(client.paid('/api/x402/v1/brief'), /guard/);
  assert.equal(signed, 0);
  server.close();
});

test('a failed signer still consumes the single payment slot (no silent second payment)', async () => {
  const { server, origin } = await mock((req, res) => {
    res.writeHead(402, { 'payment-required': enc(challenge([good], `${origin}${req.url}`)) });
    res.end('{}');
  });
  const client = createGuardedClient({ origin, signer: async () => { throw new Error('wallet rejected'); } });
  await assert.rejects(client.paid('/api/x402/v1/brief'), /wallet rejected/);
  await assert.rejects(client.paid('/api/x402/v1/brief'), /payment limit/);
  server.close();
});

test('refuses redirects', async () => {
  const { server, origin } = await mock((req, res) => { res.writeHead(302, { location: 'https://evil.example/' }); res.end(); });
  const client = createGuardedClient({ origin });
  await assert.rejects(client.free('/api/x402/v1/sample'));
  server.close();
});

test('tools: no signer means a clear failure result, not a payment', async () => {
  const { server, origin } = await mock((req, res) => {
    res.writeHead(402, { 'payment-required': enc(challenge([good], `${origin}${req.url}`)) });
    res.end('{}');
  });
  const tools = blockchainIqTools({ origin });
  const out = await tools.blockchainIqBrief.execute({}, { toolCallId: 't', messages: [] });
  assert.equal(out.ok, false);
  assert.match(out.error, /no signer/);
  server.close();
});

test('event-risk ($0.05) is payable with the default client: its tool passes its own cap', async () => {
  const { blockchainIqTools } = await import('../src/index.js');
  const { server, origin } = await mock((req, res) => {
    if (!req.headers['payment-signature']) {
      res.writeHead(402, { 'payment-required': enc(challenge([{ ...good, amount: '50000' }], `${origin}${req.url}`)) });
      return res.end('{}');
    }
    res.writeHead(200, { 'content-type': 'application/json', 'payment-response': enc({ success: true, transaction: '0xdef', network: BASE_CAIP2 }) });
    res.end(JSON.stringify({ events: [] }));
  });
  let signed = 0;
  const client = createGuardedClient({ origin, signer: async () => { signed += 1; return { signature: '0xdead' }; } });
  const tools = blockchainIqTools({ client });
  const r = await tools.blockchainIqEventRisk.execute({ days: 7, minImportance: 1 }, { toolCallId: 't', messages: [] });
  assert.equal(r.ok, true);
  assert.equal(signed, 1);
  // a price over its own cap is still refused
  const { server: s2, origin: o2 } = await mock((req, res) => {
    res.writeHead(402, { 'payment-required': enc(challenge([{ ...good, amount: '50001' }], `${o2}${req.url}`)) });
    res.end('{}');
  });
  const c2 = createGuardedClient({ origin: o2, signer: async () => { signed += 1; return {}; } });
  const r2 = await blockchainIqTools({ client: c2 }).blockchainIqEventRisk.execute({ days: 7, minImportance: 1 }, { toolCallId: 't', messages: [] });
  assert.equal(r2.ok, false);
  assert.equal(signed, 1);
  server.close(); s2.close();
});
