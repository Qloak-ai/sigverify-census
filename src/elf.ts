/**
 * Which public-key syscalls a program binary can call. Two ways a syscall shows up in an SBPF ELF:
 * - SBPF v0 to v2: by name, in the dynamic symbol table (the loader links the name).
 * - SBPF v3 (static syscalls, SIMD-0178): as a `syscall` instruction (opcode 0x95) whose immediate is the murmur3
 *   hash of the name. Older binaries may also carry the hash in a `call` (0x85).
 * A match means the binary contains the call, not that it runs on every path.
 */
import { murmur3_32 } from "./murmur.js";

/** Syscalls that do classical public-key or pairing math inside a program. */
export const PK_SYSCALLS = {
  sol_secp256k1_recover: "secp256k1 ECDSA public-key recovery",
  sol_curve_validate_point: "curve25519 (Edwards/Ristretto) point validation",
  sol_curve_group_op: "curve25519 (Edwards/Ristretto) group operations",
  sol_curve_multiscalar_mul: "curve25519 (Edwards/Ristretto) multiscalar multiplication",
  sol_alt_bn128_group_op: "alt_bn128 (BN254) group operations and pairing",
  sol_alt_bn128_compression: "alt_bn128 (BN254) point compression",
  sol_big_mod_exp: "big-integer modular exponentiation (RSA-style)",
} as const;

export type PkSyscall = keyof typeof PK_SYSCALLS;

const enc = new TextEncoder();

function has(hay: Uint8Array, needle: Uint8Array): boolean {
  outer: for (let i = 0; i + needle.length <= hay.length; i++) {
    for (let j = 0; j < needle.length; j++) if (hay[i + j] !== needle[j]) continue outer;
    return true;
  }
  return false;
}

function hasCall(elf: Uint8Array, hash: number): boolean {
  const h = [hash & 0xff, (hash >>> 8) & 0xff, (hash >>> 16) & 0xff, hash >>> 24];
  for (let i = 0; i + 8 <= elf.length; i += 8) {
    const op = elf[i];
    if ((op === 0x95 || op === 0x85) && elf[i + 1] === 0 && elf[i + 2] === 0 && elf[i + 3] === 0 && elf[i + 4] === h[0] && elf[i + 5] === h[1] && elf[i + 6] === h[2] && elf[i + 7] === h[3]) return true;
  }
  return false;
}

export interface SyscallScan {
  byName: string[];
  byHash: string[];
}

/** Scans an ELF for the given syscalls by name (NUL-terminated) and by hash in call instructions. */
export function scanSyscalls(elf: Uint8Array, names: readonly string[] = Object.keys(PK_SYSCALLS)): SyscallScan {
  const byName: string[] = [];
  const byHash: string[] = [];
  for (const n of names) {
    if (has(elf, enc.encode(n + "\0"))) byName.push(n);
    if (hasCall(elf, murmur3_32(enc.encode(n)))) byHash.push(n);
  }
  return { byName, byHash };
}

export function isElf(b: Uint8Array): boolean {
  return b.length > 4 && b[0] === 0x7f && b[1] === 0x45 && b[2] === 0x4c && b[3] === 0x46;
}
