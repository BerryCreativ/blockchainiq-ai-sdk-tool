import { tool } from 'ai';
import { z } from 'zod';
import { createGuardedClient } from './client.js';

export { createGuardedClient } from './client.js';
export * from './guard.js';

// event-risk is priced at $0.05; the client-wide default cap ($0.01) would always refuse it.
const EVENT_RISK_MAX_ATOMIC = 50_000;

const NOTE = 'Market data and analysis from Blockchain IQ, not investment advice.';

/**
 * Three AI SDK tools:
 *  - blockchainIqSample    free, no payment (use it to test parsing)
 *  - blockchainIqBrief     $0.01 paid call (BTC/ETH/SOL/XRP moves, next-48h events, risk flags)
 *  - blockchainIqEventRisk $0.05 paid call (scheduled events, ?days & ?minImportance)
 * Pass a `signer` to enable paid tools. Without one, the paid tools return a clear
 * "payment_required" result instead of paying.
 */
export function blockchainIqTools(options = {}) {
  const client = options.client ?? createGuardedClient(options);
  const wrap = (fn) => async (input) => {
    try {
      return { ok: true, note: NOTE, ...(await fn(input)) };
    } catch (e) {
      return { ok: false, error: String(e.message ?? e), settlement: e.settlement ?? null };
    }
  };

  return {
    blockchainIqSample: tool({
      description: 'Free sample from Blockchain IQ (Bitcoin network activity, latest day). Use to test parsing. Costs nothing.',
      inputSchema: z.object({}),
      execute: wrap(async () => ({ data: await client.free('/api/x402/v1/sample') })),
    }),
    blockchainIqBrief: tool({
      description: 'Blockchain IQ market brief: BTC, ETH, SOL, XRP prices and moves, events in the next 48h, risk flags. Pays $0.01 USDC on Base via x402 once per session, only to the pinned recipient.',
      inputSchema: z.object({}),
      execute: wrap(async () => client.paid('/api/x402/v1/brief')),
    }),
    blockchainIqEventRisk: tool({
      description: 'Blockchain IQ scheduled market-moving events with importance 1-3 and official sources. Pays $0.05 USDC on Base via x402 once per session.',
      inputSchema: z.object({
        days: z.number().int().min(1).max(90).default(7),
        minImportance: z.number().int().min(1).max(3).default(1),
      }),
      execute: wrap(async ({ days, minImportance }) =>
        client.paid(`/api/x402/v1/event-risk?days=${days}&minImportance=${minImportance}`, { maxAmountAtomic: EVENT_RISK_MAX_ATOMIC })),
    }),
  };
}
