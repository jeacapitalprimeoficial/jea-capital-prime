/* ============================================================
   Cartas contempladas — fontes, importação e vitrine
   Fontes:
     playcontempladas → API JSON do parceiro (autorizado)
     fraga            → página pública de contemplados da Fraga e Bitello (parceiro)
     propria          → cartas cadastradas pela J&A no painel (manual ou planilha)
     amostra          → 22 cartas de exemplo (só para testes; desligada por padrão)
   ============================================================ */
import { env } from "./env.js";

export const FONTES = {
  playcontempladas: { nome: "PlayContempladas", prefixo: "P", remota: true },
  fraga: { nome: "Fraga e Bitello", prefixo: "F", remota: true },
  propria: { nome: "Cartas próprias J&A", prefixo: "J", remota: false },
  amostra: { nome: "Amostra (exemplo)", prefixo: "A", remota: false }
};
const PREFIXO_FONTE = Object.fromEntries(Object.entries(FONTES).map(([k, v]) => [v.prefixo, k]));
const FONTES_PADRAO = { playcontempladas: true, fraga: true, propria: true, amostra: false };
// Intermediação da J&A: valor fixo somado à ENTRADA das cartas de parceiros (crédito, parcelas e saldo
// devedor são da administradora e nunca mudam). Cartas próprias da J&A já têm preço final.
// "amostra" é uma cópia de cartas de parceiro, por isso também recebe o acréscimo.
export const COMISSAO_PADRAO = { imovel: 5000, veiculo: 2000 };
const FONTES_COM_COMISSAO = new Set(["playcontempladas", "fraga", "amostra"]);
const VALIDADE_MIN = 30; // minutos até buscar de novo nas fontes remotas

const URL_PLAY = () => env("PLAYCONTEMPLADAS_API") || "https://api.playcontempladas.com.br/v1/playcontempladas.com.br/contempladas/list";
const URL_FRAGA = () => env("FRAGA_URL") || "https://fragaebitelloconsorcios.com.br/contemplados";

