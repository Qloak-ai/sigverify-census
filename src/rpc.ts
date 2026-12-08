/** A gentle JSON-RPC client: one request at a time, a fixed pace, backoff on 429 and 5xx. Counts its requests. */
export class Rpc {
  requests = 0;
  private last = 0;
  constructor(
    readonly url: string,
    readonly perSecond = 2,
  ) {}

  async call<T = any>(method: string, params: unknown[]): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      const wait = this.last + 1000 / this.perSecond - Date.now();
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      this.last = Date.now();
      this.requests++;
      let res: Response;
      try {
        res = await fetch(this.url, {
          method: "POST",
          headers: { "content-type": "application/json", "user-agent": "sigverify-census (read-only research sample)" },
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
        });
      } catch (e) {
        if (attempt >= 5) throw e;
        await new Promise((r) => setTimeout(r, 2000 * 2 ** attempt));
        continue;
      }
      if (res.status === 429 || res.status >= 500) {
        if (attempt >= 6) throw new Error(`${method}: HTTP ${res.status} after retries`);
        await new Promise((r) => setTimeout(r, 2000 * 2 ** attempt));
        continue;
      }
      const j: any = await res.json();
      if (j.error) {
        if (j.error.code === 429 && attempt < 6) {
          await new Promise((r) => setTimeout(r, 2000 * 2 ** attempt));
          continue;
        }
        throw new Error(`${method}: ${JSON.stringify(j.error)}`);
      }
      return j.result as T;
    }
  }
}
