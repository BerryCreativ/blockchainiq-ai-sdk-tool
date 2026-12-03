// Runnable example: call the Blockchain IQ tools directly (no LLM or model key needed).
//
//   node examples/brief.mjs            free sample, then the brief WITHOUT paying (shows payment_required)
//   node --env-file=.env examples/brief.mjs --pay     pays $0.01 USDC on Base once for the market brief
//
// With --pay, AGENT_PRIVATE_KEY must be set (see .env.example). The key is read here, handed to
// the signer, and never printed.
import { privateKeyToAccount } from 'viem/accounts';
import { blockchainIqTools } from '../src/index.js';
import { signerFromViemAccount } from '../src/viem-signer.js';

const pay = process.argv.includes('--pay');
let signer;
if (pay) {
  const pk = process.env.AGENT_PRIVATE_KEY;
  if (!/^0x[0-9a-fA-F]{64}$/.test(pk ?? '')) {
    console.error('AGENT_PRIVATE_KEY must be set to a 0x-prefixed 32-byte hex key (copy .env.example to .env).');
    process.exit(1);
  }
  const account = privateKeyToAccount(pk);
  console.error(`paying from ${account.address} (one payment at most)`);
  signer = await signerFromViemAccount(account);
}

const tools = blockchainIqTools({ signer });
const opts = { toolCallId: 'example', messages: [] };

const sample = await tools.blockchainIqSample.execute({}, opts);
console.log('sample:', JSON.stringify(sample).slice(0, 300), '...');

const brief = await tools.blockchainIqBrief.execute({}, opts);
if (!brief.ok) {
  console.log('brief:', brief.error);
  process.exit(pay ? 1 : 0);
}
console.log('brief:', JSON.stringify(brief.data).slice(0, 600), '...');
if (brief.settlement) {
  console.log(`settled on ${brief.settlement.network}: ${brief.settlement.transaction}`);
  console.log(`https://basescan.org/tx/${brief.settlement.transaction}`);
}
