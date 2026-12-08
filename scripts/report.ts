/**
 * Tables from a census run: data/<date>/programs.csv and the README section between the report markers.
 *   node build/scripts/report.js data/<date>
 */
import { readFileSync, writeFileSync } from "node:fs";
import { PK_SYSCALLS } from "../src/elf.js";

const dir = process.argv[2];
if (!dir) throw new Error("usage: report.js data/<date>");
const summary = JSON.parse(readFileSync(`${dir}/summary.json`, "utf8"));
const programs: any[] = JSON.parse(readFileSync(`${dir}/programs.json`, "utf8"));
const NAMES = ["ed25519", "secp256k1", "secp256r1"] as const;
const txs = readFileSync(`${dir}/transactions.jsonl`, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));

type Row = (typeof programs)[number];
const readsResult = (r: Row, pc: string) => {
  const x = r.perPrecompile[pc];
  return !!x && x.readsSysvar + x.offsetsPoint + x.innerReadsSysvar > 0;
};
const seen = (r: Row, pc: string) => {
  const x = r.perPrecompile[pc];
  return x ? x.txs + x.innerOnly : 0;
};
const linked = (r: Row) => NAMES.some((pc) => readsResult(r, pc));
const syscalls = (r: Row): string[] => r.pkSyscalls ?? [];

// CSV: one line per program.
const esc = (s: unknown) => {
  const v = s === null || s === undefined ? "" : String(s);
  return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
};
const head = ["program", "label", "label_source", "loader", "binary_bytes", "pk_syscalls"];
for (const pc of NAMES) head.push(`${pc}_txs`, `${pc}_reads_sysvar`, `${pc}_offsets_point`, `${pc}_inner_reads_sysvar`, `${pc}_inner_only`);
const lines = [head.join(",")];
for (const r of programs) {
  const cells = [r.program, r.label, r.labelSource, r.loader, r.binaryBytes, syscalls(r).join(" ")];
  for (const pc of NAMES) {
    const x = r.perPrecompile[pc] ?? { txs: 0, readsSysvar: 0, offsetsPoint: 0, innerReadsSysvar: 0, innerOnly: 0 };
    cells.push(x.txs, x.readsSysvar, x.offsetsPoint, x.innerReadsSysvar, x.innerOnly);
  }
  lines.push(cells.map(esc).join(","));
}
writeFileSync(`${dir}/programs.csv`, lines.join("\n") + "\n");

// README tables.
const fmt = (n: number) => n.toLocaleString("en-US");
const short = (id: string) => `\`${id.slice(0, 6)}…${id.slice(-4)}\``;
const name = (r: Row) => (r.label ? (r.labelSource?.startsWith("security.txt") ? `${r.label} (self-declared)` : r.label) : "unlabelled");
const out: string[] = [];
out.push(`Run of ${summary.date} (UTC), ${fmt(summary.requests)} read requests to \`${summary.rpc}\`. Full data: [${dir}/](${dir}/).`);
out.push("");
out.push("| precompile | transactions listed (window) | succeeded | sampled and read | programs next to it | programs that read its result |");
out.push("|---|---|---:|---:|---:|---:|");
for (const pc of NAMES) {
  const w = summary.windows[pc];
  const read = txs.filter((t) => t.precompile === pc).length;
  const next = programs.filter((r) => seen(r, pc) > 0).length;
  const reading = programs.filter((r) => readsResult(r, pc)).length;
  out.push(`| ${pc} | ${fmt(w.listed)} (${w.from?.slice(0, 16).replace("T", " ")} to ${w.to?.slice(0, 16).replace("T", " ")}) | ${fmt(w.succeeded)} | ${fmt(read)} | ${next} | ${reading} |`);
}
out.push("");
out.push("Programs that read a precompile's result (they take the Instructions sysvar next to it, or the precompile's offsets point into their instruction), by how often they appear in the sample:");
out.push("");
out.push("| program | name | precompile read (sampled transactions it appears in) | public-key syscalls in its binary |");
out.push("|---|---|---|---|");
const reading = programs.filter(linked).sort((a, b) => NAMES.reduce((n, pc) => n + seen(b, pc), 0) - NAMES.reduce((n, pc) => n + seen(a, pc), 0));
for (const r of reading) {
  const pcs = NAMES.filter((pc) => readsResult(r, pc)).map((pc) => `${pc} (${seen(r, pc)})`).join(", ");
  out.push(`| ${short(r.program)} | ${name(r)} | ${pcs} | ${syscalls(r).join(", ") || (r.pkSyscalls ? "none" : "not read")} |`);
}
out.push("");
const own = programs.filter((r) => syscalls(r).length > 0);
out.push(`Binaries read: ${programs.filter((r) => r.binaryBytes).length}. Of those, ${own.length} contain at least one public-key syscall (they can do curve math in their own code):`);
out.push("");
out.push("| syscall | what it does | binaries |");
out.push("|---|---|---:|");
for (const [k, v] of Object.entries(PK_SYSCALLS)) out.push(`| \`${k}\` | ${v} | ${own.filter((r) => syscalls(r).includes(k)).length} |`);
const md = out.join("\n");

const readme = readFileSync("README.md", "utf8");
const a = readme.indexOf("<!-- report:start -->");
const b = readme.indexOf("<!-- report:end -->");
if (a < 0 || b < 0) throw new Error("README markers missing");
writeFileSync("README.md", readme.slice(0, a) + "<!-- report:start -->\n" + md + "\n" + readme.slice(b));
console.log(`wrote ${dir}/programs.csv (${programs.length} programs) and the README tables`);
