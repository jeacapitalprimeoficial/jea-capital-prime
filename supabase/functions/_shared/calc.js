// ARQUIVO GERADO por scripts/sincronizar.js — edite o original em jea-capital-prime/js/calc.js
/* Cálculo de simulação — compartilhado entre o site (navegador) e o servidor.

   Dois modos, por administradora e tipo de bem:
   1) TABELA (preferido): a administradora informa as faixas de crédito e a parcela de cada uma
      (taxas.<segmento>.tabela = [{ credito, parcela, prazo?, meia?, seguro?, parcela_cheia? }]). O simulador usa
      exatamente esses valores. Sem prazo informado, não calcula custo total nem comparativo.
      "meia: true" = a parcela da tabela é a MEIA parcela (paga até a contemplação; depois ela sobe).
      Nesse caso o simulador mostra só a meia parcela e não calcula custo total nem comparativo,
      porque o valor depois da contemplação depende da regra da administradora.
   2) FÓRMULA (quando não há tabela, ou com usarFormula: true):
        parcela = crédito × (1 + taxa adm + fundo de reserva) / prazo + seguro mensal

   Financiamento (comparativo): Tabela Price sobre (crédito − entrada). */
(function (root, factory) {
  const api = factory();
  root.JEACalc = api;
  if (typeof module === "object" && module && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : (typeof self !== "undefined" ? self : this), function () {
  function taxasDe(conteudo, parceiraId, segmento) {
    const p = (conteudo.parceiras || []).find(x => x.id === parceiraId);
    return { p, t: p && p.taxas && p.taxas[segmento] };
  }
  // faixas de crédito da tabela (vazio = administradora sem tabela → usa fórmula)
  function faixas(conteudo, parceiraId, segmento) {
    const { t } = taxasDe(conteudo, parceiraId, segmento);
    return t && Array.isArray(t.tabela) ? t.tabela.filter(l => l && l.credito > 0 && l.parcela > 0).slice().sort((a, b) => a.credito - b.credito) : [];
  }
  function financiamento(conteudo, segmento, credito, prazo) {
    const f = conteudo.financiamento && conteudo.financiamento[segmento];
    if (!f || !(prazo > 0)) return null;
    const principal = credito * (1 - f.entrada);
    const i = Math.pow(1 + f.jurosAno, 1 / 12) - 1;
    const pmt = principal * i / (1 - Math.pow(1 + i, -prazo));
    const total = pmt * prazo + credito * f.entrada;
    return { parcela: pmt, entrada: credito * f.entrada, total, juros: total - credito, taxaAno: f.jurosAno };
  }

  function simular(conteudo, { parceiraId, segmento, credito, prazo, usarFormula }) {
    const { p, t } = taxasDe(conteudo, parceiraId, segmento);
    if (!t) return null;
    credito = Number(credito); prazo = Number(prazo);
    if (!(credito > 0)) return null;

    const tab = usarFormula ? [] : faixas(conteudo, parceiraId, segmento);
    if (tab.length) {
      const l = tab.find(x => Math.abs(x.credito - credito) < 1);
      if (!l) return null; // na tabela só valem as faixas oficiais
      const pz = Number(l.prazo) > 0 ? Number(l.prazo) : null;
      const meia = !!l.meia, seguroIncluso = !!l.seguro;
      // custo total e comparativo só quando a tabela informa o prazo e a parcela é integral
      const total = pz && !meia ? l.parcela * pz : null;
      const fin = total !== null ? financiamento(conteudo, segmento, l.credito, pz) : null;
      return {
        modo: "tabela", parceira: p, taxas: t, credito: l.credito, prazo: pz, parcela: l.parcela, meia, seguroIncluso,
        parcelaCheia: null, parcelaReduzida: null, totalConsorcio: total,
        custoConsorcio: total !== null ? total - l.credito : null,
        financiamento: fin, economia: fin && total !== null ? fin.total - total : null,
        lanceSugerido: l.credito * 0.25
      };
    }

    if (!(prazo > 0)) return null;
    const totalTaxas = t.adm + t.fundo;
    const seguroMensal = credito * t.seguro;
    const parcela = (credito * (1 + totalTaxas)) / prazo + seguroMensal;
    const parcelaReduzida = (credito * 0.7 * (1 + totalTaxas)) / prazo + seguroMensal;
    const totalConsorcio = parcela * prazo;
    const fin = financiamento(conteudo, segmento, credito, prazo);
    return {
      modo: "formula", parceira: p, taxas: t, credito, prazo, parcela, parcelaReduzida, parcelaCheia: null, totalConsorcio,
      custoConsorcio: totalConsorcio - credito,
      financiamento: fin, economia: fin ? fin.total - totalConsorcio : null,
      lanceSugerido: credito * 0.25
    };
  }
  return { simular, faixas };
});
