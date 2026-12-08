/**
 * The `security.txt` block many Solana programs embed in their binary (the solana-security-txt convention): a
 * self-declared name and project URL. Read only as a label, never trusted for anything else.
 */
const BEGIN = "=======BEGIN SECURITY.TXT V1=======\0";
const END = "=======END SECURITY.TXT V1=======\0";

export interface SecurityTxt {
  name?: string;
  project_url?: string;
}

export function readSecurityTxt(elf: Uint8Array): SecurityTxt | undefined {
  const text = new TextDecoder("latin1").decode(elf);
  const a = text.indexOf(BEGIN);
  if (a < 0) return undefined;
  const b = text.indexOf(END, a);
  if (b < 0) return undefined;
  const parts = text.slice(a + BEGIN.length, b).split("\0");
  const out: Record<string, string> = {};
  for (let i = 0; i + 1 < parts.length; i += 2) out[parts[i]] = parts[i + 1];
  const clean = (s?: string) => (s && /^[\x20-\x7e]{1,120}$/.test(s) ? s : undefined);
  return { name: clean(out.name), project_url: clean(out.project_url) };
}
