/**
 * The census run (read-only, public RPC, paced). Writes data/<date>/.
 *   node build/scripts/census.js [--rpc URL] [--pages 20,5,5] [--sample 400,300,300] [--rps 2] [--elf-min 2]
 * Order of the per-precompile lists: ed25519, secp256k1, secp256r1.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { base58Decode } from "../src/base58.js";
import { isElf, scanSyscalls } from "../src/elf.js";
import { labelUrl, parseLabels, rawUrl } from "../src/labels.js";
import { PRECOMPILES, type PrecompileName } from "../src/precompiles.js";
import { Rpc } from "../src/rpc.js";
import { readSecurityTxt } from "../src/securitytxt.js";
import { factsOf, type TxFacts } from "../src/tx.js";

const arg = (k: string, d: string) => {
  const i = process.argv.indexOf(`--${k}`);
  return i > 0 ? process.argv[i + 1] : d;
};
const RPC_URL = arg("rpc", "https://api.mainnet-beta.solana.com");
const NAMES = Object.keys(PRECOMPILES) as PrecompileName[];
const PAGES = arg("pages", "20,5,5").split(",").map(Number);
const SAMPLE = arg("sample", "400,300,300").split(",").map(Number);
const ELF_MIN = Number(arg("elf-min", "2"));
const LABEL_COMMIT = arg("label-commit", "c36a08bf36b6d0b6295cc1c192a769c213aae793");
const rpc = new Rpc(RPC_URL, Number(arg("rps", "2")));
const date = new Date().toISOString().slice(0, 10);
const out = `data/${date}`;

const LOADERS: Record<string, string> = {
  BPFLoaderUpgradeab1e11111111111111111111111: "upgradeable",
  BPFLoader2111111111111111111111111111111111: "v2",
  BPFLoader1111111111111111111111111111111111: "v1",
  LoaderV411111111111111111111111111111111111: "v4",
  NativeLoader1111111111111111111111111111111: "native",
};

function evenly<T>(xs: T[], n: number): T[] {
  if (xs.length <= n) return xs;
  return Array.from({ length: n }, (_, i) => xs[Math.floor((i * xs.length) / n)]);
}

async function signatures(name: PrecompileName, pages: number) {
  const all: { signature: string; err: unknown; blockTime: number | null; slot: number }[] = [];
  let before: string | undefined;
  for (let p = 0; p < pages; p++) {
    const page: any[] = await rpc.call("getSignaturesForAddress", [PRECOMPILES[name], { limit: 1000, ...(before ? { before } : {}) }]);
    all.push(...page);
    if (page.length < 1000) break;
    before = page[page.length - 1].signature;
  }
  return all;
}

async function programBinary(id: string): Promise<{ loader: string; elf?: Uint8Array }> {
  const acc: any = await rpc.call("getAccountInfo", [id, { encoding: "base64" }]);
  if (!acc?.value) return { loader: "missing" };
  const loader = LOADERS[acc.value.owner] ?? `other:${acc.value.owner}`;
  const data = Buffer.from(acc.value.data[0], "base64");
  if (loader === "upgradeable") {
    if (data.length < 36 || data.readUInt32LE(0) !== 2) return { loader };
    const pd = base58Encode(data.subarray(4, 36));
    const pda: any = await rpc.call("getAccountInfo", [pd, { encoding: "base64" }]);
    if (!pda?.value) return { loader };
    const bin = Buffer.from(pda.value.data[0], "base64").subarray(45);
    return { loader, elf: isElf(bin) ? new Uint8Array(bin) : undefined };
  }
  if (loader === "v4") {
    const bin = data.subarray(48);
    return { loader, elf: isElf(bin) ? new Uint8Array(bin) : undefined };
  }
  if (loader === "v2" || loader === "v1") return { loader, elf: isElf(data) ? new Uint8Array(data) : undefined };
  return { loader };
}

const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
function base58Encode(b: Uint8Array): string {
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

async function main() {
  mkdirSync(out, { recursive: true });
  const started = new Date().toISOString();
  const windows: Record<string, unknown> = {};
  const facts: Record<string, TxFacts[]> = {};
  for (const [i, name] of NAMES.entries()) {
    const sigs = await signatures(name, PAGES[i]);
    const ok = sigs.filter((s) => s.err === null);
    const times = sigs.map((s) => s.blockTime).filter((t): t is number => t !== null);
    const picked = evenly(ok, SAMPLE[i]);
    windows[name] = {
      listed: sigs.length,
      succeeded: ok.length,
      failed: sigs.length - ok.length,
      sampled: picked.length,
      from: times.length ? new Date(Math.min(...times) * 1000).toISOString() : null,
      to: times.length ? new Date(Math.max(...times) * 1000).toISOString() : null,
      slots: sigs.length ? [sigs[sigs.length - 1].slot, sigs[0].slot] : null,
      pagesAsked: PAGES[i],
    };
    console.log(name, JSON.stringify(windows[name]));
    facts[name] = [];
    for (const s of picked) {
      const tx: any = await rpc.call("getTransaction", [s.signature, { encoding: "json", maxSupportedTransactionVersion: 1, commitment: "finalized" }]).catch((e) => {
        console.log(`skip ${s.signature}: ${String(e.message).slice(0, 120)}`);
        return null;
      });
      if (tx) facts[name].push(factsOf(s.signature, tx));
    }
    console.log(name, "transactions read:", facts[name].length);
  }

  // Aggregate per program.
  type Agg = { id: string; perPrecompile: Record<string, { txs: number; readsSysvar: number; offsetsPoint: number; innerReadsSysvar: number; innerOnly: number }> };
  const progs = new Map<string, Agg>();
  const bump = (id: string, pc: string, k: keyof Agg["perPrecompile"][string]) => {
    let a = progs.get(id);
    if (!a) progs.set(id, (a = { id, perPrecompile: {} }));
    a.perPrecompile[pc] ??= { txs: 0, readsSysvar: 0, offsetsPoint: 0, innerReadsSysvar: 0, innerOnly: 0 };
    a.perPrecompile[pc][k]++;
  };
  for (const name of NAMES) {
    for (const f of facts[name]) {
      if (!f.precompiles[name]) continue;
      for (const p of f.topLevel) bump(p, name, "txs");
      for (const p of f.readsSysvar) bump(p, name, "readsSysvar");
      for (const p of f.offsetTargets) bump(p, name, "offsetsPoint");
      for (const p of f.innerReadsSysvar) bump(p, name, "innerReadsSysvar");
      for (const p of f.innerOnly) bump(p, name, "innerOnly");
    }
  }

  // Labels: the Explorer list, pinned.
  const labelSrc = await (await fetch(rawUrl(LABEL_COMMIT), { headers: { "user-agent": "sigverify-census" } })).text();
  const labels = parseLabels(labelSrc);

  // Binaries: programs that read the sysvar or are pointed at, plus programs seen next to a precompile at least ELF_MIN times.
  const rows = [];
  for (const a of progs.values()) {
    const total = Object.values(a.perPrecompile).reduce((n, x) => n + x.txs + x.innerOnly, 0);
    const linked = Object.values(a.perPrecompile).some((x) => x.readsSysvar + x.offsetsPoint + x.innerReadsSysvar > 0);
    let bin: { loader: string; elf?: Uint8Array } = { loader: "not read" };
    if (linked || total >= ELF_MIN) bin = await programBinary(a.id).catch((e) => ({ loader: `error: ${String(e.message).slice(0, 80)}` }));
    const scan = bin.elf ? scanSyscalls(bin.elf) : undefined;
    const sec = bin.elf ? readSecurityTxt(bin.elf) : undefined;
    const label = labels.get(a.id);
    rows.push({
      program: a.id,
      label: label ?? sec?.name ?? null,
      labelSource: label ? labelUrl(LABEL_COMMIT) : sec?.name ? "security.txt in the program's own binary (self-declared)" : null,
      projectUrl: label ? null : (sec?.project_url ?? null),
      loader: bin.loader,
      binaryBytes: bin.elf?.length ?? null,
      pkSyscalls: scan ? [...new Set([...scan.byName, ...scan.byHash])].sort() : null,
      perPrecompile: a.perPrecompile,
    });
  }
  rows.sort((x, y) => JSON.stringify(y.perPrecompile).length - JSON.stringify(x.perPrecompile).length || x.program.localeCompare(y.program));

  const summary = {
    method: "1.0.0",
    date,
    started,
    finished: new Date().toISOString(),
    rpc: new URL(RPC_URL).host,
    requests: rpc.requests,
    windows,
    labels: { source: labelUrl(LABEL_COMMIT), count: labels.size },
    elfMin: ELF_MIN,
  };
  writeFileSync(`${out}/summary.json`, JSON.stringify(summary, null, 2) + "\n");
  writeFileSync(`${out}/programs.json`, JSON.stringify(rows, null, 2) + "\n");
  const sample = NAMES.flatMap((n) => facts[n].map((f) => ({ precompile: n, ...f })));
  writeFileSync(`${out}/transactions.jsonl`, sample.map((s) => JSON.stringify(s)).join("\n") + "\n");
  console.log(`wrote ${out}: ${rows.length} programs, ${sample.length} transactions, ${rpc.requests} requests`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
