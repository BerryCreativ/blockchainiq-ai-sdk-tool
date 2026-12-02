// Optional helper: turns a viem account into the signer this package expects.
// Requires the optional peers `@x402/evm` and `viem`. The package itself never reads
// a key from the environment; YOU pass an account you control (ideally a dedicated
// wallet holding a few cents of USDC on Base; x402 "exact" needs no ETH for gas).
export async function signerFromViemAccount(account) {
  const { ExactEvmScheme, toClientEvmSigner } = await import('@x402/evm');
  const scheme = new ExactEvmScheme(toClientEvmSigner(account));
  return async ({ requirements }) => (await scheme.createPaymentPayload(2, requirements)).payload;
}
