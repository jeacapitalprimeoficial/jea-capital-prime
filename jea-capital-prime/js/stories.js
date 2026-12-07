/* ============================================================
   Stories da J&A (como no Instagram)
   - Círculos com anel dourado = há publicação nova; anel cinza = tudo já visto
   - "Novidades": stories com prazo (somem sozinhos); demais círculos: destaques fixos
   - Visualizador em tela cheia: barras de progresso, toque à esquerda/direita,
     segurar para pausar, setas do teclado, Esc para fechar
   Uso: <div id="stories"></div> + JEA.stories.montar(document.getElementById("stories"))
   ============================================================ */
(function () {
  const DURACAO = 6000;           // ms por story
  const CHAVE_VISTOS = "jea_stories_vistos";
  const { LS, api, esc, icon, toast } = window.JEA;

  const vistos = new Set(LS.get(CHAVE_VISTOS, []));
  const marcarVisto = id => {
    if (vistos.has(id)) return;
    vistos.add(id); LS.set(CHAVE_VISTOS, [...vistos].slice(-500));
    api(`/api/stories/${encodeURIComponent(id)}/visto`, { method: "POST" }).catch(() => {});
  };
  const ha = iso => {
    const min = Math.max(1, Math.round((Date.now() - new Date(iso)) / 60000));
    return min < 60 ? `há ${min} min` : min < 1440 ? `há ${Math.round(min / 60)} h` : `há ${Math.round(min / 1440)} d`;
  };

  let grupos = [], raiz = null;

  async function montar(el) {
    raiz = el;
    let lista = [];
    try { lista = (await api("/api/stories")).stories; } catch (e) { return; }
    // agrupa: "Novidades" primeiro (stories com prazo), depois os destaques fixos
    const mapa = new Map();
    for (const s of lista) { const g = s.fixo ? s.grupo : "Novidades"; if (!mapa.has(g)) mapa.set(g, []); mapa.get(g).push(s); }
    grupos = [...mapa.entries()].map(([nome, itens]) => ({ nome, itens })).sort((a, b) => (b.nome === "Novidades") - (a.nome === "Novidades"));
    const bloco = el.closest("[data-stories-bloco]");
    if (bloco) bloco.hidden = !grupos.length;
    desenhar();
  }

  function desenhar() {
    if (!raiz) return;
    raiz.innerHTML = grupos.map((g, i) => {
      const novo = g.itens.some(s => !vistos.has(s.id));
      const capa = g.itens[g.itens.length - 1].imagem_url;
      return `<button class="story-bola ${novo ? "novo" : "visto"}" data-grupo="${i}" aria-label="Ver stories: ${esc(g.nome)}${novo ? " (novo)" : ""}">
        <span class="story-anel"><span class="story-foto" style="background-image:url('${esc(capa)}')"></span></span>
        ${novo ? '<span class="story-novo">NOVO</span>' : ""}
        <span class="story-nome">${esc(g.nome)}</span></button>`;
    }).join("");
    raiz.querySelectorAll("[data-grupo]").forEach(b => b.onclick = () => abrir(+b.dataset.grupo));
  }

  /* ---------- Visualizador ---------- */
  let V = null, gi = 0, si = 0, timer = null, inicio = 0, restante = DURACAO, pausado = false;

  function criarVisualizador() {
    V = document.createElement("div");
    V.className = "story-viewer"; V.setAttribute("role", "dialog"); V.setAttribute("aria-modal", "true"); V.setAttribute("aria-label", "Stories da J&A Capital Prime");
    V.innerHTML = `<div class="sv-fundo"></div>
      <div class="sv-caixa">
        <div class="sv-barras"></div>
        <div class="sv-topo"><span class="sv-avatar"><img src="img/logo-marca.png" alt=""></span><b>J&amp;A Capital Prime</b><span class="sv-quando"></span><button class="sv-fechar" aria-label="Fechar">×</button></div>
        <img class="sv-img" alt="">
        <button class="sv-zona esq" aria-label="Story anterior"></button><button class="sv-zona dir" aria-label="Próximo story"></button>
        <div class="sv-base"><p class="sv-legenda"></p><div class="sv-acao"></div></div>
      </div>`;
    document.body.appendChild(V);
    V.querySelector(".sv-fechar").onclick = fechar;
    V.querySelector(".sv-zona.esq").onclick = anterior;
    V.querySelector(".sv-zona.dir").onclick = proximo;
    // segurar para pausar
    const caixa = V.querySelector(".sv-caixa");
    caixa.addEventListener("pointerdown", e => { if (!e.target.closest(".sv-acao, .sv-fechar")) pausar(); });
    ["pointerup", "pointercancel", "pointerleave"].forEach(ev => caixa.addEventListener(ev, continuar));
    V.querySelector(".sv-fundo").onclick = fechar;
    document.addEventListener("keydown", e => {
      if (!V.classList.contains("open")) return;
      if (e.key === "Escape") fechar(); else if (e.key === "ArrowRight") proximo(); else if (e.key === "ArrowLeft") anterior();
    });
  }

  function abrir(g) {
    if (!V) criarVisualizador();
    gi = g;
    const itens = grupos[gi].itens;
    si = Math.max(0, itens.findIndex(s => !vistos.has(s.id))); // começa no primeiro não visto
    V.classList.add("open"); document.body.classList.add("sem-rolagem");
    mostrar();
  }
  function fechar() {
    clearTimeout(timer); if (!V) return;
    V.classList.remove("open"); document.body.classList.remove("sem-rolagem");
    desenhar();
  }

  function mostrar() {
    clearTimeout(timer);
    const itens = grupos[gi].itens, s = itens[si];
    V.querySelector(".sv-barras").innerHTML = itens.map((_, i) => `<span><i style="width:${i < si ? 100 : 0}%"></i></span>`).join("");
    V.querySelector(".sv-fundo").style.backgroundImage = `url('${s.imagem_url}')`;
    const img = V.querySelector(".sv-img"); img.src = s.imagem_url;
    V.querySelector(".sv-quando").textContent = s.fixo ? grupos[gi].nome : ha(s.criado_em);
    V.querySelector(".sv-legenda").textContent = s.legenda || "";
    V.querySelector(".sv-acao").innerHTML = botaoAcao(s);
    const b = V.querySelector(".sv-acao [data-acao]"); if (b) b.onclick = e => { e.stopPropagation(); executar(s); };
    marcarVisto(s.id);
    restante = DURACAO; pausado = false;
    const comecar = () => { inicio = Date.now(); animarBarra(DURACAO); timer = setTimeout(proximo, DURACAO); };
    if (img.complete) comecar(); else { img.onload = comecar; img.onerror = comecar; }
  }
  function animarBarra(ms) {
    const barra = V.querySelectorAll(".sv-barras i")[si]; if (!barra) return;
    barra.style.transition = "none"; barra.style.width = ((1 - ms / DURACAO) * 100) + "%";
    barra.offsetWidth; barra.style.transition = `width ${ms}ms linear`; barra.style.width = "100%";
  }
  function pausar() {
    if (pausado || !V.classList.contains("open")) return;
    pausado = true; clearTimeout(timer);
    restante = Math.max(0, restante - (Date.now() - inicio));
    const barra = V.querySelectorAll(".sv-barras i")[si];
    if (barra) { const w = getComputedStyle(barra).width; barra.style.transition = "none"; barra.style.width = w; }
  }
  function continuar() {
    if (!pausado) return;
    pausado = false; inicio = Date.now(); animarBarra(restante); timer = setTimeout(proximo, restante);
  }
  function proximo() {
    if (si < grupos[gi].itens.length - 1) { si++; return mostrar(); }
    if (gi < grupos.length - 1) { gi++; si = 0; return mostrar(); }
    fechar();
  }
  function anterior() {
    if (si > 0) { si--; return mostrar(); }
    if (gi > 0) { gi--; si = grupos[gi].itens.length - 1; return mostrar(); }
    mostrar();
  }

  /* ---------- Botão do story ---------- */
  function botaoAcao(s) {
    const t = { whatsapp: [icon("whats", 18) + " Falar no WhatsApp", "btn-gold"], carta: ["Ver esta carta", "btn-gold"], simulador: ["Simular agora", "btn-gold"], link: ["Saiba mais", "btn-gold"] }[s.acao_tipo];
    return t ? `<button class="btn ${t[1]} sv-btn" data-acao>${t[0]}</button>` : "";
  }
  function executar(s) {
    const J = window.JEA;
    if (s.acao_tipo === "carta") { fechar(); return location.href = "contempladas.html?cod=" + encodeURIComponent(s.acao_valor || ""); }
    if (s.acao_tipo === "simulador") { fechar(); return location.href = "simulador.html"; }
    if (s.acao_tipo === "link") { pausar(); return window.open(s.acao_valor, "_blank", "noopener"); }
    if (s.acao_tipo === "whatsapp") {
      pausar();
      const url = J.waLink(s.acao_valor || `Olá! Vi um story da J&A Capital Prime${s.legenda ? ` ("${s.legenda.slice(0, 80)}")` : ""} e quero saber mais.`);
      const me = J.leads.me();
      if (me && (me.telefone || me.email)) { J.leads.add({ ...me, optin: true, origem: "Story", detalhe: { story: s.id, legenda: s.legenda } }).catch(() => {}); return J.abrirWhats(url); }
      fechar();
      J.leadModal({ titulo: "Fale com um consultor", texto: "Deixe seu contato e continue a conversa no WhatsApp.", origem: "Story", detalhe: { story: s.id, legenda: s.legenda }, botao: "Continuar no WhatsApp", onDone: () => J.abrirWhats(url) });
    }
  }

  window.JEA.stories = { montar };
})();
