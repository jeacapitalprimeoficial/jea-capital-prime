/* Copia para a Edge Function os arquivos que também são usados pelo site:
     jea-capital-prime/js/data.js  → supabase/functions/_shared/data.js
     jea-capital-prime/js/calc.js  → supabase/functions/_shared/calc.js
     supabase/schema.sql           → supabase/functions/_shared/schema.js
   Roda sozinho no "npm start" e na publicação pelo GitHub. */
import fs from "node:fs";
import { fileURLToPath } from "node:url";

const raiz = fileURLToPath(new URL("..", import.meta.url));
const destino = raiz + "supabase/functions/_shared/";
const aviso = "// ARQUIVO GERADO por scripts/sincronizar.js — edite o original em ";

for (const nome of ["data.js", "calc.js"])
  fs.writeFileSync(destino + nome, aviso + "jea-capital-prime/js/" + nome + "\n" + fs.readFileSync(raiz + "jea-capital-prime/js/" + nome, "utf8"));

const sql = fs.readFileSync(raiz + "supabase/schema.sql", "utf8");
fs.writeFileSync(destino + "schema.js", aviso + "supabase/schema.sql\nexport const SCHEMA_SQL = " + JSON.stringify(sql) + ";\n");
console.log("Arquivos compartilhados sincronizados.");
