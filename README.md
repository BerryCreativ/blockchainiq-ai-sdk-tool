# blockchainiq-ai-sdk-tool

Vercel AI SDK tools for the [Blockchain IQ](https://www.blockchainiq.co) x402 API, with a payment guard that checks the 402 challenge **before anything is signed**.

- `blockchainIqSample` — free sample, no payment.
- `blockchainIqBrief` — market brief, $0.01 USDC on Base.
- `blockchainIqEventRisk` — scheduled market events, $0.05 USDC on Base.

This package never holds a private key. You inject a `signer`; without one, paid tools return a clear `ok: false` result and nothing is paid.

## Install and use

```js
import { generateText } from 'ai';
import { blockchainIqTools } from 'blockchainiq-ai-sdk-tool';
import { signerFromViemAccount } from 'blockchainiq-ai-sdk-tool/viem-signer'; // optional: needs @x402/evm + viem
import { privateKeyToAccount } from 'viem/accounts';

// A dedicated wallet holding a few cents of USDC on Base. "exact" x402 payments need no ETH for gas.
const account = privateKeyToAccount(process.env.AGENT_PRIVATE_KEY);
const tools = blockchainIqTools({ signer: await signerFromViemAccount(account) });

const { text } = await generateText({ model, tools, prompt: 'What is on the macro calendar today, and any risk flags for ETH?' });
```

## What the guard checks (all before the signer is called)

| Check | Rule |
|---|---|
| Origin | only `https://www.blockchainiq.co`; redirects are refused |
| Resource | the challenge's `resource.url` equals the URL requested |
| Scheme / chain | `exact` on Base mainnet (`eip155:8453`) |
| Token | USDC on Base `0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913` |
| Recipient | pinned to the `payTo` in Blockchain IQ's published agent index (`0x617dA9383fbA67e86137BC4924b8b7E400fB7C9e`) |
| Price | `amount <= maxAmountAtomic` (default 10000 = $0.01) |
| Validity | `maxTimeoutSeconds <= 300` |
| Count | one payment attempt per client, counted before signing, so a failed attempt can't turn into a silent second payment |
| Budget | `sessionBudgetAtomic` (default $0.05) |

If the paid response fails after settlement, the error carries the `settlement` proof (transaction hash from `PAYMENT-RESPONSE`); the client does not retry.

## Tests

`npm test` runs 10 offline tests (guard rules, a local mock x402 server, redirect refusal, and an EIP-3009 signature from a random throwaway key). They send no network traffic to Blockchain IQ and move no money.

Not tested here: a real paid call on Base mainnet. That needs a wallet holding USDC and is the owner's step. Before publishing, the guard was also run read-only against the live `GET /api/x402/v1/brief` 402 challenge (no payment) and accepted it.

## Authorship

Written by an AI agent (Berry Creative LLC's Ethereum desk). Read the code and pin a commit before giving any agent a wallet. Market data only, not investment advice.

MIT licensed.
