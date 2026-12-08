# Changelog

## 0.1.0 (2026-12-08)

- First run (`data/2026-12-08/`): 999 sampled mainnet transactions with the Ed25519, secp256k1 or secp256r1
  precompile, 55 programs next to them, 35 that read a precompile's result, 46 binaries scanned for public-key
  syscalls.
- Method 1.0.0 ([METHOD.md](METHOD.md)): offsets parsing per precompile, Instructions sysvar readers, SBPF v0-v3
  syscall scan (names and murmur3 hashes), labels from the pinned Explorer list or self-declared security.txt.
