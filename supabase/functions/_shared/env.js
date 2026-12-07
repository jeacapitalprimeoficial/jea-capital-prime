/* Lê variáveis de ambiente no Node (process.env) e no Supabase/Deno (Deno.env). */
export const emSupabase = () => typeof globalThis.Deno !== "undefined";
export function env(nome) {
  if (emSupabase()) { try { return globalThis.Deno.env.get(nome) ?? undefined; } catch (e) { return undefined; } }
  return globalThis.process?.env?.[nome];
}
