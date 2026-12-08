/**
 * Program names from one public source: the Solana Explorer's program list (app/utils/programs.ts in
 * github.com/solana-foundation/explorer), pinned to a commit. Only ids written out literally with a mainnet (or all
 * clusters) deployment are used. Programs not in that list stay unlabelled.
 */
export const LABEL_SOURCE = {
  repo: "https://github.com/solana-foundation/explorer",
  path: "app/utils/programs.ts",
};

export function labelUrl(commit: string): string {
  return `${LABEL_SOURCE.repo}/blob/${commit}/${LABEL_SOURCE.path}`;
}

export function rawUrl(commit: string): string {
  return `https://raw.githubusercontent.com/solana-foundation/explorer/${commit}/${LABEL_SOURCE.path}`;
}

/** Parses the Explorer source into id -> name (mainnet deployments only). */
export function parseLabels(src: string): Map<string, string> {
  const names = new Map<string, string>();
  const en = /export enum PROGRAM_NAMES \{([\s\S]*?)\n\}/.exec(src);
  if (en) for (const m of en[1].matchAll(/(\w+)\s*=\s*'([^']+)'/g)) names.set(m[1], m[2]);
  const out = new Map<string, string>();
  const re = /^\s*'?([1-9A-HJ-NP-Za-km-z]{32,44})'?:\s*\{\s*deployments:\s*([^\n]+?),\s*name:\s*PROGRAM_NAMES\.(\w+)/gm;
  for (const m of src.matchAll(re)) {
    const deployments = m[2];
    if (!/ALL_CLUSTERS|Cluster\.Mainnet/.test(deployments)) continue;
    const name = names.get(m[3]);
    if (name) out.set(m[1], name);
  }
  return out;
}
