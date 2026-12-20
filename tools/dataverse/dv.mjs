// Minimal Dataverse Web API helper with MSAL interactive auth + file token cache.
import { PublicClientApplication } from "@azure/msal-node";
import { Agent, setGlobalDispatcher } from "undici";
setGlobalDispatcher(new Agent({ headersTimeout: 6 * 60 * 1000, bodyTimeout: 6 * 60 * 1000 }));
import { exec } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
export const ORG = "https://org319b4ea9.crm4.dynamics.com";
const TENANT = "c515f6b1-812f-4d6c-9542-d914e95b3df1";
const CLIENT_ID = "9cee029c-6210-4654-90bb-17e6e9d36617"; // Power Platform CLI public client
// Token cache lives outside the repo so it is never committed.
const CACHE = path.join(process.env.USERPROFILE || process.env.HOME || here, ".amp-dataverse", "tokencache.json");

const cachePlugin = {
  beforeCacheAccess: async (ctx) => { if (fs.existsSync(CACHE)) ctx.tokenCache.deserialize(fs.readFileSync(CACHE, "utf8")); },
  afterCacheAccess: async (ctx) => { if (ctx.cacheHasChanged) fs.writeFileSync(CACHE, ctx.tokenCache.serialize()); },
};
const pca = new PublicClientApplication({
  auth: { clientId: CLIENT_ID, authority: `https://login.microsoftonline.com/${TENANT}` },
  cache: { cachePlugin },
});
const scopes = [`${ORG}/user_impersonation`];
let token = null, tokenExp = 0;

export async function getToken() {
  if (token && Date.now() < tokenExp - 120000) return token;
  const accounts = await pca.getTokenCache().getAllAccounts();
  let res = null;
  if (accounts.length) {
    try { res = await pca.acquireTokenSilent({ account: accounts[0], scopes }); } catch { res = null; }
  }
  if (!res) {
    res = await pca.acquireTokenInteractive({
      scopes,
      openBrowser: async (url) => { exec(`start "" "${url}"`, { shell: "cmd.exe" }); },
      successTemplate: "Signed in. You can close this tab.",
    });
  }
  token = res.accessToken; tokenExp = res.expiresOn ? res.expiresOn.getTime() : Date.now() + 3000000;
  return token;
}

export async function api(method, rel, body, extraHeaders = {}) {
  const url = rel.startsWith("http") ? rel : `${ORG}/api/data/v9.2/${rel}`;
  for (let attempt = 0; attempt < 6; attempt++) {
    const t = await getToken();
    let r;
    try {
      r = await fetch(url, {
        method,
        headers: {
          Authorization: `Bearer ${t}`, Accept: "application/json", "Content-Type": "application/json; charset=utf-8",
          "OData-MaxVersion": "4.0", "OData-Version": "4.0", ...extraHeaders,
        },
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch (e) {
      // Dropped connection: retry reads only (a write may already have gone through; build.mjs re-checks on its next run).
      if (method === "GET" && attempt < 5) { await new Promise((s) => setTimeout(s, 5000 * (attempt + 1))); continue; }
      throw e;
    }
    if (r.status === 429 || r.status === 503 || (r.status >= 500 && /concurrent|locked|try again|timeout/i.test(await r.clone().text()))) {
      const wait = Number(r.headers.get("Retry-After") || 5) * 1000 * (attempt + 1);
      await new Promise((s) => setTimeout(s, wait));
      continue;
    }
    const text = await r.text();
    const json = text ? (() => { try { return JSON.parse(text); } catch { return text; } })() : null;
    if (!r.ok) { const e = new Error(`${method} ${rel} -> ${r.status}: ${json?.error?.message || text}`); e.status = r.status; throw e; }
    return json;
  }
  throw new Error(`${method} ${rel} -> retries exhausted`);
}
