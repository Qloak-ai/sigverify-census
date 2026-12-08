/**
 * The three signature-verification precompiles on Solana mainnet and the layout of their instruction data.
 *
 * Ed25519 and secp256r1 (SIMD-0075): count u8, padding u8, then per signature 7 x u16 LE:
 *   signature offset, signature instruction index, public key offset, public key instruction index,
 *   message offset, message size, message instruction index. Index 0xFFFF means "this instruction".
 * secp256k1: count u8, then per signature 11 bytes: signature offset u16, signature instruction index u8,
 *   eth address offset u16, eth address instruction index u8, message offset u16, message size u16,
 *   message instruction index u8.
 */
export const PRECOMPILES = {
  ed25519: "Ed25519SigVerify111111111111111111111111111",
  secp256k1: "KeccakSecp256k11111111111111111111111111111",
  secp256r1: "Secp256r1SigVerify1111111111111111111111111",
} as const;

export type PrecompileName = keyof typeof PRECOMPILES;

export const INSTRUCTIONS_SYSVAR = "Sysvar1nstructions1111111111111111111111111";

export function precompileOf(programId: string): PrecompileName | undefined {
  for (const [k, v] of Object.entries(PRECOMPILES)) if (v === programId) return k as PrecompileName;
  return undefined;
}

export interface Offsets {
  signatures: number;
  /** Instruction indexes the signature, key and message are read from (resolved: "this instruction" = `self`). */
  sources: number[];
}

/** Parses a precompile instruction's offsets. Returns undefined if the data is too short for its own count. */
export function parseOffsets(name: PrecompileName, data: Uint8Array, self: number): Offsets | undefined {
  if (data.length < 1) return undefined;
  const count = data[0];
  const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const sources = new Set<number>();
  if (name === "secp256k1") {
    if (data.length < 1 + 11 * count) return undefined;
    for (let i = 0; i < count; i++) {
      const o = 1 + 11 * i;
      for (const at of [o + 2, o + 5, o + 10]) sources.add(data[at]);
    }
  } else {
    if (data.length < 2 + 14 * count) return undefined;
    for (let i = 0; i < count; i++) {
      const o = 2 + 14 * i;
      for (const at of [o + 2, o + 6, o + 12]) {
        const ix = dv.getUint16(at, true);
        sources.add(ix === 0xffff ? self : ix);
      }
    }
  }
  return { signatures: count, sources: [...sources].sort((a, b) => a - b) };
}
