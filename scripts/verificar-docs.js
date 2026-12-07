/* Confere se docs/API.md documenta exatamente as rotas que existem no código.
   Uso: npm run docs:verificar   (sai com erro se houver diferença) */
import fs from "node:fs";
import { fileURLToPath } from "node:url";

const raiz = fileURLToPath(new URL("..", import.meta.url));
const codigo = ["supabase/functions/_shared/app.js", "supabase/functions/_shared/cartas.js"]
  .map(f => fs.readFileSync(raiz + f, "utf8")).join("\n");
const doc = fs.readFileSync(raiz + "docs/API.md", "utf8");

const doCodigo = new Set([...codigo.matchAll(/route\("([A-Z]+)",\s*"([^"]+)"/g)].map(m => `${m[1]} ${m[2]}`));
// linhas de tabela: | MÉTODO | `/api/...` |
const daDoc = new Set([...doc.matchAll(/^\|\s*(GET|POST|PUT|PATCH|DELETE)\s*\|\s*`([^`]+)`/gm)].map(m => `${m[1]} ${m[2]}`));

const semDoc = [...doCodigo].filter(r => !daDoc.has(r)).sort();
const sobrando = [...daDoc].filter(r => !doCodigo.has(r)).sort();

console.log(`Rotas no código: ${doCodigo.size} · documentadas: ${daDoc.size}`);
if (semDoc.length) console.log("\nNo código, mas FALTAM em docs/API.md:\n  " + semDoc.join("\n  "));
if (sobrando.length) console.log("\nEm docs/API.md, mas NÃO existem mais no código:\n  " + sobrando.join("\n  "));
if (semDoc.length || sobrando.length) { console.log("\nAtualize docs/API.md."); process.exit(1); }
console.log("Documentação da API em dia.");
