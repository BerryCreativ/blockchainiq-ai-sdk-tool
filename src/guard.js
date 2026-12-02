// Payment guard for Blockchain IQ x402 calls. Pure functions, no network, no keys.
export const BASE_CAIP2 = 'eip155:8453';
export const USDC_BASE = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913';
export const BIQ_PAY_TO = '0x617dA9383fbA67e86137BC4924b8b7E400fB7C9e';
export const BIQ_ORIGIN = 'https://www.blockchainiq.co';

const eq = (a, b) => typeof a === 'string' && typeof b === 'string' && a.toLowerCase() === b.toLowerCase();

/** Decode the PAYMENT-REQUIRED response header (base64 JSON). Throws on anything malformed. */
export function decodePaymentRequired(headerValue) {
  if (typeof headerValue !== 'string' || headerValue.length === 0 || headerValue.length > 64_000) {
    throw new Error('guard: missing or oversized PAYMENT-REQUIRED header');
  }
  let parsed;
  try {
    parsed = JSON.parse(Buffer.from(headerValue, 'base64').toString('utf8'));
  } catch {
    throw new Error('guard: PAYMENT-REQUIRED header is not base64 JSON');
  }
  if (parsed?.x402Version !== 2 || !Array.isArray(parsed.accepts)) {
    throw new Error('guard: unsupported x402 challenge shape');
  }
  return parsed;
}

/**
 * Check a 402 challenge BEFORE anything is signed. Returns the one acceptable
 * requirement. Throws with a reason if no entry passes every check.
 *
 * Checks: exact resource URL, scheme "exact", Base mainnet, Base USDC contract,
 * pinned recipient, amount <= cap, short validity window.
 */
export function selectRequirement(challenge, { url, maxAmountAtomic, payTo = BIQ_PAY_TO, asset = USDC_BASE, maxTimeoutSeconds = 300 }) {
  if (!Number.isInteger(maxAmountAtomic) || maxAmountAtomic <= 0) {
    throw new Error('guard: maxAmountAtomic must be a positive integer (USDC has 6 decimals)');
  }
  if (challenge?.resource?.url !== url) {
    throw new Error(`guard: challenge resource ${challenge?.resource?.url} does not match requested ${url}`);
  }
  const reasons = [];
  for (const a of challenge.accepts) {
    if (a.scheme !== 'exact') { reasons.push('scheme'); continue; }
    if (a.network !== BASE_CAIP2) { reasons.push(`network ${a.network}`); continue; }
    if (!eq(a.asset, asset)) { reasons.push('asset'); continue; }
    if (!eq(a.payTo, payTo)) { reasons.push('payTo'); continue; }
    if (!/^\d+$/.test(String(a.amount)) || BigInt(a.amount) > BigInt(maxAmountAtomic)) { reasons.push(`amount ${a.amount}`); continue; }
    if (!(a.maxTimeoutSeconds > 0 && a.maxTimeoutSeconds <= maxTimeoutSeconds)) { reasons.push('timeout'); continue; }
    return a;
  }
  throw new Error(`guard: no acceptable payment option (${[...new Set(reasons)].join(', ') || 'none offered'})`);
}

/** Only https URLs on the pinned origin may be paid. */
export function assertPayableUrl(url, origin = BIQ_ORIGIN) {
  const u = new URL(url);
  if (u.origin !== origin) throw new Error(`guard: ${u.origin} is not the pinned origin ${origin}`);
  return u.toString();
}
