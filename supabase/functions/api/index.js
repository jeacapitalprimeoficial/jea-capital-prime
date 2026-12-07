// Supabase Edge Function "api" — toda a API do site.
// Endereço: https://<projeto>.supabase.co/functions/v1/api/...
// Usa o mesmo núcleo (_shared/app.js) do servidor local.
import { Buffer } from "node:buffer";
import { handle } from "../_shared/app.js";

Deno.serve(async request => {
  const url = new URL(request.url);
  const body = ["GET", "HEAD", "OPTIONS"].includes(request.method) ? Buffer.alloc(0) : Buffer.from(await request.arrayBuffer());
  const ip = (request.headers.get("x-forwarded-for") || "").split(",")[0].trim() || request.headers.get("cf-connecting-ip") || "?";
  const r = await handle({
    method: request.method,
    pathname: url.pathname,
    query: url.searchParams,
    headers: Object.fromEntries(request.headers),
    ip,
    body
  });
  return new Response(r.body, { status: r.status, headers: r.headers });
});
