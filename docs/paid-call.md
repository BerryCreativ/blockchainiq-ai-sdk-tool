# Proof of a paid call

A fresh clone of this repository (commit `234fc2b`), following the README quick start, December 3, 2026 at 5:44:51 PM Central (23:44 UTC):

```bash
npm install
node --env-file=.env examples/brief.mjs --pay
```

| Field | Value |
|---|---|
| Resource | `https://www.blockchainiq.co/api/x402/v1/brief` |
| Price paid | $0.01 USDC (`10000` atomic) |
| Network | Base mainnet (`eip155:8453`) |
| Token | USDC `0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913` |
| Payee | `0x617dA9383fbA67e86137BC4924b8b7E400fB7C9e` |
| Payer | `0xA224c11991C3668Ad49745fEb5baFb7e1505Bb44` |
| Settlement transaction | [`0x642f15120d644eb2031a48e14c076f1b332538078db79e23b4e6ed196614ea13`](https://basescan.org/tx/0x642f15120d644eb2031a48e14c076f1b332538078db79e23b4e6ed196614ea13) |

BaseScan shows the transaction succeeded in block 65,755,590 with a 0.01 USDC transfer from the payer to the payee. The payer signed one EIP-3009 authorization; the facilitator submitted it and paid the gas, so the payer's Base ETH balance stayed at 0.
