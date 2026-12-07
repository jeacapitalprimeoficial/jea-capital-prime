// ARQUIVO GERADO por scripts/sincronizar.js — edite o original em jea-capital-prime/js/data.js
/* ============================================================
   J&A Capital Prime — conteúdo PADRÃO do site.
   O servidor usa este arquivo apenas para preencher o banco na
   primeira vez. Depois disso, o conteúdo vem do banco de dados e
   é editado pelo Painel do Fundador (admin.html).
   ============================================================ */

var JEA_ROOT = typeof window !== "undefined" ? window : globalThis;

JEA_ROOT.JEA_DEFAULTS = {
  empresa: {
    nome: "J&A Capital Prime",
    slogan: "Investimentos • Estratégias • Patrimônio",
    bio: "Te mostramos como investir de maneira inteligente e estratégica. Compra de imóveis, automóveis e construção de patrimônio.",
    instagram: "https://www.instagram.com/jeacapitalprime",
    whatsapp: "5514996568433",           // WhatsApp oficial (DDI+DDD+número)
    telefone: "(14) 99656-8433",
    email: "contato@jeacapitalprime.com.br", // TODO
    endereco: "Rua Capitão João Gomide, 93 — Vila Santo Antônio, São José do Rio Preto/SP — CEP 15014-320",
    horario: "Segunda a sexta: 8h às 18h\nSábado: 8h às 13h\nDomingo: fechado",
    cnpj: "00.000.000/0001-00",          // TODO
    logoUrl: ""                          // logo enviada no painel (vazio = logo oficial em img/logo-marca.png)
  },

  home: {
    heroTitulo: "Seu patrimônio construído com <span class='gold-text'>estratégia</span>, não com juros.",
    heroSubtitulo: "Consórcio de imóveis e automóveis com as administradoras mais sólidas do país, cartas contempladas prontas para uso e uma consultoria que acompanha você do planejamento à chave na mão.",
    heroImagem: "https://images.unsplash.com/photo-1613490493576-7fde63acd811?auto=format&fit=crop&w=1800&q=70",
    // Resultados publicados no Instagram
    kpis: [
      { valor: "R$ 7,5 mi", label: "comercializados em setembro/2025", fonte: "Resultado publicado @jeacapitalprime" },
      { valor: "R$ 5,6 mi", label: "comercializados em outubro/2025", fonte: "Resultado publicado @jeacapitalprime" },
      { valor: "Escritório Destaque", label: "Serello Consórcios — out/2025", fonte: "Premiação Serello" },
      { valor: "3 parceiras", label: "Rodobens, HS e Serello", fonte: "Administradoras autorizadas pelo BACEN" }
    ],
    mercado: [
      { valor: "12,7 mi", label: "brasileiros com consórcio ativo (nov/2025)", fonte: "ABAC" },
      { valor: "+15%", label: "de cotas vendidas em 2025 vs 2024", fonte: "ABAC" },
      { valor: "R$ 283 bi", label: "em créditos de imóveis comercializados (2025)", fonte: "Anuário ABAC 2026" },
      { valor: "0%", label: "de juros — só taxa de administração diluída", fonte: "Lei 11.795/2008" }
    ]
  },

  /* Administradoras parceiras.
     ATENÇÃO: taxas abaixo são PROVISÓRIAS e ilustrativas, apenas para o layout.
     Serão substituídas pelas tabelas oficiais de cada empresa. */
  parceiras: [
    /* Tabelas oficiais (faixas de crédito e parcela) recebidas em 08/12/2026.
       Cada linha: { credito, parcela, prazo, meia (true = meia parcela até a contemplação), parcela_cheia (integral, quando informada) }.
       HS e Serello: o site mostra só a MEIA parcela (decisão de 08/12/2026). Rodobens: parcela INTEGRAL.
       Ao trocar uma tabela aqui, mude "tabelaVersao": bancos já existentes recebem a tabela nova na próxima inicialização
       (sobrescreve edições feitas no painel para aquela administradora/tipo). */
    {
      id: "rodobens", nome: "Rodobens Consórcio", curto: "Rodobens",
      segmentos: ["imovel"],
      destaque: "Rating AA+(bra) pela Fitch Ratings",
      taxas: { imovel: { adm: 0.20, fundo: 0.02, seguro: 0.0003, prazos: [120, 150, 180, 200, 220], min: 100000, max: 200000,
        // parcela INTEGRAL; prazo ainda não informado (pendente)
        tabelaVersao: "2026-12-08c",
        tabela: [{ credito: 100000, parcela: 600, seguro: true }, { credito: 200000, parcela: 1200, seguro: true }] } },
      tabelaOficial: true
    },
    {
      id: "hs", nome: "HS Consórcios", curto: "HS",
      segmentos: ["imovel", "auto"],
      destaque: "Grupos em andamento para imóvel e automóvel",
      taxas: {
        // MEIA parcela, 220 meses. "150.000,09" da arte foi considerado 150.000,00 (confirmar).
        imovel: { adm: 0.19, fundo: 0.02, seguro: 0.0004, prazos: [220], min: 100000, max: 800000, tabelaVersao: "2026-12-08b",
          tabela: [
            [100000, 279.54], [125000, 349], [150000, 419], [166000, 508], [180000, 503], [198000, 610],
            [200000, 559], [220000, 678], [250000, 698], [280000, 782], [300000, 838], [360000, 1027],
            [420000, 1174], [472000, 1321], [525000, 1467], [600000, 1677], [700000, 1957], [800000, 2236]
          ].map(([credito, parcela]) => ({ credito, parcela, prazo: 220, meia: true })) },
        // MEIA parcela, 120 meses (bate com taxa adm. 15% + fundo 1%)
        auto: { adm: 0.15, fundo: 0.01, seguro: 0, prazos: [120], min: 150000, max: 250000, tabelaVersao: "2026-12-08b",
          tabela: [[150000, 724.95], [180000, 869.94], [200000, 966.60], [220000, 1063.26], [250000, 1208.25]]
            .map(([credito, parcela]) => ({ credito, parcela, prazo: 120, meia: true })) }
      },
      tabelaOficial: true
    },
    {
      id: "serello", nome: "Serello Consórcios", curto: "Serello",
      segmentos: ["imovel", "auto"],
      destaque: "J&A é Escritório Destaque Serello",
      taxas: {
        // imóvel: tabela ainda não recebida — usa a fórmula (estimativa), prazo padrão 220 meses
        imovel: { adm: 0.21, fundo: 0.015, seguro: 0.0004, prazos: [220], min: 100000, max: 1500000 },
        // MEIA parcela, 120 meses, adm. 15% + fundo 1% — grupos 6101 (nov/2024) e 6102 (jul/2025)
        auto: { adm: 0.15, fundo: 0.01, seguro: 0, prazos: [120], min: 50000, max: 210200, tabelaVersao: "2026-12-08b",
          tabela: [
            [50000, 241.66, 483.33], [60000, 290, 580], [70000, 338.33, 676.66], [105100, 507.94, 1016],
            [126120, 609.54, 1219.20], [147140, 711.13, 1422.40], [168160, 812.71, 1625.60],
            [189180, 914.31, 1828.80], [210200, 1015.90, 2032.01]
          ].map(([credito, parcela, parcela_cheia]) => ({ credito, parcela, prazo: 120, meia: true, parcela_cheia })) }
      },
      tabelaOficial: false
    }
  ],

  // Financiamento usado no comparativo (CET médio de mercado — ajustável no painel)
  financiamento: { imovel: { jurosAno: 0.125, entrada: 0.20 }, auto: { jurosAno: 0.24, entrada: 0.20 } },

  // Depoimentos: somente reais, enviados por clientes ou cadastrados no Painel do Fundador (tabela "depoimentos").
  depoimentos: []
};

