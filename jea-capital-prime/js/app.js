/* ============================================================
   J&A Capital Prime — núcleo do front-end
   Todas as informações (conteúdo, leads, simulações, documentos)
   são lidas e gravadas no banco de dados pela API do servidor (/api).
   O navegador guarda apenas conveniências do visitante: dados já
   digitados, UTM de origem e o token de sessão.
   ============================================================ */
(function () {
  const LS = {
    get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
    del(k) { try { localStorage.removeItem(k); } catch (e) {} }
  };
  const SS = {
    get(k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { sessionStorage.setItem(k, v); } catch (e) {} },
    del(k) { try { sessionStorage.removeItem(k); } catch (e) {} }
  };

  const fmt = {
    brl: (v, dec = 2) => (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: dec, maximumFractionDigits: dec }),
    brl0: v => fmt.brl(v, 0),
    num: v => (Number(v) || 0).toLocaleString("pt-BR"),
    pct: v => (v * 100).toLocaleString("pt-BR", { maximumFractionDigits: 3 }) + "%",
    date: iso => new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })
  };
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  const phoneMask = el => el && el.addEventListener("input", () => {
    let d = el.value.replace(/\D/g, "").slice(0, 11);
    if (d.length > 10) el.value = `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
    else if (d.length > 6) el.value = `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
    else if (d.length > 2) el.value = `(${d.slice(0, 2)}) ${d.slice(2)}`;
    else el.value = d;
  });
  const moneyMask = el => el && el.addEventListener("input", () => {
    const d = el.value.replace(/\D/g, "");
    el.value = d ? Number(d).toLocaleString("pt-BR") : "";
  });
  const parseMoney = s => Number(String(s).replace(/\D/g, "")) || 0;

  /* ---------- Sessões ---------- */
  const auth = {
    token: tipo => tipo === "fundador" ? SS.get("jea_token_fundador") : LS.get("jea_token_cliente", null),
    set: (tipo, token) => tipo === "fundador" ? SS.set("jea_token_fundador", token) : LS.set("jea_token_cliente", token),
    clear: tipo => tipo === "fundador" ? SS.del("jea_token_fundador") : LS.del("jea_token_cliente")
  };

  /* ---------- API ---------- */
  async function api(path, { method = "GET", body, raw, headers = {}, as = "cliente", blob } = {}) {
    const h = { ...headers };
    const tk = auth.token(as);
    if (tk) h.Authorization = "Bearer " + tk;
    let payload;
    if (raw !== undefined) payload = raw;
    else if (body !== undefined) { h["Content-Type"] = "application/json"; payload = JSON.stringify(body); }
    let r;
    // No Supabase, roda a função na mesma região do banco (cada consulta fica local; sem isso
    // a resposta levava ~5 s). Vai como parâmetro, e não cabeçalho, para não exigir pré-verificação CORS.
    let url = (window.JEA_API_BASE || "") + path;
    if (window.JEA_API_BASE && window.JEA_API_REGIAO) url += (url.includes("?") ? "&" : "?") + "forceFunctionRegion=" + encodeURIComponent(window.JEA_API_REGIAO);
    try { r = await fetch(url, { method, headers: h, body: payload }); }
    catch (e) { throw new Error("Sem conexão com o servidor. Tente novamente."); }
    if (r.status === 401 && tk) auth.clear(as);
    if (!r.ok) {
      let msg = "Erro " + r.status;
      try { msg = (await r.json()).erro || msg; } catch (e) {}
      const err = new Error(msg); err.status = r.status; throw err;
    }
    return blob ? r.blob() : r.json();
  }

  /* ---------- Origem do visitante (UTM) ---------- */
  (function trackSource() {
    const p = new URLSearchParams(location.search);
    if (p.get("utm_source") || p.get("utm_campaign"))
      LS.set("jea_utm", { source: p.get("utm_source"), medium: p.get("utm_medium"), campaign: p.get("utm_campaign") });
  })();
  const pagina = () => location.pathname.split("/").pop() || "index.html";

  /* ---------- Conteúdo do site (vem do banco) ---------- */
  let C = window.JEA_DEFAULTS || {};
  const content = () => C;
  const ready = (async () => {
    try { C = await api("/api/conteudo"); }
    catch (e) { console.warn("Conteúdo padrão em uso (servidor indisponível):", e.message); }
    if (document.readyState === "loading") await new Promise(r => document.addEventListener("DOMContentLoaded", r));
    renderChrome();
    if (!/admin\.html$/.test(location.pathname))
      api("/api/eventos", { method: "POST", body: { tipo: "pageview", pagina: pagina(), utm: LS.get("jea_utm", null) } }).catch(() => {});
    return C;
  })();

  /* ---------- Cartas contempladas ---------- */
  // Vitrine completa: { total, atualizadoEm, entradaBloqueada, cotas:[{ id, codigo, segmento, administradora, status, credito, entrada, parcela, prazo, ... }] }
  let vitrineCache = null, vitrinePedido = null;
  // guarda o pedido em andamento: chamadas simultâneas reaproveitam a mesma resposta
  const vitrine = (recarregar = false) => {
    if (!vitrinePedido || recarregar) {
      const lead = LS.get("jea_lead_id", null);
      vitrinePedido = api("/api/cartas" + (lead ? "?lead=" + encodeURIComponent(lead) : ""))
        .catch(e => ({ total: 0, cotas: [], erro: e.message }))
        .then(v => (vitrineCache = v));
    }
    return vitrinePedido;
  };
  // páginas com cartas começam a buscar a vitrine já, em paralelo com o conteúdo do site
  if (/(^|\/)(index\.html|contempladas\.html)?$/.test(location.pathname)) vitrine();
  const cartas = async () => (await vitrine()).cotas;

  /* ---------- Leads ---------- */
  const leads = {
    me: () => LS.get("jea_me", null),
    leadId: () => LS.get("jea_lead_id", null),
    async add(data) {
      const body = { pagina: pagina(), utm: LS.get("jea_utm", null), ...data };
      const r = await api("/api/leads", { method: "POST", body });
      LS.set("jea_me", { nome: body.nome, email: body.email, telefone: body.telefone });
      if (r.id) LS.set("jea_lead_id", r.id);
      return r;
    }
  };

  /* ---------- Simulação (mesmo cálculo do servidor) ---------- */
  const simular = args => window.JEACalc.simular(C, args);

  /* ---------- UI helpers ---------- */
  const toast = msg => {
    let t = document.querySelector(".toast");
    if (!t) { t = document.createElement("div"); t.className = "toast"; document.body.appendChild(t); }
    t.textContent = msg; t.classList.add("show");
    clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove("show"), 3200);
  };

  const icon = (name, size = 22) => {
    const p = {
      house: '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>',
      car: '<path d="M5 17h14M3 13l2-6h14l2 6v4H3z"/><circle cx="7.5" cy="17" r="1.8"/><circle cx="16.5" cy="17" r="1.8"/>',
      shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
      chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
      key: '<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M17 6l3 3"/>',
      percent: '<path d="M19 5L5 19"/><circle cx="7" cy="7" r="2.5"/><circle cx="17" cy="17" r="2.5"/>',
      user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4.5-6 8-6s7 2 8 6"/>',
      doc: '<path d="M6 3h8l5 5v13H6z"/><path d="M14 3v5h5M9 13h7M9 17h5"/>',
      upload: '<path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 16v4h16v-4"/>',
      check: '<path d="M5 12l5 5 9-10"/>',
      whats: '<path d="M20.5 12a8.5 8.5 0 0 1-12.6 7.4L3.5 20.5l1.1-4.2A8.5 8.5 0 1 1 20.5 12z"/><path d="M9 8.5c0 3.5 3 6.5 6.5 6.5l1-1.6-2-1-1 .8c-1-.4-2.3-1.7-2.7-2.7l.8-1-1-2z"/>',
      star: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>',
      target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
      bolt: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
      coins: '<ellipse cx="9" cy="7" rx="6" ry="3"/><path d="M3 7v4c0 1.7 2.7 3 6 3s6-1.3 6-3V7"/><path d="M9 14v3c0 1.7 2.7 3 6 3s6-1.3 6-3v-4c0-1.7-2.7-3-6-3"/>',
      lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
      eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
      grid: '<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/>',
      edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
      image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-9 9"/>',
      logout: '<path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10"/>',
      bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 20a2 2 0 0 0 4 0"/>',
      download: '<path d="M12 4v12M7 11l5 5 5-5"/><path d="M4 20h16"/>',
      gift: '<rect x="3" y="8" width="18" height="5"/><path d="M5 13v8h14v-8M12 8v13M12 8c-2-4-6-4-6-1s6 1 6 1zm0 0c2-4 6-4 6-1s-6 1-6 1z"/>'
    }[name] || "";
    return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
  };

  const brandMark = () => {
    const c = content();
    // logo enviada no painel; sem ela, a logo oficial circular (img/logo-jea.png)
    return `<span class="brand-mark"><img src="${c.empresa.logoUrl || "img/logo-jea.png"}" alt=""></span>`;
  };

  // Número válido: DDI 55 + DDD + número (12 ou 13 dígitos), diferente do provisório 5500000000000
  const whatsConfigurado = () => { const n = String((content().empresa || {}).whatsapp || "").replace(/\D/g, ""); return /^55[1-9]\d{9,10}$/.test(n); };
  const waLink = (msg = "Olá! Vim pelo site da J&A Capital Prime e quero falar com um consultor.") =>
    `https://wa.me/${content().empresa.whatsapp}?text=${encodeURIComponent(msg)}`;

  /* ---------- Dados estruturados para o Google (empresa local: endereço, horário, contato) ---------- */
  function dadosEstruturados(c) {
    if (document.getElementById("ld-empresa") || !c.empresa) return;
    const e = c.empresa, dias = { segunda: "Monday", terca: "Tuesday", terça: "Tuesday", quarta: "Wednesday", quinta: "Thursday", sexta: "Friday", sabado: "Saturday", sábado: "Saturday", domingo: "Sunday" };
    const ordem = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
    const horarios = [];
    // entende linhas como "Segunda a sexta: 8h às 18h" ou "Sábado: 8h às 13h"
    String(e.horario || "").split("\n").forEach(l => {
      const m = l.toLowerCase().match(/^\s*(\S+)(?:\s+a\s+(\S+))?\s*:\s*(\d{1,2})h(\d{2})?\s*(?:às|as|-)\s*(\d{1,2})h(\d{2})?/);
      if (!m) return;
      const ini = ordem.indexOf(dias[m[1]]), fim = m[2] ? ordem.indexOf(dias[m[2]]) : ini;
      if (ini < 0 || fim < 0) return;
      horarios.push({ "@type": "OpeningHoursSpecification", dayOfWeek: ordem.slice(ini, fim + 1), opens: `${m[3].padStart(2, "0")}:${m[4] || "00"}`, closes: `${m[5].padStart(2, "0")}:${m[6] || "00"}` });
    });
    const end = String(e.endereco || "").match(/^(.*?)\s*—\s*(.*?),\s*(.*?)\/(\w{2})\s*—\s*CEP\s*([\d-]+)/);
    const ld = { "@context": "https://schema.org", "@type": "FinancialService", name: e.nome, description: e.bio, telephone: e.telefone, url: location.origin + location.pathname.replace(/[^/]*$/, ""),
      sameAs: e.instagram ? [e.instagram] : undefined, openingHoursSpecification: horarios.length ? horarios : undefined,
      address: end ? { "@type": "PostalAddress", streetAddress: end[1], addressLocality: end[3], addressRegion: end[4], postalCode: end[5], addressCountry: "BR" } : (e.endereco || undefined) };
    const s = document.createElement("script"); s.type = "application/ld+json"; s.id = "ld-empresa"; s.textContent = JSON.stringify(ld);
    document.head.appendChild(s);
  }

  /* ---------- Layout comum ---------- */
  const renderChrome = () => {
    const c = content();
    dadosEstruturados(c);
    const page = location.pathname.split("/").pop() || "index.html";
    const nav = [
      ["index.html", "Início"], ["simulador.html", "Simulador"], ["contempladas.html", "Cartas Contempladas"],
      ["investimentos.html", "Investimentos"], ["index.html#como-funciona", "Como funciona"], ["index.html#parceiros", "Parceiros"]
    ];
    const header = document.getElementById("site-header");
    if (header) {
      header.outerHTML = `
      <div class="topbar"><div class="container">
        <span>${c.empresa.slogan}</span>
        <span><a href="${waLink()}" target="_blank" rel="noopener">WhatsApp ${c.empresa.telefone}</a> · <a class="gold" href="${c.empresa.instagram}" target="_blank" rel="noopener">@jeacapitalprime</a></span>
      </div></div>
      <header class="site-header" id="hdr"><div class="container">
        <a class="brand" href="index.html" aria-label="${c.empresa.nome} — início">${brandMark()}
          <span class="brand-name"><strong>J&amp;A</strong><span>CAPITAL PRIME</span></span></a>
        <nav class="nav">${nav.map(([h, t]) => `<a href="${h}" class="${h === page ? "active" : ""}">${t}</a>`).join("")}</nav>
        <div class="header-cta">
          <a class="btn btn-outline btn-sm" href="cliente.html">${icon("user", 16)} Área do Cliente</a>
          <a class="btn btn-gold btn-sm" href="simulador.html">Simular agora</a>
        </div>
        <button class="menu-toggle" aria-label="Abrir menu" onclick="document.getElementById('hdr').classList.toggle('open')">☰</button>
      </div></header>`;
    }
    const footer = document.getElementById("site-footer");
    if (footer) {
      footer.outerHTML = `
      <footer class="site-footer"><div class="container">
        <div class="footer-grid">
          <div>
            <a class="footer-logo" href="index.html" aria-label="${c.empresa.nome} — início"><img src="img/logo-completa.png?v=2" alt="J&amp;A Capital Prime — Investimentos, Estratégias, Patrimônio" width="400" height="400" loading="lazy"></a>
            <p class="mt-2">${c.empresa.bio}</p>
            <p class="small">Representante autorizada das administradoras Rodobens, HS Consórcios e Serello Consórcios, todas autorizadas e fiscalizadas pelo Banco Central do Brasil.</p>
          </div>
          <div><h4>Soluções</h4>
            <a href="simulador.html?seg=imovel">Consórcio de Imóvel</a><a href="simulador.html?seg=auto">Consórcio de Automóvel</a>
            <a href="contempladas.html">Cartas Contempladas</a><a href="investimentos.html">Investir com consórcio</a></div>
          <div><h4>Institucional</h4>
            <a href="index.html#parceiros">Parceiras</a><a href="index.html#faq">Dúvidas frequentes</a>
            <a href="cliente.html">Área do Cliente</a><a href="admin.html">Acesso Fundador</a></div>
          <div><h4>Contato</h4>
            <a href="${waLink()}" target="_blank" rel="noopener">WhatsApp ${c.empresa.telefone}</a>
            <a href="mailto:${c.empresa.email}">${c.empresa.email}</a>
            <a href="${c.empresa.instagram}" target="_blank" rel="noopener">Instagram @jeacapitalprime</a>
            ${c.empresa.endereco ? `<a class="small" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(c.empresa.endereco)}" target="_blank" rel="noopener">📍 ${esc(c.empresa.endereco)}</a>` : ""}
            ${c.empresa.horario ? `<span class="small rodape-horario">🕘 ${esc(c.empresa.horario).replace(/\n/g, "<br>")}</span>` : ""}</div>
        </div>
        <div class="footer-bottom">
          <span>© ${new Date().getFullYear()} ${c.empresa.nome} · CNPJ ${c.empresa.cnpj} · Desenvolvido por RL DEV</span>
          <span>Simulações ilustrativas, sujeitas às regras de cada administradora e à análise de crédito. Consórcio não é investimento garantido; contemplação por sorteio ou lance.</span>
        </div>
      </div></footer>
      <a class="wa-float" href="${waLink()}" target="_blank" rel="noopener" aria-label="Falar no WhatsApp">${icon("whats", 30)}</a>`;
    }
  };

  /* ---------- Card de carta contemplada ---------- */
  const ehImovel = c => String(c.segmento || "").startsWith("im");
  const disponivel = c => String(c.status || "").startsWith("dispon");
  const entradaTxt = (c, curto) => c.entrada ? fmt.brl0(c.entrada) : (vitrineCache && vitrineCache.entradaBloqueada ? (curto ? "🔒 Ver" : "🔒 Ver entrada") : "Sob consulta");
  const cartaCard = (c, opts = {}) => {
    const imo = ehImovel(c), disp = disponivel(c);
    return `<article class="carta${c.destaque ? " destaque" : ""}" data-id="${esc(c.id)}">
      <div class="carta-top">
        ${opts.selecao ? `<label class="carta-sel" title="Selecionar para somar"><input type="checkbox" data-sel="${esc(c.id)}"${opts.marcada ? " checked" : ""}><span></span></label>` : ""}
        <span class="tag">${icon(imo ? "house" : "car", 14)} ${imo ? "Imóvel" : "Veículo"}</span>
        <span class="code">#${esc(c.codigo)}</span>
        <div class="credito">${fmt.brl0(c.credito)}</div>
        <div class="adm">${esc(c.administradora)} · <span class="status-pill ${disp ? "disp" : "res"}">${disp ? "Disponível" : "Reservada"}</span></div>
      </div>
      <dl class="carta-body">
        <div><dt>Entrada</dt><dd>${c.entrada ? fmt.brl0(c.entrada) : `<button class="link-entrada" data-entrada="${esc(c.id)}">${entradaTxt(c)}</button>`}</dd></div>
        <div><dt>Parcelas</dt><dd>${c.prazo}× ${fmt.brl0(c.parcela)}</dd></div>
        <div><dt>Entrada / crédito</dt><dd>${c.entrada ? Math.round(c.entrada / c.credito * 100) + "%" : "—"}</dd></div>
        <div><dt>Vencimento</dt><dd>${c.vencimento ? new Date(c.vencimento + "T12:00").toLocaleDateString("pt-BR") : "—"}</dd></div>
      </dl>
      <div class="carta-foot">
        <button class="btn btn-ghost btn-sm" data-detalhes="${esc(c.id)}">Detalhes</button>
        <button class="btn btn-green btn-sm" data-negociar="${esc(c.id)}" ${disp ? "" : "disabled"}>${icon("whats", 16)} Negociar</button>
      </div>
    </article>`;
  };

  /* ---------- Negociação de cartas pelo WhatsApp ---------- */
  const msgCarta = c => [
    `• Código ${c.codigo} — ${ehImovel(c) ? "Imóvel" : "Veículo"} · ${c.administradora}`,
    `  Crédito: ${fmt.brl(c.credito)}`,
    `  Entrada: ${c.entrada ? fmt.brl(c.entrada) : "a consultar"}`,
    `  Parcelas: ${c.prazo}x de ${fmt.brl(c.parcela)}`
  ].join("\n");
  function avisoWhats(titulo, texto, url) {
    let m = document.getElementById("wa-modal");
    if (!m) { m = document.createElement("div"); m.id = "wa-modal"; m.className = "modal"; document.body.appendChild(m); }
    m.innerHTML = `<div class="modal-box center"><button class="modal-close" aria-label="Fechar">×</button><h3 style="color:var(--green-800)">${titulo}</h3><p class="muted">${texto}</p>${url ? `<a class="btn btn-gold btn-block" target="_blank" rel="noopener" href="${url}">${icon("whats", 18)} Abrir WhatsApp</a>` : `<button class="btn btn-gold btn-block" type="button">Entendi</button>`}</div>`;
    m.classList.add("open");
    const fechar = () => m.classList.remove("open");
    m.querySelector(".modal-close").onclick = fechar;
    m.querySelector(".btn").onclick = fechar;
  }
  // No celular o link wa.me abre o aplicativo; no computador, o WhatsApp Desktop (se instalado) ou o WhatsApp Web.
  function abrirWhats(url) {
    if (!whatsConfigurado()) {
      // número da empresa ainda não cadastrado no painel: não manda o cliente para um número inexistente
      return avisoWhats("Recebemos seu contato!", "Um consultor da J&A Capital Prime vai falar com você pelo WhatsApp informado em instantes.");
    }
    const w = window.open(url, "_blank"); // sem "noopener" aqui: com ele o navegador sempre devolve null
    if (w) { try { w.opener = null; } catch (e) {} return; }
    // navegador bloqueou a nova aba: mostra um botão para o cliente abrir
    avisoWhats("Tudo pronto!", "Clique abaixo para continuar a conversa com um consultor no WhatsApp.", url);
  }
  // lista: uma carta ou várias (junção)
  async function negociar(lista) {
    lista = (Array.isArray(lista) ? lista : [lista]).filter(Boolean);
    if (!lista.length) return;
    const juncao = lista.length > 1;
    const total = k => lista.reduce((s, c) => s + (c[k] || 0), 0);
    const texto = juncao
      ? [`Olá! Vi no site da J&A Capital Prime e tenho interesse nesta junção de ${lista.length} cartas contempladas:`, "",
         lista.map(msgCarta).join("\n\n"), "",
         `Total de crédito: ${fmt.brl(total("credito"))}`,
         `Total das parcelas: ${fmt.brl(total("parcela"))}/mês`].join("\n")
      : [`Olá! Vi no site da J&A Capital Prime e tenho interesse nesta carta contemplada:`, "", msgCarta(lista[0])].join("\n");
    const url = waLink(texto);
    const detalhe = juncao ? { juncao_ids: lista.map(c => c.id) } : { carta_id: lista[0].id };
    const origem = juncao ? "Junção de cartas" : "Carta contemplada";
    const me = LS.get("jea_me", null);
    if (me && (me.telefone || me.email)) {
      leads.add({ ...me, optin: true, origem, detalhe }).catch(() => {});
      return abrirWhats(url);
    }
    leadModal({
      titulo: juncao ? `Negociar junção de ${lista.length} cartas` : `Negociar carta #${lista[0].codigo}`,
      texto: juncao ? `Crédito somado de ${fmt.brl0(total("credito"))}. Um consultor confirma a disponibilidade e as condições com você.` : `${lista[0].administradora} · crédito de ${fmt.brl0(lista[0].credito)}. Um consultor confirma a disponibilidade com você.`,
      origem, detalhe, botao: "Continuar no WhatsApp",
      onDone: () => abrirWhats(url)
    });
  }
  // Cadastro rápido para liberar as entradas (quando o fundador ativa essa opção)
  function liberarEntradas(onDone) {
    leadModal({
      titulo: "Veja o valor de entrada de todas as cartas",
      texto: "Cadastre-se gratuitamente para ver as entradas e receber as melhores oportunidades da semana.",
      origem: "Cadastro para ver entradas", botao: "Liberar valores",
      onDone: async () => { await vitrine(true); onDone && onDone(); }
    });
  }

  /* ---------- Modal de captação ---------- */
  const leadModal = ({ titulo, texto, origem, detalhe, botao = "Quero ser atendido", onDone }) => {
    let m = document.getElementById("lead-modal");
    if (!m) { m = document.createElement("div"); m.id = "lead-modal"; m.className = "modal"; document.body.appendChild(m); }
    const me = LS.get("jea_me", null) || {};
    m.innerHTML = `<div class="modal-box" role="dialog" aria-modal="true" aria-labelledby="lm-t">
      <button class="modal-close" aria-label="Fechar">×</button>
      <span class="eyebrow left">J&amp;A Capital Prime</span>
      <h3 id="lm-t" class="mt-1" style="color:var(--green-800)">${esc(titulo)}</h3>
      <p class="muted small">${esc(texto)}</p>
      <form>
        <input name="website" tabindex="-1" autocomplete="off" style="position:absolute;left:-9999px" aria-hidden="true">
        <div class="field"><label>Nome completo</label><input class="input" name="nome" required value="${esc(me.nome)}"></div>
        <div class="field"><label>WhatsApp</label><input class="input" name="telefone" required placeholder="(00) 00000-0000" value="${esc(me.telefone)}"></div>
        <div class="field"><label>E-mail</label><input class="input" type="email" name="email" required value="${esc(me.email)}"></div>
        <label class="check"><input type="checkbox" required checked> Autorizo a J&amp;A Capital Prime a entrar em contato e tratar meus dados conforme a LGPD.</label>
        <button class="btn btn-gold btn-block">${botao}</button>
      </form></div>`;
    m.classList.add("open");
    phoneMask(m.querySelector("[name=telefone]"));
    const close = () => m.classList.remove("open");
    m.querySelector(".modal-close").onclick = close;
    m.onclick = e => { if (e.target === m) close(); };
    m.querySelector("form").onsubmit = async e => {
      e.preventDefault();
      const btn = e.target.querySelector("button"); btn.disabled = true;
      const fd = Object.fromEntries(new FormData(e.target));
      try {
        const lead = await leads.add({ ...fd, optin: true, origem, detalhe });
        close();
        toast("Recebemos seu contato! Um consultor fala com você em instantes.");
        onDone && onDone(lead);
      } catch (err) { toast(err.message); btn.disabled = false; }
    };
  };

  /* ---------- Envio de formulário com tratamento de erro ---------- */
  const submitting = async (form, fn) => {
    const btn = form.querySelector("button[type=submit], button:not([type])");
    if (btn) btn.disabled = true;
    try { return await fn(); }
    catch (err) { toast(err.message); throw err; }
    finally { if (btn) btn.disabled = false; }
  };

  /* ---------- Pop-up de saída (captação estilo grandes administradoras) ---------- */
  const exitIntent = () => {
    if (LS.get("jea_exit_shown") || LS.get("jea_me", null)) return;
    const show = () => {
      if (LS.get("jea_exit_shown")) return;
      LS.set("jea_exit_shown", true);
      leadModal({
        titulo: "Antes de ir: receba as cartas contempladas da semana",
        texto: "Toda semana selecionamos as melhores oportunidades de crédito contemplado e enviamos direto no seu WhatsApp. Sem custo.",
        origem: "Pop-up de saída", botao: "Quero receber as oportunidades"
      });
    };
    document.addEventListener("mouseout", e => { if (!e.relatedTarget && e.clientY < 10) show(); });
    setTimeout(show, 45000);
  };

  window.JEA = { LS, api, auth, ready, content, cartas, vitrine, negociar, abrirWhats, whatsConfigurado, liberarEntradas, entradaTxt, ehImovel, disponivel, fmt, esc, leads, simular, toast, icon, waLink, renderChrome, cartaCard, leadModal, exitIntent, phoneMask, moneyMask, parseMoney, submitting };
})();
