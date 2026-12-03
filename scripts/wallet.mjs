// Read-only helpers for the payer wallet. Neither command prints the key.
//
//   node scripts/wallet.mjs new      write a fresh throwaway key to ./.env (mode 600) and print only the address
//   node --env-file=.env scripts/wallet.mjs whoami     print the payer address and its USDC balance on Base
import { existsSync, writeFileSync } from 'node:fs';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';

const USDC_BASE = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913';
const cmd = process.argv[2];

if (cmd === 'new') {
  if (existsSync('.env')) { console.error('refused: .env already exists; not overwriting it'); process.exit(1); }
  const pk = generatePrivateKey();
  writeFileSync('.env', `AGENT_PRIVATE_KEY=${pk}\n`, { mode: 0o600, flag: 'wx' });
  console.log(JSON.stringify({ file: '.env', address: privateKeyToAccount(pk).address, note: 'Send a few cents of USDC on Base to this address (no ETH needed). The key stays in .env and is not printed.' }, null, 2));
} else if (cmd === 'whoami') {
  const pk = process.env.AGENT_PRIVATE_KEY;
  if (!/^0x[0-9a-fA-F]{64}$/.test(pk ?? '')) { console.error('AGENT_PRIVATE_KEY must be a 0x-prefixed 32-byte hex key'); process.exit(1); }
  const address = privateKeyToAccount(pk).address;
  const res = await fetch('https://mainnet.base.org', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_call', params: [{ to: USDC_BASE, data: '0x70a08231' + address.slice(2).toLowerCase().padStart(64, '0') }, 'latest'] }),
  });
  const j = await res.json();
  if (!res.ok || typeof j.result !== 'string') { console.error(`Base RPC error: ${JSON.stringify(j.error ?? res.status)}`); process.exit(1); }
  const atomic = BigInt(j.result);
  console.log(JSON.stringify({ address, network: 'Base mainnet (eip155:8453)', usdc: `${atomic / 1_000_000n}.${(atomic % 1_000_000n).toString().padStart(6, '0')}`, note: 'Base ETH is not needed: x402 payments are gasless for the payer.' }, null, 2));
} else {
  console.error('usage: node scripts/wallet.mjs new | whoami');
  process.exit(1);
}
