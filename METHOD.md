# Method

Version 1.0.0 of the method (the `method` field in each run's `summary.json`). Everything is read-only, from one
public RPC endpoint, paced (`--rps`; the 2026-12-08 run used 1.5 requests a second) with back-off on rate limits.

## 1. Which transactions

Solana has three native signature-verification programs ("precompiles"):

| precompile | program id | checks |
|---|---|---|
| ed25519 | `Ed25519SigVerify111111111111111111111111111` | Ed25519 signatures |
| secp256k1 | `KeccakSecp256k11111111111111111111111111111` | secp256k1 ECDSA, against an Ethereum-style address |
| secp256r1 | `Secp256r1SigVerify1111111111111111111111111` | secp256r1 (P-256) ECDSA ([SIMD-0075](https://github.com/solana-foundation/solana-improvement-documents/blob/main/proposals/0075-precompile-for-secp256r1-sigverify.md)) |

A precompile instruction on its own proves nothing to anyone: the transaction fails if a signature is wrong, but a
program only learns *what* was checked if it reads the instruction back. That is how programs build on these
checks, and those programs are the subject of this census.

For each precompile the run lists the most recent transactions that mention its id (`getSignaturesForAddress`, up
to 1,000 per page, a fixed number of pages), keeps the successful ones, and reads an evenly spaced sample of them in
full (`getTransaction`, finalized, legacy, v0 and v1 formats). The listing window is recorded per precompile: a busy
precompile's window covers about an hour, a quiet one can reach back years.

## 2. What counts as "reads the result"

Per sampled transaction, for every program other than a precompile:

- **reads the Instructions sysvar**: its top-level instruction lists `Sysvar1nstructions1111111111111111111111111`
  among its accounts, in a transaction that has a precompile instruction. The sysvar is how a program reads other
  instructions of the same transaction.
- **offsets point at it**: the precompile instruction takes its signature, key or message from that program's
  instruction (the offsets' instruction indexes, decoded per the layouts in `src/precompiles.ts`).
- **inner read**: it is called through CPI with the sysvar among its accounts.

A program with any of these is listed as reading a precompile's result. Programs that only appear next to a
precompile are counted (`txs`, `innerOnly`) but not listed as readers.

## 3. Checks inside a program's own code

Programs can also do public-key math themselves through syscalls. For programs that read a precompile's result, and
for programs seen next to a precompile at least twice, the run downloads the program binary (for upgradeable
programs, the programdata account) and looks for these syscalls:

| syscall | what it does |
|---|---|
| `sol_secp256k1_recover` | secp256k1 ECDSA public-key recovery |
| `sol_curve_validate_point`, `sol_curve_group_op`, `sol_curve_multiscalar_mul` | curve25519 (Edwards/Ristretto) arithmetic |
| `sol_alt_bn128_group_op`, `sol_alt_bn128_compression` | BN254 group operations and pairing |
| `sol_big_mod_exp` | big-integer modular exponentiation (RSA-style) |

SBPF v0 to v2 binaries name their syscalls in the dynamic symbol table; SBPF v3 binaries call them by the murmur3
hash of the name (checked against known hashes in the tests). A match means the code *contains* the call, not that
every instruction uses it, and not which signature scheme (if any) it serves: curve and pairing syscalls are also
used for zero-knowledge proofs, not only for signatures.

## 4. Labels

A program gets a name only from a public source, with the source recorded next to it:

1. The Solana Explorer's program list ([`app/utils/programs.ts`](https://github.com/solana-foundation/explorer/blob/c36a08bf36b6d0b6295cc1c192a769c213aae793/app/utils/programs.ts)),
   pinned to commit `c36a08bf`, mainnet and all-cluster entries only.
2. Otherwise, the `security.txt` block embedded in the program's own binary, marked "self-declared".

Everything else stays unlabelled. No name is guessed.

## 5. What is stored

`data/<date>/`:

- `summary.json`: the run's date, start and end, RPC host, request count, the listing window per precompile, the
  label source.
- `programs.json` and `programs.csv`: one entry per program, with the counts above, the loader, the binary size and
  the syscalls found.
- `transactions.jsonl`: per sampled transaction, its signature, slot, time, format, the precompiles and signature
  counts, and the program ids in each category. No fee payers, signers or other wallet addresses are stored.

## 6. Limits

- **A sample, not complete.** It sees only programs used next to a precompile in the listed window. A program that
  verifies signatures with syscalls alone, and never next to a precompile, is not found by this method.
- The windows differ: about an hour of Ed25519 traffic, much longer for the others. Counts are about this sample,
  not shares of all traffic.
- Reading the sysvar is a strong sign, not proof, that a program checks the precompile's instruction: a program may
  read the sysvar for other reasons (for example, to look at other instructions in the transaction).
- Syscalls in a binary may be dead code, or serve something other than signatures.
- One RPC endpoint, one day. Transactions it could not return are listed in the run log and skipped.