/* Amostra de cartas contempladas no mesmo formato da API do PlayContempladas
   (api.playcontempladas.com.br/v1/<projeto>/contempladas/list), capturada em 01/12/2026.
   Em produção, um backend/proxy da J&A busca a lista atualizada (a API não libera CORS). */
JEA_ROOT.JEA_CARTAS_AMOSTRA = [
  { codigo:"14182", segmento:"imóvel",  administradora:"HS Consórcios", status:"disponível", credito:1138200, entrada:451790, parcela:6920,  prazo:188 },
  { codigo:"14168", segmento:"imóvel",  administradora:"Rodobens",      status:"disponível", credito:1000000, entrada:445190, parcela:5950,  prazo:213 },
  { codigo:"14154", segmento:"imóvel",  administradora:"Rodobens",      status:"disponível", credito:817800,  entrada:331190, parcela:5097,  prazo:178 },
  { codigo:"14151", segmento:"imóvel",  administradora:"HS Consórcios", status:"disponível", credito:801000,  entrada:311990, parcela:5577,  prazo:186 },
  { codigo:"14144", segmento:"imóvel",  administradora:"Serello",       status:"disponível", credito:735341,  entrada:313490, parcela:4543,  prazo:195 },
  { codigo:"14107", segmento:"imóvel",  administradora:"Rodobens",      status:"disponível", credito:595000,  entrada:225190, parcela:4575,  prazo:168 },
  { codigo:"14087", segmento:"imóvel",  administradora:"Serello",       status:"disponível", credito:510015,  entrada:219190, parcela:3035,  prazo:205 },
  { codigo:"14073", segmento:"imóvel",  administradora:"HS Consórcios", status:"disponível", credito:491600,  entrada:201990, parcela:4958,  prazo:88  },
  { codigo:"14051", segmento:"imóvel",  administradora:"HS Consórcios", status:"disponível", credito:448900,  entrada:183990, parcela:3181,  prazo:168 },
  { codigo:"14039", segmento:"imóvel",  administradora:"HS Consórcios", status:"reservada",  credito:430200,  entrada:175990, parcela:2976,  prazo:169 },
  { codigo:"14194", segmento:"imóvel",  administradora:"Caixa",         status:"disponível", credito:3120000, entrada:1295890,parcela:19300, prazo:188 },
  { codigo:"14189", segmento:"imóvel",  administradora:"Itaú",          status:"disponível", credito:1449990, entrada:695990, parcela:9911,  prazo:149 },
  { codigo:"14188", segmento:"imóvel",  administradora:"Porto Seguro",  status:"disponível", credito:1420000, entrada:710190, parcela:10275, prazo:115 },
  { codigo:"14166", segmento:"imóvel",  administradora:"CNP Embracon",  status:"disponível", credito:964000,  entrada:422190, parcela:16176, prazo:41  },
  { codigo:"14178", segmento:"imóvel",  administradora:"Santander",     status:"disponível", credito:1065000, entrada:480890, parcela:13730, prazo:62  },
  { codigo:"12989", segmento:"veículo", administradora:"Randon",        status:"disponível", credito:198000,  entrada:58990,  parcela:9140,  prazo:22  },
  { codigo:"12988", segmento:"veículo", administradora:"Porto VP",      status:"disponível", credito:188021,  entrada:113290, parcela:3287,  prazo:48  },
  { codigo:"12987", segmento:"veículo", administradora:"Magalu",        status:"disponível", credito:185850,  entrada:83990,  parcela:2332,  prazo:88  },
  { codigo:"12986", segmento:"veículo", administradora:"Caixa",         status:"disponível", credito:183300,  entrada:49890,  parcela:6010,  prazo:34  },
  { codigo:"12985", segmento:"veículo", administradora:"Porto VP",      status:"reservada",  credito:179100,  entrada:99990,  parcela:2278,  prazo:56  },
  { codigo:"12984", segmento:"veículo", administradora:"Caixa",         status:"disponível", credito:177000,  entrada:44890,  parcela:6660,  prazo:29  },
  { codigo:"13073", segmento:"veículo", administradora:"Scania",        status:"disponível", credito:1300100, entrada:552190, parcela:18386, prazo:64  }
];

// Também pode ser lido pelo servidor (Node)
if (typeof module === "object" && module.exports) module.exports = { JEA_DEFAULTS: JEA_ROOT.JEA_DEFAULTS, JEA_CARTAS_AMOSTRA: JEA_ROOT.JEA_CARTAS_AMOSTRA };
