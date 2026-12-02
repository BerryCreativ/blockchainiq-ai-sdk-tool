import test from 'node:test';
import assert from 'node:assert/strict';
import { privateKeyToAccount, generatePrivateKey } from 'viem/accounts';
import { signerFromViemAccount } from '../src/viem-signer.js';
import { USDC_BASE, BIQ_PAY_TO, BASE_CAIP2 } from '../src/guard.js';

// Offline: signs an EIP-3009 authorization with a random throwaway key. No network, no funds, key never stored.
test('viem signer produces an EIP-3009 authorization for the exact requirement', async () => {
  const account = privateKeyToAccount(generatePrivateKey());
  const sign = await signerFromViemAccount(account);
  const requirements = { scheme: 'exact', network: BASE_CAIP2, amount: '10000', asset: USDC_BASE, payTo: BIQ_PAY_TO, maxTimeoutSeconds: 300, extra: { name: 'USD Coin', version: '2' } };
  const payload = await sign({ requirements });
  assert.equal(payload.authorization.to, BIQ_PAY_TO);
  assert.equal(payload.authorization.value, '10000');
  assert.equal(payload.authorization.from, account.address);
  assert.match(payload.signature, /^0x[0-9a-f]{130}$/);
});
