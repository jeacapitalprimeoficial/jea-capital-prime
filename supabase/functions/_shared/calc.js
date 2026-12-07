// ARQUIVO GERADO por scripts/sincronizar.js — edite o original em jea-capital-prime/js/calc.js
/* Cálculo de simulação — compartilhado entre o site (navegador) e o servidor.
   Fórmula padrão de consórcio (provisória até receber as tabelas oficiais):
     parcela = crédito × (1 + taxa adm + fundo de reserva) / prazo + seguro mensal
   Financiamento (comparativo): Tabela Price sobre (crédito − entrada). */
(function (root, factory) {
  const api = factory();
  root.JEACalc = api;
  if (typeof module === "object" && module && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : (typeof self !== "undefined" ? self : this), function () {
  function simular(conteudo, { parceiraId, segmento, credito, prazo }) {
    const p = (conteudo.parceiras || []).find(x => x.id === parceiraId);
    const t = p && p.taxas && p.taxas[segmento];
    if (!t) return null;
    credito = Number(credito); prazo = Number(prazo);
    if (!(credito > 0) || !(prazo > 0)) return null;
    const totalTaxas = t.adm + t.fundo;
    const seguroMensal = credito * t.seguro;
    const parcela = (credito * (1 + totalTaxas)) / prazo + seguroMensal;
    const parcelaReduzida = (credito * 0.7 * (1 + totalTaxas)) / prazo + seguroMensal;
    const totalConsorcio = parcela * prazo;

    const f = conteudo.financiamento[segmento];
    const principal = credito * (1 - f.entrada);
    const i = Math.pow(1 + f.jurosAno, 1 / 12) - 1;
    const pmt = principal * i / (1 - Math.pow(1 + i, -prazo));
    const totalFin = pmt * prazo + credito * f.entrada;

    return {
      parceira: p, taxas: t, credito, prazo, parcela, parcelaReduzida, totalConsorcio,
      custoConsorcio: totalConsorcio - credito,
      financiamento: { parcela: pmt, entrada: credito * f.entrada, total: totalFin, juros: totalFin - credito, taxaAno: f.jurosAno },
      economia: totalFin - totalConsorcio,
      lanceSugerido: credito * 0.25
    };
  }
  return { simular };
});
