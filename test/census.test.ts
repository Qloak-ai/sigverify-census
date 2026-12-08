import { test } from "node:test";
import assert from "node:assert/strict";
import { base58Decode } from "../src/base58.js";
import { isElf, scanSyscalls } from "../src/elf.js";
import { parseLabels, labelUrl } from "../src/labels.js";
import { murmur3_32 } from "../src/murmur.js";
import { INSTRUCTIONS_SYSVAR, PRECOMPILES, parseOffsets } from "../src/precompiles.js";
import { readSecurityTxt } from "../src/securitytxt.js";
import { factsOf } from "../src/tx.js";

const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
function b58(b: Uint8Array): string {
  let n = BigInt("0x" + (Buffer.from(b).toString("hex") || "0"));
  let s = "";
  while (n > 0n) {
    s = B58[Number(n % 58n)] + s;
    n /= 58n;
  }
  for (const x of b) {
    if (x !== 0) break;
    s = "1" + s;
  }
  return s;
}

test("base58: known values and leading zeros", () => {
  assert.deepEqual([...base58Decode("11111111111111111111111111111111")], new Array(32).fill(0));
  assert.deepEqual([...base58Decode("2g")], [0x61]);
  assert.deepEqual([...base58Decode("1112")], [0, 0, 0, 1]);
  for (const id of Object.values(PRECOMPILES)) assert.equal(b58(base58Decode(id)), id);
  assert.throws(() => base58Decode("0OIl"));
});

test("murmur3: syscall hashes as the SBPF loader computes them", () => {
  const e = new TextEncoder();
  assert.equal(murmur3_32(e.encode("")), 0);
  assert.equal(murmur3_32(e.encode("abort")).toString(16), "b6fc1a11");
  assert.equal(murmur3_32(e.encode("sol_log_")).toString(16), "207559bd");
});

const u16 = (n: number) => [n & 0xff, n >> 8];

test("Ed25519 / secp256r1 offsets: 0xFFFF means this instruction", () => {
  const one = [1, 0, ...u16(16), ...u16(0xffff), ...u16(80), ...u16(2), ...u16(112), ...u16(32), ...u16(0xffff)];
  assert.deepEqual(parseOffsets("ed25519", Uint8Array.from(one), 3), { signatures: 1, sources: [2, 3] });
  assert.deepEqual(parseOffsets("secp256r1", Uint8Array.from(one), 0), { signatures: 1, sources: [0, 2] });
  assert.equal(parseOffsets("ed25519", Uint8Array.from([2, 0, ...one.slice(2)]), 0), undefined); // count says 2, data has 1
});

test("secp256k1 offsets: u8 instruction indexes", () => {
  const d = [1, ...u16(12), 1, ...u16(76), 1, ...u16(96), ...u16(32), 4];
  assert.deepEqual(parseOffsets("secp256k1", Uint8Array.from(d), 0), { signatures: 1, sources: [1, 4] });
  assert.equal(parseOffsets("secp256k1", new Uint8Array(0), 0), undefined);
});

test("transaction facts: sysvar readers, offset targets, inner-only programs", () => {
  const P = "Prog111111111111111111111111111111111111111";
  const Q = "Qrog111111111111111111111111111111111111111";
  const R = "Rrog111111111111111111111111111111111111111";
  const PAYER = "Payer11111111111111111111111111111111111111";
  const ed = Uint8Array.from([1, 0, ...u16(0), ...u16(1), ...u16(64), ...u16(1), ...u16(96), ...u16(32), ...u16(1)]);
  const tx = {
    slot: 7,
    blockTime: 1700000000,
    version: 0,
    transaction: {
      message: {
        accountKeys: [PAYER, PRECOMPILES.ed25519, P],
        instructions: [
          { programIdIndex: 1, accounts: [], data: b58(ed) },
          { programIdIndex: 2, accounts: [0, 3], data: "" },
        ],
      },
    },
    meta: {
      loadedAddresses: { writable: [], readonly: [INSTRUCTIONS_SYSVAR, Q, R] },
      innerInstructions: [{ index: 1, instructions: [{ programIdIndex: 4, accounts: [3] }, { programIdIndex: 5, accounts: [] }] }],
    },
  };
  const f = factsOf("sig", tx);
  assert.deepEqual(f.precompiles, { ed25519: 1 });
  assert.deepEqual(f.topLevel, [P]);
  assert.deepEqual(f.readsSysvar, [P]);
  assert.deepEqual(f.offsetTargets, [P]);
  assert.deepEqual(f.innerOnly, [Q, R]);
  assert.deepEqual(f.innerReadsSysvar, [Q]);
  assert.equal(f.version, 0);
  assert.ok(!JSON.stringify(f).includes(PAYER), "no fee payer or other wallet in the facts");
});

test("ELF scan: syscalls by name and by hash in a call instruction", () => {
  const e = new TextEncoder();
  const h = murmur3_32(e.encode("sol_secp256k1_recover"));
  const insn = [0x95, 0, 0, 0, h & 0xff, (h >>> 8) & 0xff, (h >>> 16) & 0xff, h >>> 24];
  const elf = Uint8Array.from([0x7f, 0x45, 0x4c, 0x46, 0, 0, 0, 0, ...insn, ...e.encode("sol_curve_group_op\0")]);
  assert.ok(isElf(elf));
  assert.deepEqual(scanSyscalls(elf), { byName: ["sol_curve_group_op"], byHash: ["sol_secp256k1_recover"] });
  // A hash not aligned to an 8-byte instruction does not count.
  const off = Uint8Array.from([0x7f, 0x45, 0x4c, 0x46, 0, 0, 0, 0, 0, ...insn]);
  assert.deepEqual(scanSyscalls(off).byHash, []);
});

test("security.txt: name and project URL, printable only", () => {
  const s = "xx=======BEGIN SECURITY.TXT V1=======\0name\0Example\0project_url\0https://example.org\0contacts\0\x01bad\0=======END SECURITY.TXT V1=======\0";
  assert.deepEqual(readSecurityTxt(new TextEncoder().encode(s)), { name: "Example", project_url: "https://example.org" });
  assert.equal(readSecurityTxt(new Uint8Array(10)), undefined);
});

test("labels: mainnet or all-cluster entries only, quoted or not", () => {
  const src = `export enum PROGRAM_NAMES {
    A = 'Alpha Program',
    B = 'Beta Program',
    C = 'Gamma Program',
}
export const PROGRAM_INFO_BY_ID = {
    AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA: { deployments: ALL_CLUSTERS, name: PROGRAM_NAMES.A },
    'BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB': { deployments: [Cluster.Mainnet], name: PROGRAM_NAMES.B },
    CCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC: { deployments: [Cluster.Devnet], name: PROGRAM_NAMES.C },
};`;
  const m = parseLabels(src);
  assert.deepEqual([...m.entries()], [
    ["AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA", "Alpha Program"],
    ["BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB", "Beta Program"],
  ]);
  assert.match(labelUrl("abc"), /^https:\/\/github\.com\/solana-foundation\/explorer\/blob\/abc\//);
});
