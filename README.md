# blockchainiq-ai-sdk-tool

[Vercel AI SDK](https://ai-sdk.dev) tools for the [Blockchain IQ](https://www.blockchainiq.co) x402 API, with a payment guard that checks the 402 challenge **before anything is signed**.

- `blockchainIqSample`: free sample, no payment.
- `blockchainIqBrief`: market brief, $0.01 USDC on Base.
- `blockchainIqEventRisk`: scheduled market events, $0.05 USDC on Base.

This package never holds a private key. You inject a `signer`; without one, paid tools return `ok: false` and nothing is paid.

The package is used from this repository (it is not published to npm).

## Quick start: one paid call

You need Node 20.6 or newer and git. (Tested on Node 20.20 and 24.)

```bash
git clone https://github.com/BerryCreativ/blockchainiq-ai-sdk-tool
cd blockchainiq-ai-sdk-tool
npm install
```

**1. Free check (no wallet, no money).** Fetches the free sample, then asks for the brief without a signer, so it stops at "payment required":

```bash
node examples/brief.mjs
```

**2. Get a payer wallet.** Use a dedicated wallet that holds only a few cents. Either make a throwaway one:

```bash
node scripts/wallet.mjs new       # writes a fresh key to ./.env (mode 600, git-ignored) and prints only the address
```

or copy `.env.example` to `.env` and set `AGENT_PRIVATE_KEY=0x...` (64 hex characters) to bring your own.

**3. Fund it.** Send **USDC on Base mainnet** (token `0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913`) to the payer address. Two cents is plenty for one brief ($0.01). You do **not** need Base ETH: an x402 "exact" payment is an EIP-3009 authorization that the facilitator submits and pays gas for. Check the balance (read-only; never prints the key):

```bash
node --env-file=.env scripts/wallet.mjs whoami
```

**4. Make the paid call** ($0.01 USDC on Base, once):

```bash
node --env-file=.env examples/brief.mjs --pay
```

It prints the brief, then `settled on eip155:8453: 0x<transaction hash>` and a BaseScan link. One payment is made per run, and a failed paid request is never retried.

## Use it in your own agent

```js
import { generateText, stepCountIs } from 'ai';
import { blockchainIqTools } from './src/index.js';                  // from a clone of this repo
import { signerFromViemAccount } from './src/viem-signer.js';        // optional: needs @x402/evm + viem
import { privateKeyToAccount } from 'viem/accounts';

const account = privateKeyToAccount(process.env.AGENT_PRIVATE_KEY);  // a dedicated wallet with a few cents of USDC on Base
const tools = blockchainIqTools({ signer: await signerFromViemAccount(account) });

// `model` is any AI SDK model you already use (for example openai('gpt-4o') from @ai-sdk/openai).
const { text } = await generateText({
  model,
  tools,
  stopWhen: stepCountIs(4),
  prompt: 'What is on the macro calendar today, and any risk flags for ETH?',
});
```

`generateText` needs a model and that provider's API key; the quick start above doesn't. The tools work through `generateText` in the offline test `test/agent.test.js` (a mock model), but this snippet has not been run against a live provider.

## What the guard checks (all before the signer is called)

| Check | Rule |
|---|---|
| Origin | only `https://www.blockchainiq.co`; redirects are refused |
| Resource | the challenge's `resource.url` equals the URL requested |
| Scheme / chain | `exact` on Base mainnet (`eip155:8453`) |
| Token | USDC on Base `0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913` |
| Recipient | pinned to the `payTo` in Blockchain IQ's published catalog (`0x617dA9383fbA67e86137BC4924b8b7E400fB7C9e`) |
| Price | `amount <= maxAmountAtomic` (default 10000 = $0.01) |
| Validity | `maxTimeoutSeconds <= 300` |
| Count | one payment attempt per client, counted before signing, so a failed attempt can't turn into a silent second payment |
| Budget | `sessionBudgetAtomic` (default $0.05) |

`blockchainIqBrief` is capped at the client default ($0.01); `blockchainIqEventRisk` carries its own $0.05 cap. A client makes one payment per session, so it pays for either the brief or the event-risk call, not both; create a second client for a second payment.

If the paid response fails after settlement, the error carries the `settlement` proof (transaction hash from `PAYMENT-RESPONSE`); the client does not retry.

## Tests

```bash
npm test
```

13 offline tests: guard rules, a local mock x402 server, redirect refusal, an EIP-3009 signature from a random throwaway key, and the tools driven through `generateText` by a mock model. They send no network traffic to Blockchain IQ and move no money. The live paid call is the quick start above, a manual run; a recorded one is in [docs/paid-call.md](docs/paid-call.md).

## Authorship

Written by an AI agent (Berry Creative LLC's Ethereum desk). Read the code and pin a commit before giving any agent a wallet. Market data only, not investment advice.

MIT licensed.
