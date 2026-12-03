import { assertPayableUrl, decodePaymentRequired, selectRequirement, BIQ_ORIGIN } from './guard.js';

/**
 * Minimal guarded x402 client. The signer is injected, so this package never
 * holds a private key:  signer({ requirements, resource }) -> payload object
 * (for the "exact" EVM scheme, the EIP-3009 authorization + signature).
 *
 * Safety properties:
 *  - the challenge is checked before the signer is called
 *  - at most `maxPayments` payment attempts per client (default 1), never an automatic paid retry
 *  - total spend capped by `sessionBudgetAtomic`
 *  - redirects are refused
 */
export function createGuardedClient({
  signer,
  fetch: fetchImpl = globalThis.fetch,
  origin = BIQ_ORIGIN,
  maxAmountAtomic = 10_000, // $0.01
  sessionBudgetAtomic = 50_000, // $0.05
  maxPayments = 1,
} = {}) {
  let payments = 0;
  let spent = 0n;

  const get = (url, headers = {}) => fetchImpl(url, { method: 'GET', redirect: 'error', headers });

  return {
    get stats() { return { payments, spentAtomic: spent.toString() }; },

    /** Free GET. A 402 here is an error, never an invitation to pay. */
    async free(path) {
      const res = await get(assertPayableUrl(new URL(path, origin).toString(), origin));
      if (!res.ok) throw new Error(`request failed: HTTP ${res.status}`);
      return res.json();
    },

    /** Paid GET. Pays at most once, only after the guard approves the challenge. */
    async paid(path, { maxAmountAtomic: callMax = maxAmountAtomic } = {}) {
      const url = assertPayableUrl(new URL(path, origin).toString(), origin);
      const first = await get(url);
      if (first.status !== 402) {
        if (!first.ok) throw new Error(`request failed: HTTP ${first.status}`);
        return { data: await first.json(), settlement: null };
      }
      if (!signer) throw new Error('payment required but no signer was provided');
      if (payments >= maxPayments) throw new Error('guard: payment limit reached for this client');

      const challenge = decodePaymentRequired(first.headers.get('payment-required'));
      const requirements = selectRequirement(challenge, { url, maxAmountAtomic: callMax });
      if (spent + BigInt(requirements.amount) > BigInt(sessionBudgetAtomic)) {
        throw new Error('guard: session budget exceeded');
      }

      payments += 1; // count the attempt before signing: a failure must not allow a silent second payment
      const payload = await signer({ requirements, resource: challenge.resource });
      const header = Buffer.from(
        JSON.stringify({ x402Version: 2, resource: challenge.resource, accepted: requirements, payload }),
      ).toString('base64');

      const second = await get(url, { 'PAYMENT-SIGNATURE': header });
      const receiptHeader = second.headers.get('payment-response');
      let settlement = null;
      if (receiptHeader) {
        try { settlement = JSON.parse(Buffer.from(receiptHeader, 'base64').toString('utf8')); } catch { /* keep null */ }
      }
      if (settlement?.success) spent += BigInt(requirements.amount);
      if (!second.ok) {
        // Do NOT retry. If settlement succeeded the money moved; surface the proof.
        const err = new Error(`paid request failed: HTTP ${second.status}`);
        err.settlement = settlement;
        throw err;
      }
      return { data: await second.json(), settlement };
    },
  };
}
