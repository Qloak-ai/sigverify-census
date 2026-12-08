/**
 * What one transaction tells about signature checking: which precompile instructions it has, which programs run
 * next to them, which of those take the Instructions sysvar (how a program reads a precompile instruction), and
 * which instructions the precompile's offsets point into.
 */
import { base58Decode } from "./base58.js";
import { INSTRUCTIONS_SYSVAR, parseOffsets, precompileOf, type PrecompileName } from "./precompiles.js";

export interface TxFacts {
  signature: string;
  slot: number;
  blockTime: number | null;
  /** Transaction format: "legacy", 0 or 1. */
  version: string | number;
  /** Precompiles present, with signature counts. */
  precompiles: Partial<Record<PrecompileName, number>>;
  /** Top-level programs other than precompiles. */
  topLevel: string[];
  /** Top-level programs whose instruction lists the Instructions sysvar. */
  readsSysvar: string[];
  /** Programs whose instruction a precompile's offsets point into (signature, key or message read from it). */
  offsetTargets: string[];
  /** Programs seen only as inner (CPI) instructions. */
  innerOnly: string[];
  /** Programs called through CPI with the Instructions sysvar among their accounts. */
  innerReadsSysvar: string[];
}

/** `tx` is a getTransaction result with encoding "json". */
export function factsOf(signature: string, tx: any): TxFacts {
  const msg = tx.transaction.message;
  const keys: string[] = [
    ...msg.accountKeys,
    ...(tx.meta?.loadedAddresses?.writable ?? []),
    ...(tx.meta?.loadedAddresses?.readonly ?? []),
  ];
  const precompiles: TxFacts["precompiles"] = {};
  const top = new Set<string>();
  const sysvar = new Set<string>();
  const targets = new Set<string>();
  const ixs: { programIdIndex: number; accounts: number[]; data: string }[] = msg.instructions;
  ixs.forEach((ix, i) => {
    const pid = keys[ix.programIdIndex];
    const pc = precompileOf(pid);
    if (pc) {
      const o = parseOffsets(pc, base58Decode(ix.data), i);
      precompiles[pc] = (precompiles[pc] ?? 0) + (o?.signatures ?? 0);
      for (const s of o?.sources ?? []) {
        const target = ixs[s];
        if (s !== i && target) {
          const tp = keys[target.programIdIndex];
          if (!precompileOf(tp)) targets.add(tp);
        }
      }
      return;
    }
    top.add(pid);
    if (ix.accounts.some((a) => keys[a] === INSTRUCTIONS_SYSVAR)) sysvar.add(pid);
  });
  const inner = new Set<string>();
  const innerSysvar = new Set<string>();
  for (const group of tx.meta?.innerInstructions ?? []) {
    for (const ix of group.instructions) {
      const pid = keys[ix.programIdIndex];
      if (precompileOf(pid)) continue;
      if (!top.has(pid)) inner.add(pid);
      if ((ix.accounts ?? []).some((a: number) => keys[a] === INSTRUCTIONS_SYSVAR)) innerSysvar.add(pid);
    }
  }
  return {
    signature,
    slot: tx.slot,
    blockTime: tx.blockTime ?? null,
    version: tx.version ?? "legacy",
    precompiles,
    topLevel: [...top].sort(),
    readsSysvar: [...sysvar].sort(),
    offsetTargets: [...targets].sort(),
    innerOnly: [...inner].sort(),
    innerReadsSysvar: [...innerSysvar].sort(),
  };
}