const num = v => { const n = Number(String(v ?? "").replace(/[^\d.,-]/g, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", ".")); return Number.isFinite(n) ? n : 0; };
const numOuNulo = v => (v === null || v === undefined || v === "") ? null : num(v);
const txt = (v, max = 300) => (v === null || v === undefined) ? null : String(v).trim().slice(0, max) || null;
const segmentoDe = v => /ve[ií]c|auto|moto|caminh|carro/i.test(String(v || "")) ? "veículo" : "imóvel";
const statusDe = v => /reservad|indispon|vendid/i.test(String(v || "")) ? "reservada" : "disponível";
const dataDe = v => {
  const s = String(v || "").trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/); if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/); if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return null;
};

export function criarCartas({ db, getConfig, setConfig, now, CARTAS_AMOSTRA }) {
  const carregando = {};

  async function configComissao() {
    const c = { ...COMISSAO_PADRAO, ...((await getConfig("comissao")) || {}) };
    return { imovel: Math.max(0, Number(c.imovel) || 0), veiculo: Math.max(0, Number(c.veiculo) || 0) };
  }
  // entrada que o cliente vê (null = sob consulta)
  const entradaSite = (r, com) => !(r.entrada > 0) ? null
    : r.entrada + (FONTES_COM_COMISSAO.has(r.fonte) ? (r.segmento === "veículo" ? com.veiculo : com.imovel) : 0);
  async function configFontes() { return { ...FONTES_PADRAO, ...((await getConfig("cartas_fontes")) || {}) }; }
  async function statusFontes() { return (await getConfig("cartas_status")) || {}; }
  async function marcarStatus(fonte, dados) { const s = await statusFontes(); s[fonte] = { ...(s[fonte] || {}), ...dados }; await setConfig("cartas_status", s); }

  // Grava várias cartas por comando. destaque/oculta NÃO são sobrescritos (são decisões do fundador).
  async function gravar(lista, fonte, quando = now()) {
    const unicas = [...new Map(lista.map(x => [String(x.codigo), x])).values()];
    const cols = ["codigo", "segmento", "administradora", "status", "credito", "entrada", "parcela", "prazo", "saldo_devedor", "vencimento", "transferencia", "fundo_comum", "seguro", "observacoes", "fonte", "atualizado_em"];
    const atualiza = cols.filter(c => !["codigo", "fonte"].includes(c)).map(c => `${c} = excluded.${c}`).join(", ");
    for (let i = 0; i < unicas.length; i += 100) {
      const lote = unicas.slice(i, i + 100);
      await db().run(`INSERT INTO cartas (${cols.join(", ")}) VALUES ${lote.map(() => "(" + cols.map(() => "?").join(",") + ")").join(",")}
        ON CONFLICT (codigo, fonte) DO UPDATE SET ${atualiza}`,
        lote.flatMap(x => [String(x.codigo), x.segmento, x.administradora, x.status, x.credito, x.entrada || 0, x.parcela || 0, x.prazo || 0,
          x.saldo_devedor ?? null, x.vencimento ?? null, x.transferencia ?? null, x.fundo_comum ?? null, x.seguro ?? null, x.observacoes ?? null, fonte, quando]));
    }
    return unicas.length;
  }

  /* ---------- Leitura das fontes remotas ---------- */
  async function baixar(url, comoTexto) {
    const ctrl = new AbortController(); const to = setTimeout(() => ctrl.abort(), 25000);
    try {
      const r = await fetch(url, { headers: { Accept: comoTexto ? "text/html" : "application/json", "User-Agent": "Mozilla/5.0 (compatible; JEA-Capital-Prime/1.0; vitrine de parceiros)" }, signal: ctrl.signal });
      if (!r.ok) throw new Error("HTTP " + r.status);
      return comoTexto ? r.text() : r.json();
    } finally { clearTimeout(to); }
  }
  async function lerPlay() {
    const j = await baixar(URL_PLAY(), false);
    return (j.cotas || []).filter(c => c.codigo && c.credito && c.administradora).map(c => ({
      codigo: c.codigo, segmento: segmentoDe(c.segmento), administradora: txt(c.administradora, 80), status: statusDe(c.status),
      credito: num(c.credito), entrada: num(c.entrada), parcela: num(c.parcela), prazo: Math.round(num(c.prazo)),
      saldo_devedor: numOuNulo(c.saldo_devedor), vencimento: dataDe(c.vencimento), transferencia: numOuNulo(c.transferencia),
      fundo_comum: numOuNulo(c.fundo_comum), seguro: numOuNulo(c.seguro), observacoes: txt(c.observacoes) && c.observacoes.trim() !== "." ? txt(c.observacoes) : null
    }));
  }
  async function lerFraga() {
    const html = await baixar(URL_FRAGA(), true);
    // cada carta vem como JSON no botão de seleção: selectedRows.push({...})
    const re = /selectedRows\.push\((\{[^)]*?\})\)/g; const lista = []; let m;
    while ((m = re.exec(html))) {
      try {
        const c = JSON.parse(m[1].replace(/&quot;/g, '"').replace(/&amp;/g, "&"));
        if (!c.id || !c.valor_credito) continue;
        const prazo = Math.round(num(c.parcelas)), parcela = num(c.valor_parcela);
        lista.push({
          codigo: c.id, segmento: segmentoDe(c.categoria), administradora: txt(c.administradora, 80), status: statusDe(c.reserva),
          credito: num(c.valor_credito), entrada: num(c.entrada), parcela, prazo,
          saldo_devedor: prazo && parcela ? Math.round(prazo * parcela * 100) / 100 : null, vencimento: dataDe(c.datavencimento),
          transferencia: numOuNulo(c.taxa_transferencia), fundo_comum: numOuNulo(c.fundo), seguro: null, observacoes: null
        });
      } catch (e) { /* linha ilegível: ignora */ }
    }
    return lista;
  }
  const LEITORES = { playcontempladas: lerPlay, fraga: lerFraga };

  async function atualizarFonte(fonte) {
    if (!LEITORES[fonte]) return 0;
    if (carregando[fonte]) return carregando[fonte];
    carregando[fonte] = (async () => {
      try {
        const lista = await LEITORES[fonte]();
        if (!lista.length) throw new Error("a fonte não retornou cartas");
        const inicio = now();
        const n = await gravar(lista, fonte, inicio);
        await db().run("DELETE FROM cartas WHERE fonte = ? AND atualizado_em < ?", [fonte, inicio]); // saiu da lista do parceiro
        await marcarStatus(fonte, { atualizadoEm: inicio, quantidade: n, erro: null });
        return n;
      } catch (e) {
        await marcarStatus(fonte, { erro: e.message, tentativaEm: now() });
        throw e;
      } finally { carregando[fonte] = null; }
    })();
    return carregando[fonte];
  }

  // Atualiza fontes remotas vencidas. Se a fonte nunca foi carregada, espera; senão atualiza em segundo plano.
  async function garantirAtualizadas() {
    const [ativas, st] = await Promise.all([configFontes(), statusFontes()]);
    for (const fonte of Object.keys(LEITORES)) {
      if (!ativas[fonte]) continue;
      const ult = st[fonte] && st[fonte].atualizadoEm;
      const vencida = !ult || Date.now() - new Date(ult) > VALIDADE_MIN * 60e3;
      if (!vencida) continue;
      const tentou = st[fonte] && st[fonte].tentativaEm && Date.now() - new Date(st[fonte].tentativaEm) < 5 * 60e3;
      if (!ult && !tentou) { try { await atualizarFonte(fonte); } catch (e) { console.warn(`Cartas (${fonte}):`, e.message); } }
      else if (!tentou || ult) {
        const tarefa = atualizarFonte(fonte).catch(e => console.warn(`Cartas (${fonte}):`, e.message));
        if (globalThis.EdgeRuntime && typeof globalThis.EdgeRuntime.waitUntil === "function") globalThis.EdgeRuntime.waitUntil(tarefa);
      }
    }
  }

  /* ---------- Identificador público (não revela o parceiro) ---------- */
  const idPublico = r => FONTES[r.fonte].prefixo + r.codigo;
  function deId(id) {
    const s = String(id || ""), fonte = PREFIXO_FONTE[s[0]];
    return fonte ? { fonte, codigo: s.slice(1) } : null;
  }
  async function buscar(id) {
    const k = deId(id);
    return k ? db().get("SELECT * FROM cartas WHERE fonte = ? AND codigo = ?", [k.fonte, k.codigo]) : null;
  }

  /* ---------- Vitrine pública ---------- */
  async function listarPublico({ leadValido }) {
    await garantirAtualizadas();
    const [ativas, vitrineCfg, com] = await Promise.all([configFontes(), getConfig("vitrine"), configComissao()]);
    const vitrine = vitrineCfg || {};
    let fontes = Object.keys(FONTES).filter(f => ativas[f]);
    const campos = "codigo, fonte, segmento, administradora, status, credito, entrada, parcela, prazo, saldo_devedor, vencimento, transferencia, fundo_comum, seguro, observacoes, destaque, atualizado_em";
    const consulta = fs => fs.length ? db().all(`SELECT ${campos} FROM cartas WHERE fonte IN (${fs.map(() => "?").join(",")}) AND (oculta IS NULL OR oculta = ?) ORDER BY credito DESC`, [...fs, false]) : [];
    let linhas = await consulta(fontes);
    if (!linhas.length && !ativas.amostra) { fontes = ["amostra"]; linhas = await consulta(fontes); } // nunca deixa a vitrine vazia
    // Remove repetidas: os parceiros compartilham parte do estoque (mesmo crédito, prazo e parcela).
    // Fica a versão mais completa: com entrada informada e, no empate, pela ordem de preferência das fontes.
    // Só compara entre fontes diferentes: dentro da mesma fonte, cartas com números iguais são cartas distintas.
    const pref = { propria: 0, playcontempladas: 1, fraga: 2, amostra: 3 };
    const chave = r => [Math.round(r.credito), r.prazo, Math.round(r.parcela * 100)].join("|");
    const nota = x => (x.entrada > 0 ? 0 : 10) + pref[x.fonte] + (x.destaque ? -20 : 0);
    const fonteVencedora = new Map(); // chave -> { fonte, nota }
    for (const r of linhas) {
      const k = chave(r), atual = fonteVencedora.get(k), n = nota(r);
      if (!atual || (r.fonte !== atual.fonte && n < atual.nota)) fonteVencedora.set(k, { fonte: r.fonte, nota: n });
    }
    linhas = linhas.filter(r => fonteVencedora.get(chave(r)).fonte === r.fonte);
    const bloqueia = !!vitrine.entradaSoComCadastro && !leadValido;
    const atualizadoEm = linhas.reduce((m, r) => (r.atualizado_em > m ? r.atualizado_em : m), "");
    const cotas = linhas.map(r => {
      const o = { id: idPublico(r), codigo: r.codigo, segmento: r.segmento, administradora: r.administradora, status: r.status, credito: r.credito,
        entrada: bloqueia ? null : entradaSite(r, com), parcela: r.parcela, prazo: r.prazo };
      for (const k of ["saldo_devedor", "vencimento", "transferencia", "fundo_comum", "seguro", "observacoes"]) if (r[k] !== null && r[k] !== undefined && r[k] !== "") o[k] = r[k];
      if (r.destaque) o.destaque = true;
      return o;
    });
    return { total: cotas.length, atualizadoEm, entradaBloqueada: bloqueia, cotas };
  }

  /* ---------- Detalhe para leads (o fundador vê de qual parceiro é a carta) ---------- */
  async function enriquecerDetalhe(det) {
    if (!det || typeof det !== "object") return det;
    const com = await configComissao();
    // o lead guarda a entrada anunciada no site e a original do parceiro (para negociar com ele)
    const valores = r => ({ entrada: entradaSite(r, com), entrada_parceiro: r.entrada || null });
    const resumo = r => r && ({ id: idPublico(r), codigo: r.codigo, fonte: FONTES[r.fonte].nome, administradora: r.administradora, segmento: r.segmento, credito: r.credito, ...valores(r), parcela: r.parcela, prazo: r.prazo });
    if (det.carta_id) {
      const r = await buscar(det.carta_id);
      if (r) Object.assign(det, { carta: r.codigo, fonte: FONTES[r.fonte].nome, administradora: r.administradora, credito: r.credito, ...valores(r), parcela: r.parcela, prazo: r.prazo });
    }
    if (Array.isArray(det.juncao_ids)) {
      const itens = (await Promise.all(det.juncao_ids.slice(0, 20).map(buscar))).filter(Boolean).map(resumo);
      det.juncao = itens;
      det.credito = itens.reduce((s, x) => s + (x.credito || 0), 0);
      det.parcela = itens.reduce((s, x) => s + (x.parcela || 0), 0);
      delete det.juncao_ids;
    }
    return det;
  }

  /* ---------- Painel do fundador ---------- */
  async function listarAdmin({ q, fonte, segmento, status, so }) {
    await garantirAtualizadas();
    const w = [], p = [];
    if (fonte) { w.push("fonte = ?"); p.push(fonte); }
    if (segmento) { w.push("segmento = ?"); p.push(segmento); }
    if (status) { w.push("status = ?"); p.push(status); }
    if (so === "destaques") { w.push("destaque = ?"); p.push(true); }
    if (so === "ocultas") { w.push("oculta = ?"); p.push(true); }
    if (q) { w.push("(codigo LIKE ? OR LOWER(administradora) LIKE ?)"); p.push("%" + q + "%", "%" + String(q).toLowerCase() + "%"); }
    const where = w.length ? "WHERE " + w.join(" AND ") : "";
    const tot = await db().get(`SELECT COUNT(*) AS n FROM cartas ${where}`, p);
    const linhas = await db().all(`SELECT * FROM cartas ${where} ORDER BY destaque DESC, credito DESC LIMIT 300`, p);
    const com = await configComissao();
    return { total: Number(tot.n), comissao: com, cartas: linhas.map(r => ({ ...r, id: idPublico(r), fonteNome: FONTES[r.fonte].nome, entrada_site: entradaSite(r, com) })) };
  }
  async function resumoFontes() {
    await garantirAtualizadas();
    const ativas = await configFontes(), st = await statusFontes();
    const cont = await db().all("SELECT fonte, COUNT(*) AS n, SUM(CASE WHEN destaque = ? THEN 1 ELSE 0 END) AS d, SUM(CASE WHEN oculta = ? THEN 1 ELSE 0 END) AS o FROM cartas GROUP BY fonte", [true, true]);
    return Object.entries(FONTES).map(([k, v]) => {
      const c = cont.find(x => x.fonte === k) || {};
      return { fonte: k, nome: v.nome, remota: v.remota, ativa: !!ativas[k], quantidade: Number(c.n || 0), destaques: Number(c.d || 0), ocultas: Number(c.o || 0), ...(st[k] || {}) };
    });
  }

  // Normaliza uma carta própria (formulário do painel ou linha de planilha)
  function normalizarPropria(x) {
    const g = (...nomes) => { for (const n of nomes) for (const k of Object.keys(x)) if (k.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z]/g, "") === n) return x[k]; return undefined; };
    const codigo = txt(g("codigo", "cod", "id"), 40);
    const c = {
      codigo, segmento: segmentoDe(g("tipo", "segmento", "categoria", "bem")), administradora: txt(g("administradora", "adm"), 80),
      status: statusDe(g("situacao", "status")), credito: num(g("credito", "valorcredito", "valordocredito")), entrada: num(g("entrada", "valorentrada")),
      prazo: Math.round(num(g("parcelas", "prazo", "qtdparcelas"))), parcela: num(g("valorparcela", "parcela", "valordaparcela")),
      saldo_devedor: numOuNulo(g("saldodevedor", "saldo")), vencimento: dataDe(g("vencimento", "proximovencimento", "datavencimento")),
      transferencia: numOuNulo(g("taxatransferencia", "transferencia")), fundo_comum: numOuNulo(g("fundocomum", "fundo")), seguro: numOuNulo(g("seguro")),
      observacoes: txt(g("observacoes", "obs"), 500)
    };
    if (!c.saldo_devedor && c.prazo && c.parcela) c.saldo_devedor = Math.round(c.prazo * c.parcela * 100) / 100;
    const erros = [];
    if (!c.codigo) erros.push("código");
    if (!c.administradora) erros.push("administradora");
    if (!(c.credito > 0)) erros.push("crédito");
    if (!(c.prazo > 0)) erros.push("parcelas");
    if (!(c.parcela > 0)) erros.push("valor da parcela");
    return { carta: c, erros };
  }
  async function salvarPropria(dados) {
    const { carta, erros } = normalizarPropria(dados);
    if (erros.length) return { erro: "Preencha: " + erros.join(", ") };
    await gravar([carta], "propria");
    if (dados.destaque !== undefined) await db().run("UPDATE cartas SET destaque = ? WHERE fonte = 'propria' AND codigo = ?", [!!dados.destaque, carta.codigo]);
    return { ok: true, id: FONTES.propria.prefixo + carta.codigo };
  }
  async function importarPlanilha(linhas, substituir) {
    const boas = [], problemas = [];
    linhas.slice(0, 5000).forEach((l, i) => { const { carta, erros } = normalizarPropria(l || {}); if (erros.length) problemas.push({ linha: i + 2, faltando: erros }); else boas.push(carta); });
    const inicio = now();
    const n = boas.length ? await gravar(boas, "propria", inicio) : 0;
    if (substituir && n) await db().run("DELETE FROM cartas WHERE fonte = 'propria' AND atualizado_em < ?", [inicio]);
    await marcarStatus("propria", { atualizadoEm: inicio, quantidade: Number((await db().get("SELECT COUNT(*) AS n FROM cartas WHERE fonte = 'propria'")).n) });
    return { importadas: n, problemas: problemas.slice(0, 50), totalProblemas: problemas.length };
  }

  async function semearAmostra() {
    const c = await db().get("SELECT COUNT(*) AS n FROM cartas WHERE fonte = 'amostra'");
    if (!Number(c.n)) await gravar(CARTAS_AMOSTRA.map(x => ({ ...x, segmento: segmentoDe(x.segmento), status: statusDe(x.status), saldo_devedor: x.prazo * x.parcela })), "amostra");
  }

  return { FONTES, configFontes, configComissao, atualizarFonte, garantirAtualizadas, listarPublico, enriquecerDetalhe, buscar, deId, listarAdmin, resumoFontes, salvarPropria, importarPlanilha, semearAmostra };
}
