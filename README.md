<p align="center"><img src=".github/preview.png" alt="sigverify-census" width="100%"></p>

# sigverify-census

A dated, read-only sample of Solana mainnet programs that verify signatures on their own, either by reading the
Ed25519, secp256k1 or secp256r1 precompiles or with public-key syscalls compiled into their code.

[qloak-ai.xyz](https://qloak-ai.xyz) · [X](https://x.com/qloakai) · [All repos](https://github.com/Qloak-ai)

## What it does

- Lists recent transactions that use each signature precompile and samples them through a public RPC, read-only.
- Finds the programs that read the precompile's result (through the Instructions sysvar, or offsets pointing into
  their own instruction).
- Downloads those programs' binaries and scans them for public-key syscalls.
- Labels programs only from a pinned copy of the Solana Explorer list or their own embedded `security.txt`.
- Publishes the run as dated data (JSON, CSV, JSONL) plus the tables below.

## Why this list exists

All of these checks rely on elliptic curves. If Solana adds a post-quantum signature path for accounts, programs
like these will not pick it up for free: **each will need a post-quantum path of its own.** This dataset is a first
list of who that touches. It makes no judgement about the quality or safety of any program in it; every one of them
uses the network's standard, documented signature checks.

**This is a sample, not a complete census.** Read [Limits](#status-and-limits) and [METHOD.md](METHOD.md).

## Results

<!-- report:start -->
Run of 2026-12-08 (UTC), 1,350 read requests to `api.mainnet-beta.solana.com`. Full data: [data/2026-12-08/](data/2026-12-08/).

| precompile | transactions listed (window) | succeeded | sampled and read | programs next to it | programs that read its result |
|---|---|---:|---:|---:|---:|
| ed25519 | 20,000 (2026-12-08 18:24 to 2026-12-08 19:33) | 19,703 | 400 | 32 | 20 |
| secp256k1 | 5,000 (2024-11-19 04:39 to 2026-12-08 19:42) | 5,000 | 299 | 21 | 11 |
| secp256r1 | 642 (2026-12-08 15:08 to 2026-12-08 19:48) | 642 | 300 | 13 | 5 |

Programs that read a precompile's result (they take the Instructions sysvar next to it, or the precompile's offsets point into their instruction), by how often they appear in the sample:

| program | name | precompile read (sampled transactions it appears in) | public-key syscalls in its binary |
|---|---|---|---|
| `sa12qb…E3QE` | unlabelled | ed25519 (1), secp256r1 (254) | none |
| `5mpjDR…F225` | unlabelled | secp256k1 (239) | none |
| `7K3Upb…SmWG` | unlabelled | secp256k1 (239) | none |
| `pytd2y…yxPt` | unlabelled | ed25519 (211) | sol_secp256k1_recover |
| `DoVEsk…597e` | unlabelled | ed25519 (172) | sol_secp256k1_recover |
| `vELoC1…DZ1P` | unlabelled | ed25519 (88) | none |
| `worm2Z…MTth` | Wormhole Core Bridge | secp256k1 (44) | none |
| `PERPHj…qQJu` | Perpetuals (self-declared) | ed25519 (35) | none |
| `ExtSgU…ftXN` | unlabelled | secp256r1 (31) | none |
| `FRMiX9…Vdd4` | Fermi v1 (self-declared) | ed25519 (25) | none |
| `Gz9o1y…LxMP` | Sorare Transfer Proxy Program (self-declared) | ed25519 (25) | none |
| `HFn8Gn…2fWJ` | unlabelled | ed25519 (24) | none |
| `JUPVau…m83g` | unlabelled | ed25519 (15) | sol_curve_validate_point |
| `ARmavN…bWKB` | Imperial Armada (self-declared) | ed25519 (15) | sol_curve_validate_point |
| `Histor…GHoa` | Jito Validator History V1 (self-declared) | ed25519 (14) | none |
| `XmSwiX…LzbU` | unlabelled | secp256r1 (11) | none |
| `XzTT4X…dogm` | Ondo Global Markets Program (self-declared) | secp256k1 (8) | none |
| `DeSetT…CSft` | unlabelled | secp256k1 (5) | none |
| `jupgfS…N6XS` | unlabelled | secp256k1 (5) | none |
| `tuktuk…7zVA` | unlabelled | ed25519 (4) | none |
| `xHLiWZ…PyKR` | Olive Options (self-declared) | ed25519 (4) | none |
| `swigyp…bQMB` | Swig (self-declared) | secp256r1 (3) | sol_curve_group_op, sol_secp256k1_recover |
| `99vQwt…SrN2` | unlabelled | ed25519 (3) | none |
| `sCanpz…o7fR` | unlabelled | ed25519 (3) | none |
| `282Ky3…DLNb` | unlabelled | secp256k1 (2) | none |
| `ApR7Qb…DCQV` | unlabelled | secp256k1 (2) | none |
| `9ExbZj…cKaA` | unlabelled | ed25519 (2) | none |
| `Dyrwu4…VMjo` | unlabelled | ed25519 (2) | sol_curve_validate_point |
| `AMsgYt…5yjS` | unlabelled | secp256k1 (1) | not read |
| `BiSoNH…Uypi` | unlabelled | secp256k1 (1) | sol_secp256k1_recover |
| `JUP6Lk…TaV4` | unlabelled | secp256k1 (1) | sol_secp256k1_recover |
| `Lazorj…FAKi` | LazorKit Smart Wallet (self-declared) | secp256r1 (1) | none |
| `7pz2QJ…K1Cp` | Collateral Program (self-declared) | ed25519 (1) | none |
| `ownitR…YY2E` | unlabelled | ed25519 (1) | none |
| `PCKjSa…sqWE` | unlabelled | ed25519 (1) | none |

Binaries read: 46. Of those, 9 contain at least one public-key syscall (they can do curve math in their own code):

| syscall | what it does | binaries |
|---|---|---:|
| `sol_secp256k1_recover` | secp256k1 ECDSA public-key recovery | 5 |
| `sol_curve_validate_point` | curve25519 (Edwards/Ristretto) point validation | 3 |
| `sol_curve_group_op` | curve25519 (Edwards/Ristretto) group operations | 2 |
| `sol_curve_multiscalar_mul` | curve25519 (Edwards/Ristretto) multiscalar multiplication | 0 |
| `sol_alt_bn128_group_op` | alt_bn128 (BN254) group operations and pairing | 0 |
| `sol_alt_bn128_compression` | alt_bn128 (BN254) point compression | 0 |
| `sol_big_mod_exp` | big-integer modular exponentiation (RSA-style) | 0 |
<!-- report:end -->

## Data

[`data/<date>/`](data/): `summary.json` (windows, request count, label source), `programs.json` and `programs.csv`
(one row per program), `transactions.jsonl` (one line per sampled transaction: signature, slot, format, precompiles,
program ids per category; no wallet addresses).

Names come only from the Solana Explorer's program list, pinned to a commit, or from the `security.txt` the program
embeds in its own binary (marked "self-declared"). Unnamed programs stay unlabelled.

## Status and limits

- It sees only programs used next to a precompile in the listed windows. Programs that verify signatures with
  syscalls alone, never next to a precompile, are not found this way.
- The windows differ a lot between precompiles (see the table). Counts describe this sample, not all traffic.
- Reading the Instructions sysvar next to a precompile is a strong sign, not proof, that a program checks it.
- A syscall in a binary may be unused, or serve zero-knowledge proofs rather than signatures.
- One public RPC endpoint, one day.

## Quick start: reproduce a run

Node 20.19 or newer. Read-only; be gentle with public endpoints.

```sh
npm ci
npm test                                   # parsers, offsets, syscall hashes, labels
npm run census -- --rps 1.5                # writes data/<today>/ (2026-12-08: about 2.5 hours)
npm run report -- data/<today>             # programs.csv and the tables above
```

Options: `--rpc URL`, `--pages 20,5,5` (listing pages per precompile), `--sample 400,300,300` (transactions read),
`--elf-min 2`, `--label-commit <sha>`.

## How it works

The full method, including the precompile offset parsing, the sysvar readers and the syscall hashes, is in
[METHOD.md](METHOD.md).

## License

[MIT](LICENSE). Copyright (c) 2026 Qloak.
