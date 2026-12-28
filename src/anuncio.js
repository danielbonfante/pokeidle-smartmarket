/*
 * Smart Market — painel de preços nas telas "Novo anúncio" e "Editar anúncio" do RMT
 * © 2026 dan_the_treiner — uso pessoal; proibido redistribuir, modificar para publicar ou vender (ver LICENSE).
 *
 * Quando a folha de anúncio do jogo mostra a tela de preço (#cm-preco dentro de
 * .cm-folha), põe ao lado da caixa um painel de tenda com o preço estimado na moeda
 * escolhida (com o líq e botões "usar") e as abas "À venda" / "Vendidos".
 * Se não couber ao lado nem embaixo (tela pequena, como as quatro do /multi), mostra um botão
 * "Tabela de preços" que abre o painel por cima; ✕ ou "usar" fecham.
 * O "usar" só preenche o campo de preço: publicar ou salvar é sempre com o usuário.
 */
(function () {
  'use strict';
  if (window.PIPainelAnuncio) return;

  const L = window.PIAnuncioLogica;
  const M = window.PIMotor;
  const LARGURA = 360; // largura do painel de preços (a ficha resumida fica dentro do palco do jogo)
  const MAX_LINHAS = 30; // as 8 de antes continuam no topo; o resto rola (15/11/2026)
  const MOEDA = window.PIUi.MOEDA;

  let escolha = null; // { id, dados } do Pokémon escolhido no passo "Qual pokemon?"
  let edicao = null;  // { id, dados } do card de "Meus anúncios" cujo Editar foi clicado (ou { item: true })
  let painel = null;  // estado do painel aberto
  let agendado = null;

  // ---------- qual Pokémon está sendo anunciado ----------
  function lerCard(card) {
    const id = Number(String(card.getAttribute('data-chave') || '').replace('cm-sel', ''));
    const txt = card.innerText || card.textContent || '';
    const num = re => { const m = txt.match(re); return m ? Number(m[1].replace(/\./g, '').replace(',', '.')) : NaN; };
    const nome = (card.querySelector('.mk-nome') || {}).textContent;
    return { id, dados: { nome: nome ? nome.trim() : '', level: num(/Nv\s*([\d.]+)/), potencia: num(/\bP(\d)\b/), nota: num(/\bN\s*([\d.,]+)/) } };
  }

  /** Card de "Meus anúncios": não traz o id; o Pokémon vem do índice pelo nome, nível, Nota e potência. */
  function lerCardMeus(card) {
    if (!card.classList.contains('poke')) return { item: true };
    const txt = s => ((card.querySelector(s) || {}).textContent || '').trim();
    const num = (s, re) => { const m = txt(s).match(re); return m ? Number(m[1].replace(/\./g, '').replace(',', '.')) : NaN; };
    const dados = { nome: txt('.cm-nome-txt'), level: num('.cm-sub', /Nv\s*([\d.]+)/), potencia: num('.cm-pot', /P(\d)/), nota: num('.pk-selo-n', /([\d.,]+)/) };
    const lista = window.PIWs.pokemonsIndexados ? window.PIWs.pokemonsIndexados() : [];
    const achado = L.acharNoIndice(lista, dados);
    return { id: achado ? achado.id : null, dados };
  }

  function aoEscolher(ev) {
    if (ev.type === 'keydown' && ev.key !== 'Enter' && ev.key !== ' ') return;
    const alvo = ev.target && ev.target.closest ? ev.target : null;
    if (!alvo) return;
    const card = alvo.closest('[data-chave^="cm-sel"]');
    if (card) { escolha = lerCard(card); return; }
    const botao = alvo.closest('.cm-card .cm-btn');
    if (botao && !botao.classList.contains('perigo') && botao.textContent.trim() === 'Editar') edicao = lerCardMeus(botao.closest('.cm-card'));
  }
  document.addEventListener('click', aoEscolher, true);
  document.addEventListener('keydown', aoEscolher, true);

  /** Editar anúncio: a folha tem o botão Salvar (#cm-salvar) em vez de Publicar. */
  const ehEdicao = folha => !!folha.querySelector('#cm-salvar');
  const fonte = folha => (ehEdicao(folha) ? edicao : escolha);

  function brutoDoAnuncio(folha) {
    const f = fonte(folha);
    return (f && f.id != null && window.PIWs.pokemon(f.id)) || null;
  }

  function alvoDoAnuncio(folha) {
    const escolha = fonte(folha);
    const bruto = brutoDoAnuncio(folha);
    if (bruto) return M.normalizarAlvo(bruto);
    // Sem o índice do WebSocket: usa o que o card e a vitrine da folha mostram
    const palco = folha.querySelector('.dlg-palco');
    const linhas = palco ? palco.innerText.split('\n').map(s => s.trim()).filter(Boolean) : [];
    const d = (escolha && escolha.dados) || {};
    const nivel = d.level || Number((linhas.find(l => /^Nv\s*\d/.test(l)) || '').replace(/\D/g, ''));
    const nome = d.nome || linhas.find(l => !/^Nv\s*\d/.test(l)) || '';
    if (!nome) return null;
    return {
      id: escolha && escolha.id != null ? escolha.id : null, speciesId: null, nome, level: nivel || 1,
      nota: isFinite(d.nota) ? d.nota : NaN, potencia: isFinite(d.potencia) ? d.potencia : 0,
      shiny: false, aoe: false, zmove: false, mega: /^mega\s/i.test(nome), parcial: true,
    };
  }

  // ---------- formatação ----------
  const fmt = (x, m) => window.PIUi.fmtPreco(x, m);
  const esc = s => window.PIUi.esc(s);
  const D = () => window.PIUi.DICA;
  const pct = x => window.PIUi.fmtDif(x);

  function resumoPokemon(p) {
    const extras = [p.shiny ? '✨' : '', p.aoe ? 'AoE' : '', p.zmove ? 'Z' : '', p.mega ? 'M' : ''].filter(Boolean).join(' ');
    return `Nv ${p.level} · N ${window.PIUi.fmtNumero(p.nota, 2)} · P${p.potencia}${extras ? ' · ' + extras : ''}`;
  }

  // ---------- montar / desmontar ----------
  function criarElemento() {
    const el = document.createElement('div');
    el.className = 'pp-anuncio';
    el.innerHTML = `
      <div class="pp-toldo"></div>
      <div class="pp-an-topo"><button type="button" class="pp-an-fechar" title="Fechar a tabela">✕</button><b>Tabela de preços</b> <span class="pp-an-sub"></span></div>
      <div class="pp-an-base"></div>
      <div class="pp-an-preco"></div>
      <div class="pp-an-abas">
        <button type="button" data-aba="avenda" title="${esc(D().avenda)}">À venda</button>
        <button type="button" data-aba="vendidos" title="${esc(D().vendidos)}">Vendidos</button>
      </div>
      <div class="pp-an-lista"></div>
      <div class="pp-an-avisos"></div>`;
    window.PIUi.arrastavel(el, [el.querySelector('.pp-toldo'), el.querySelector('.pp-an-topo')]);
    semCliqueNoJogo(el);
    el.addEventListener('click', ev => {
      if (ev.target.closest('.pp-an-fechar')) { ev.stopPropagation(); abrirPorCima(false); return; }
      const aba = ev.target.closest('[data-aba]');
      if (aba) { ev.stopPropagation(); painel.aba = aba.getAttribute('data-aba'); desenharLista(); return; }
      const usar = ev.target.closest('.pp-usar');
      if (usar && !usar.disabled) { ev.stopPropagation(); usarValor(Number(usar.getAttribute('data-valor'))); }
    });
    return el;
  }

  // O painel e o botão ficam direto na página (fora da janela do Mercado, que cortava o painel
  // arrastado para fora dela). Os cliques neles não chegam ao jogo, para o jogo não achar que foi um
  // clique "fora" da janela e fechá-la. (Os ouvintes próprios, registrados no elemento, rodam normalmente.)
  function semCliqueNoJogo(el) {
    ['pointerdown', 'mousedown', 'mouseup', 'click', 'touchstart'].forEach(t => el.addEventListener(t, ev => ev.stopPropagation()));
  }

  /** O botão que abre o painel quando ele só cabe por cima da caixa do jogo. */
  function criarBotao() {
    const bt = document.createElement('button');
    bt.type = 'button';
    bt.className = 'pp-an-abrir';
    bt.hidden = true;
    bt.title = 'Smart Market: preços e anúncios deste Pokémon';
    bt.innerHTML = '<i class="pp-gema" aria-hidden="true"></i> Tabela de preços';
    semCliqueNoJogo(bt);
    bt.addEventListener('click', () => abrirPorCima(true));
    return bt;
  }

  function abrirPorCima(aberto) {
    if (!painel) return;
    painel.aberto = aberto;
    posicionar();
  }

  function montar(folha, input) {
    const alvo = alvoDoAnuncio(folha);
    if (!alvo) return;
    const on = folha.querySelector('.cm-moeda.on');
    const moedaJogo = on ? on.getAttribute('data-moeda') : 'gold';
    painel = {
      folha, input, alvo, el: criarElemento(), editando: ehEdicao(folha),
      moeda: L.moedaPainel(alvo, moedaJogo), aba: 'avenda', geracao: 0,
      resultado: null, vendidos: [], avenda: null, avendaErro: null,
      botao: criarBotao(), aberto: false, // só para o modo "por cima" (tela pequena)
      avendaPorMoeda: {},   // moeda -> { itens, erro, visto } (uma consulta por moeda)
      listarDoJogo: window.PIWs.ultimoListarDoJogo ? window.PIWs.ultimoListarDoJogo() : null,
      consultas: [],        // promessas das consultas de vitrine feitas por este painel
    };
    document.body.append(painel.el, painel.botao);
    painel.palcoFicha = criarFichaPalco(alvo, brutoDoAnuncio(folha));
    colocarFichaNoPalco();
    posicionar();
    painel.obsMoeda = new MutationObserver(() => {
      const on = folha.querySelector('.cm-moeda.on');
      const m = L.moedaPainel(alvo, on ? on.getAttribute('data-moeda') : painel.moeda);
      if (m !== painel.moeda) { painel.moeda = m; atualizar(); }
    });
    painel.obsMoeda.observe(folha, { attributes: true, subtree: true, attributeFilter: ['class'] });
    window.addEventListener('resize', posicionar);
    window.addEventListener('scroll', posicionar, true); // a folha pode rolar dentro da janela do Mercado
    atualizar();
  }

  function desmontar() {
    if (!painel) return;
    const p = painel;
    // A consulta de vitrine troca a vitrine do jogo atrás da folha: devolve a do usuário
    if (p.consultas.length && p.listarDoJogo && window.PIWs.restaurarVitrine) {
      Promise.allSettled(p.consultas).then(() => window.PIWs.restaurarVitrine(p.listarDoJogo)).catch(() => {});
    }
    painel.geracao++;
    if (painel.obsMoeda) painel.obsMoeda.disconnect();
    window.removeEventListener('resize', posicionar);
    window.removeEventListener('scroll', posicionar, true);
    painel.el.remove();
    painel.botao.remove();
    if (painel.palcoFicha) painel.palcoFicha.remove();
    // a placa da estadia volta para o lugar dela (painel desligado no popup com o Editar aberto)
    const palco = painel.folha && painel.folha.querySelector('.dlg-palco');
    if (palco) voltarDias(palco.querySelector('.dlg-placa-dias'));
    painel = null;
  }

  function posicionar() {
    if (!painel) return;
    const caixa = painel.folha.querySelector('.cm-folha-caixa');
    if (!caixa) return;
    const rc = caixa.getBoundingClientRect();
    // posição fixa na tela: o limite é a janela do navegador, não a folha do jogo
    const tela = { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight };
    const p = L.posicaoPainel(rc, tela, LARGURA);
    // mesma altura da caixa do jogo quando fica ao lado; embaixo, só limita a altura; por cima, a da janela
    const altura = p.modo === 'abaixo' ? { height: '', maxHeight: rc.height + 'px' }
      : { height: (p.altura || rc.height) + 'px', maxHeight: '' };
    Object.assign(painel.el.style, { left: p.left + 'px', top: p.top + 'px', width: (p.largura || LARGURA) + 'px' }, altura);
    painel.el.dataset.modo = p.modo;
    const fechado = p.modo === 'por-cima' && !painel.aberto;
    painel.el.hidden = fechado;
    painel.botao.hidden = !fechado;
    if (fechado) posicionarBotao(rc);
    colocarFichaNoPalco();
  }

  /** Ao lado da caixa do jogo, se couber; senão, no canto de baixo à direita, longe do ✕ dela. */
  function posicionarBotao(rc) {
    const bt = painel.botao;
    const cabeAoLado = rc.right + 8 + bt.offsetWidth <= window.innerWidth - 4;
    const left = cabeAoLado ? rc.right + 8 : window.innerWidth - bt.offsetWidth - 8;
    const top = cabeAoLado ? Math.max(8, rc.top) : window.innerHeight - bt.offsetHeight - 8;
    Object.assign(bt.style, { left: left + 'px', top: top + 'px' });
  }

  // ---------- ficha resumida do Pokémon (dentro do palco do jogo) ----------
  const COR_TIPO = {
    normal: '#a8a77a', fire: '#ee8130', water: '#6390f0', electric: '#f7d02c', grass: '#7ac74c', ice: '#96d9d6',
    fighting: '#c22e28', poison: '#a33ea1', ground: '#e2bf65', flying: '#a98ff3', psychic: '#f95587', bug: '#a6b91a',
    rock: '#b6a136', ghost: '#735797', dragon: '#6f35fc', dark: '#705746', steel: '#b7b7ce', fairy: '#d685ad',
  };

  /**
   * Ficha resumida dentro do palco do jogo (13/11/2026): o painel da esquerda deixava muito espaço
   * vazio; agora os dados vão no canto vazio do palco, à esquerda do sprite, em pílulas como as dos
   * cards da vitrine do jogo (as mesmas cores de antes). AoE/Z-Move/shiny não detectados: o aviso
   * fica no painel de preços.
   */
  function criarFichaPalco(alvo, bruto) {
    const el = document.createElement('div');
    el.className = 'pp-palco-ficha';
    el.title = 'Ficha resumida · Smart Market';
    // como na ficha do jogo: sempre 3 casas (1,200 / 4,610)
    const n = (x, c) => (isFinite(x) ? Number(x).toLocaleString('pt-BR', { minimumFractionDigits: c, maximumFractionDigits: c }) : '—');
    const tipos = ((bruto && bruto.tipos) || []).map(t => {
      const k = String(t).toLowerCase();
      return `<span class="pp-fi-tipo" style="background:${COR_TIPO[k] || '#777'}">${esc(k.toUpperCase())}</span>`;
    }).join('');
    const selos = [alvo.shiny ? '✨' : '', alvo.aoe ? 'AoE' : '', alvo.zmove ? 'Z' : ''].filter(Boolean)
      .map(s => `<span class="pp-fi-selo">${s}</span>`).join('');
    // cls: cor da pílula — pp-fi-t1…t5 (escala de raridade do jogo) ou pp-fn0…9 (faixa da Nota)
    const pilula = (rot, valor, dica, cls) =>
      `<div class="pp-fi-cartao ${cls || ''}" title="${esc(dica)}"><span>${rot}</span><b>${valor}</b></div>`;
    const tem = x => isFinite(x) && x > 0;
    const t = (tipo, v) => (tem(v) ? 'pp-fi-t' + L.nivelSelo(tipo, v) : '');
    const iNota = L.indiceFaixaNota(alvo.nota);
    const faixa = L.faixaNota(alvo.nota);
    const poder = bruto && isFinite(bruto.poder) ? bruto.poder : null;
    el.innerHTML = `
      ${tipos || selos ? `<div class="pp-pf-linha">${tipos}${selos}</div>` : ''}
      <div class="pp-pf-grade">
        ${pilula('P', tem(alvo.potencia) ? alvo.potencia : '—', D().pot, t('potencia', alvo.potencia))}
        ${pilula('Q', n(alvo.quality, 3), 'Qualidade (0,8 a 1,8): sorteada na captura, multiplica todos os stats.', t('qualidade', alvo.quality))}
        ${pilula('IV', tem(alvo.ivTotal) ? alvo.ivTotal : '—', 'IV somado: a soma dos seis IVs (1 a 32 cada, até 192). Nunca muda.', t('iv', alvo.ivTotal))}
        ${pilula('N', n(alvo.nota, 3), D().nota + (faixa ? ' Faixa: ' + faixa + '.' : ''), iNota >= 0 ? 'pp-fn' + iNota : '')}
      </div>
      <div class="pp-pf-linha pp-pf-rodape">
        ${poder != null ? `<span title="Poder (⚔) do ranking &quot;Pokemon forte&quot;: sobe com nível, refino e evolução. Não é o &quot;Poder no PvE&quot; da ficha oficial.">⚔ ${poder}</span>` : ''}
        ${faixa ? `<span>${esc(faixa)}</span>` : ''}
      </div>`;
    return el;
  }

  /** Põe a ficha no palco da folha, no canto de baixo à esquerda; não mostra se não couber ao lado do sprite. */
  function colocarFichaNoPalco() {
    if (!painel || !painel.palcoFicha) return;
    const palco = painel.folha.querySelector('.dlg-palco');
    const el = painel.palcoFicha;
    if (!palco) { el.remove(); return; }
    if (el.parentElement !== palco) {
      if (getComputedStyle(palco).position === 'static') palco.style.position = 'relative';
      palco.appendChild(el);
    }
    // No Editar, a placa da estadia ("3 dias") fica no canto de cima à esquerda e não deixava a ficha
    // caber: ela vai para a direita, logo abaixo da placa do preço (15/11/2026, ideia do Daniel). Se a
    // ficha não couber mesmo assim, a placa volta para o lugar dela.
    const dias = moverDias(palco);
    // à esquerda do sprite (que fica no meio): no máximo metade do palco menos uma folga para ele
    const largura = Math.min(190, Math.floor(palco.clientWidth / 2) - 56);
    el.style.width = largura + 'px';
    el.hidden = false; // para medir de verdade
    if (largura < 120 || el.offsetHeight > palco.clientHeight - 12) { el.hidden = true; voltarDias(dias); return; }
    // Não cobre nada do jogo (nome, nível, a placa da estadia no Editar…): tenta o canto de baixo,
    // depois o de cima (abaixo do toldo), cada um do mais largo até 130 px; se encostar em texto do
    // jogo em todos, não mostra
    for (const canto of [{ top: '', bottom: '8px' }, { top: '30px', bottom: '' }]) {
      Object.assign(el.style, canto);
      for (let w = largura; w >= 130; w -= 20) {
        el.style.width = w + 'px';
        if (el.offsetHeight <= palco.clientHeight - 12 && !encostaEmTexto(palco, el)) return;
      }
      el.style.width = largura + 'px';
    }
    el.hidden = true;
    voltarDias(dias);
  }

  /**
   * Placa da estadia do Editar (`.dlg-placa-dias`, visto no jogo em 15/11/2026: absoluta, top 42 /
   * left 16 num palco de 492×133; a placa do preço `.dlg-placa` em top 40 / right 16, 27 de altura):
   * passa para a direita, 6 px abaixo da placa do preço. Só estilo, nada do anúncio muda. Devolve a
   * placa movida (ou null) para voltar com voltarDias.
   */
  function moverDias(palco) {
    const dias = palco.querySelector('.dlg-placa-dias');
    const preco = palco.querySelector('.dlg-placa');
    if (!dias || !preco) return null;
    if (dias.dataset.ppMovida) return dias;
    const top = preco.offsetTop + preco.offsetHeight + 6;
    if (top + dias.offsetHeight > palco.clientHeight - 4) return null; // não cabe embaixo do preço
    dias.dataset.ppMovida = '1';
    Object.assign(dias.style, { top: top + 'px', left: 'auto', right: getComputedStyle(preco).right });
    return dias;
  }

  function voltarDias(dias) {
    if (!dias || !dias.dataset.ppMovida) return;
    delete dias.dataset.ppMovida;
    Object.assign(dias.style, { top: '', left: '', right: '' });
  }

  /** Algum texto do jogo dentro do palco encosta no retângulo da ficha? Mede o texto, não a caixa
   *  (um nome centralizado num bloco da largura do palco só ocupa o meio). */
  function encostaEmTexto(palco, el) {
    const r = el.getBoundingClientRect();
    const faixa = document.createRange();
    return [...palco.querySelectorAll('*')].some(n => {
      if (el.contains(n) || n.childElementCount || !n.textContent.trim()) return false;
      faixa.selectNodeContents(n);
      const q = faixa.getBoundingClientRect();
      return q.width > 0 && q.left < r.right && q.right > r.left && q.top < r.bottom && q.bottom > r.top;
    });
  }

  // ---------- dados ----------
  async function atualizar() {
    const p = painel;
    const g = ++p.geracao;
    const moeda = p.moeda;
    desenharTopo();
    p.resultado = null; p.vendidos = []; p.avenda = null; p.avendaErro = null;
    desenharPreco(); desenharLista();
    const faixa = M.faixaMercado(p.alvo);
    if (faixa.faltaNota) { desenharForaDaFaixa(); return; }

    const carregar = async () => {
      const res = await window.PIUi.calcular(p.alvo, moeda);
      const vendas = await window.PIStore.vendasPorEspecie(p.alvo.speciesId, p.alvo.nome);
      if (painel !== p || p.geracao !== g) return false;
      p.resultado = res;
      p.vendidos = L.ordenarVendidos(p.alvo, vendas, moeda);
      desenharPreco(); desenharLista();
      return true;
    };
    // Vendas novas da espécie (mesma busca do quadro da ficha; respeita os 10 min e o ritmo).
    // Se a busca vai consultar o jogo, o preço fica em "carregando" até ela terminar: o valor
    // calculado no meio da busca parecia o final e não era.
    const conectado = window.PIWs.conectado();
    const vai = conectado && await window.PISync.vaiBuscar(p.alvo.nome, moeda).catch(() => false);
    if (painel !== p || p.geracao !== g) return;
    p.carregando = vai ? 0 : null;
    if (!(await carregar())) return;
    carregarAVenda(p, moeda);
    if (!conectado) return;
    let mudou = false;
    try {
      const r = await window.PISync.sincronizar(p.alvo.nome, moeda, ({ pagina }) => {
        if (painel === p && p.geracao === g && p.carregando != null) { p.carregando = pagina; desenharPreco(); }
      });
      mudou = !!(r && !r.pulou);
    } catch (e) {
      if (painel === p && p.geracao === g) {
        avisar(e && e.tabela
          ? 'A Tabela de preços do jogo não está respondendo — preços com as vendas já guardadas (nova tentativa a cada hora).'
          : 'não deu para atualizar as vendas agora (' + e.message + ') — usando o cache');
      }
    }
    if (painel !== p || p.geracao !== g) return;
    if (mudou || p.carregando != null) { p.carregando = null; await carregar(); }
  }

  /** Anúncios abertos da espécie nesta moeda: uma consulta por moeda; recusada → os já vistos. */
  // Anúncios já vistos na vitrine (Editar, ou consulta recusada): só os das últimas 3 h. Os mais
  // velhos provavelmente já foram vendidos ou mudaram de preço, e pareciam atuais (15/11/2026).
  const VISTO_MAX_MS = 3 * 3600e3;
  function vistosRecentes(sid, moeda) {
    const todos = window.PIVitrine && window.PIVitrine.anunciosDaEspecie ? window.PIVitrine.anunciosDaEspecie(sid, moeda) : [];
    const desde = Date.now() - VISTO_MAX_MS;
    const itens = todos.filter(a => !a.vistoEm || a.vistoEm >= desde);
    return { itens, antigos: todos.length - itens.length };
  }

  async function carregarAVenda(p, moeda) {
    const ja = p.avendaPorMoeda[moeda];
    if (ja) { aplicarAVenda(p, moeda); return; }
    const sid = p.alvo.speciesId;
    // No Editar, atrás da folha está a lista de "Meus anúncios": uma consulta de vitrine a trocaria.
    // Mostra só os anúncios desta espécie que a vitrine (vitrine.js) já viu.
    if (p.editando && sid != null) {
      const v = vistosRecentes(sid, moeda);
      p.avendaPorMoeda[moeda] = { itens: v.itens, antigos: v.antigos, visto: 'editar' };
      aplicarAVenda(p, moeda);
      return;
    }
    if (sid == null) {
      p.avendaPorMoeda[moeda] = { itens: [], erro: 'não deu para identificar a espécie deste anúncio' };
      aplicarAVenda(p, moeda);
      return;
    }
    p.avendaPorMoeda[moeda] = { carregando: true };
    const consulta = window.PIWs.consultarVitrine({ especieId: sid, moeda });
    p.consultas.push(consulta);
    try {
      const j = await consulta;
      const itens = (j.linhas || [])
        .filter(l => l && l.tipo === 'pokemon' && l.ficha && Number(l.preco) > 0)
        .map(l => ({ id: l.id, preco: Number(l.preco), moeda: l.moeda, alvo: M.normalizarAlvo(l.ficha) }));
      p.avendaPorMoeda[moeda] = { itens };
    } catch (e) {
      const v = vistosRecentes(sid, moeda);
      p.avendaPorMoeda[moeda] = { itens: v.itens, antigos: v.antigos, erro: e.message, visto: 'erro' };
    }
    aplicarAVenda(p, moeda);
  }

  /** O aviso da aba À venda: de onde vem a lista e, no Editar, o que fazer para atualizar. */
  function avisoAVenda(d) {
    if (!d.visto) return d.erro || null;
    const fora = !d.antigos ? '' : d.antigos === 1
      ? ' 1 anúncio visto há mais de 3 h ficou de fora.'
      : ` ${d.antigos} anúncios vistos há mais de 3 h ficaram de fora.`;
    if (d.visto === 'editar') {
      return (d.itens.length
        ? 'No Editar esta lista não é atualizada: são os anúncios que a extensão viu na vitrine nas últimas 3 h.'
        : 'No Editar esta lista não é atualizada, e a extensão não viu anúncios desta espécie na vitrine nas últimas 3 h.') +
        fora + ' Para atualizar, abra a vitrine desta espécie no Mercado antes de editar.';
    }
    return `${d.erro} — ${d.itens.length ? 'mostrando os anúncios vistos na vitrine nas últimas 3 h' : 'nenhum anúncio desta espécie visto nas últimas 3 h'}.${fora}`;
  }

  function aplicarAVenda(p, moeda) {
    if (painel !== p || p.moeda !== moeda) return; // o usuário já fechou ou trocou de moeda
    const d = p.avendaPorMoeda[moeda];
    if (!d || d.carregando) return;
    p.avenda = L.ordenarAVenda(p.alvo, d.itens, moeda);
    p.avendaErro = avisoAVenda(d);
    desenharLista();
  }

  // ---------- desenho ----------
  function desenharTopo() {
    const m = MOEDA[painel.moeda];
    painel.el.querySelector('.pp-an-sub').innerHTML = `· ${esc(painel.alvo.nome)} em ${m.icone} ${m.nome}`;
    const av = painel.el.querySelector('.pp-an-avisos');
    av.innerHTML = painel.alvo.parcial
      ? '<div class="pp-aviso">AoE, Z-Move e shiny não foram detectados neste anúncio.</div>' : '';
  }

  function avisar(texto) {
    const av = painel.el.querySelector('.pp-an-avisos');
    const d = document.createElement('div');
    d.className = 'pp-aviso';
    d.textContent = texto;
    av.appendChild(d);
  }

  function desenharForaDaFaixa() {
    const n = isFinite(painel.alvo.nota) ? window.PIUi.fmtNumero(painel.alvo.nota, 3) : '?';
    painel.el.querySelector('.pp-an-preco').innerHTML =
      `<div class="pp-fora-msg" title="${esc(D().faixa)}"><b>Não pode ser anunciado no Mercado.</b>O RMT só aceita Pokémon com Nota 3,5+ e Nv 50+, e este tem Nota ${n}.</div>`;
    painel.el.querySelector('.pp-an-base').textContent = '';
    painel.el.querySelector('.pp-an-lista').innerHTML = '';
  }

  function desenharPreco() {
    const box = painel.el.querySelector('.pp-an-preco');
    const base = painel.el.querySelector('.pp-an-base');
    const res = painel.resultado;
    const moeda = painel.moeda;
    if (painel.carregando != null) {
      const pag = painel.carregando ? ' · pág. ' + painel.carregando : '';
      box.innerHTML = `<div class="pp-an-vazio" title="${esc(D().carregando)}"><span class="pp-girando" aria-hidden="true"></span> carregando vendas${pag}…</div>`;
      base.textContent = '';
      return;
    }
    if (!res) { box.innerHTML = '<div class="pp-an-vazio">consultando vendas…</div>'; base.textContent = ''; return; }
    if (!res.suficiente) {
      // sem vendas parecidas da mesma espécie não há preço: a extensão não estima por outras espécies
      const sh = painel.alvo.shiny ? ' shiny' : '';
      box.innerHTML = `<div class="pp-an-vazio">${res.vendasEspecie ? `${res.vendasEspecie} venda(s)${sh} desta espécie em ${MOEDA[moeda].nome} nos últimos 30 dias, mas nenhuma parecida o bastante para um preço` : `sem vendas${sh} desta espécie em ${MOEDA[moeda].nome} nos últimos 30 dias`}. A extensão não estima pelo preço de outras espécies.</div>`;
      base.textContent = '';
      return;
    }
    base.textContent = `Baseado em ${res.vendasEspecie} vendas desta espécie nos últimos 30 dias (~${window.PIUi.fmtNumero(res.nEfetivo, 1)} parecidas)`;
    const empate = window.PIUi.textoEmpate(res, moeda); // ex.: Mercado e Esperar iguais
    if (empate) base.insertAdjacentHTML('beforeend', `<span class="pp-an-empate"><span class="pp-marca-texto">${esc(empate)}</span></span>`);
    base.title = '';
    const col = (rot, dica, x, cls) => {
      const v = L.valorUsar(x);
      const travado = painel.input.disabled || painel.input.readOnly;
      return `<div class="pp-an-col">
        <span class="pp-an-rot" title="${esc(dica)}">${rot}</span>
        <b class="${cls}">${fmt(x, moeda)}</b>
        <span class="pp-an-liq" title="${esc(moeda === 'orb' ? D().liquidoGemas : D().liquidoCoins)}">líq ${M.formatarValor(M.liquidoVendedor(v, moeda), moeda)}</span>
        ${moeda === 'orb' ? `<span class="pp-an-dinheiro pp-dinheiro" data-tipo="saque" data-parte="ambos" data-gemas="${M.liquidoVendedor(v, moeda)}" title="${esc(D().dinheiroSaque)}"></span>` : ''}
        <button type="button" class="pp-usar" data-valor="${v}" title="${esc(travado ? D().travado : D().usar)}"${travado ? ' disabled' : ''}>usar ${fmt(v, moeda)}</button>
      </div>`;
    };
    box.innerHTML = col('Vender rápido', D().venderRapido, res.venderRapido, 'pp-q1') +
      col('Preço de mercado', D().precoJusto, res.precoJusto, 'pp-q2') +
      col('Esperar', D().esperar, res.esperar, 'pp-q3');
    if (window.PIDinheiro) window.PIDinheiro.pintar(box);
  }

  // As listas em duas partes (15/11/2026, ideia do Daniel): as 8 mais parecidas com o seu Pokémon
  // (a régua do motor) e, embaixo, as outras, numa ordem útil: Vendidos pelas mais recentes, À venda
  // pelos mais baratos. Cada parte com o seu título.
  const MAIS_PARECIDAS = 8;
  const emDuasPartes = (itens, ordemResto, fixar) => L.emDuasPartes(itens, ordemResto, { topo: MAIS_PARECIDAS, total: MAX_LINHAS, fixar });
  const tituloSecao = txt => `<tr class="pp-an-secao"><td colspan="3">${esc(txt)}</td></tr>`;

  function desenharLista() {
    if (!painel) return;
    painel.el.querySelectorAll('[data-aba]').forEach(b => b.classList.toggle('on', b.getAttribute('data-aba') === painel.aba));
    const lista = painel.el.querySelector('.pp-an-lista');
    const moeda = painel.moeda;
    if (painel.aba === 'vendidos') {
      // a venda deste mesmo Pokémon (revenda) fica sempre no topo, como na lista do quadro da ficha
      const { topo, resto } = emDuasPartes(painel.vendidos, (a, b) => b.em - a.em, v => M.mesmoPokemon(painel.alvo, v));
      const linhaVendida = v => {
          // venda deste mesmo Pokémon (ex.: você comprou e está revendendo)
          const mesmo = M.mesmoPokemon(painel.alvo, v);
          return `<tr${mesmo ? ` class="pp-mesmo" title="${esc(D().mesmoPokemon)}"` : ''}><td title="${esc(D().nota)}">${mesmo ? '<span class="pp-mesmo-tag">este mesmo Pokémon</span> ' : ''}${esc(resumoPokemon(v))}</td><td title="${esc(D().preco)}">${MOEDA[moeda].icone} ${fmt(v.preco, moeda)}</td><td title="${esc(D().ha)}">${window.PIUi.fmtIdade(v.em)}</td></tr>`;
      };
      lista.innerHTML = topo.length
        ? '<table>' + tituloSecao('Vendas mais parecidas com o seu') + topo.map(linhaVendida).join('') +
          (resto.length ? tituloSecao(`Outras ${resto.length} vendas, das mais recentes`) + resto.map(linhaVendida).join('') : '') + '</table>'
        : `<div class="pp-an-vazio">Nenhuma venda desta espécie em ${MOEDA[moeda].nome} nos últimos 30 dias.</div>`;
      return;
    }
    if (!painel.avenda) { lista.innerHTML = '<div class="pp-an-vazio">carregando…</div>'; return; }
    const motivo = painel.avendaErro ? `<div class="pp-an-motivo">${esc(painel.avendaErro)}</div>` : '';
    // enquanto a busca consulta o jogo, o preço mostra "carregando": a % contra o preço de mercado do cache antigo
    // também fica de fora (aparece quando a busca termina e o preço de mercado final é calculado)
    const res = painel.carregando == null ? painel.resultado : null;
    const { topo, resto } = emDuasPartes(painel.avenda, (a, b) => a.preco - b.preco);
    const linhaAVenda = a => {
          let cls = '', dif = '';
          if (res && res.suficiente) {
            const d = a.preco / res.precoJusto - 1;
            dif = pct(d);
            cls = a.preco <= res.venderRapido ? 'pp-vit-pechincha' : a.preco > res.esperar ? 'pp-vit-caro' : 'pp-vit-justo';
          }
          // anúncio já visto (não veio de uma consulta agora): mostra há quanto tempo, na própria linha
          const ha = a.vistoEm ? esc(window.PIUi.fmtHa(a.vistoEm)) : '';
          const visto = ha ? ` title="visto na vitrine ${ha}"` : '';
          return `<tr${visto}><td>${esc(resumoPokemon(a.alvo))}${ha ? ` <small class="pp-an-visto">· ${ha}</small>` : ''}</td><td>${MOEDA[moeda].icone} ${fmt(a.preco, moeda)}</td><td class="${cls}">${dif}</td></tr>`;
    };
    lista.innerHTML = topo.length
      ? '<table>' + tituloSecao('Anúncios mais parecidos com o seu') + topo.map(linhaAVenda).join('') +
        (resto.length ? tituloSecao(`Outros ${resto.length} anúncios, dos mais baratos`) + resto.map(linhaAVenda).join('') : '') + '</table>'
      : (painel.avendaErro ? '' : `<div class="pp-an-vazio">Nenhum anúncio desta espécie em ${MOEDA[moeda].nome} agora.</div>`);
    lista.innerHTML = motivo + lista.innerHTML;
  }

  // ---------- "usar" ----------
  function usarValor(v) {
    if (!painel || !(v >= 2)) return;
    const inp = painel.input;
    inp.value = String(v);
    inp.dispatchEvent(new Event('input', { bubbles: true }));
    inp.dispatchEvent(new Event('change', { bubbles: true }));
    // por cima da caixa: fecha, para o preço preenchido e o resto da tela do jogo aparecerem
    if (painel.el.dataset.modo === 'por-cima') abrirPorCima(false);
  }

  // ---------- observar a folha ----------
  /**
   * A tela de preço de ITEM (pedras, tokens…) usa o mesmo #cm-preco. Ela tem "Quantos anunciar",
   * e o palco não mostra nível. O controle deslizante não serve para distinguir: o Editar de
   * Pokémon também tem um (a estadia na feira). O id do card escolhido também não serve (pode
   * ser numérico nos dois casos).
   */
  function telaDeItem(folha) {
    const form = folha.querySelector('.cm-form') || folha;
    if (/quantos anunciar/i.test(form.textContent || '')) return true;
    const palco = folha.querySelector('.dlg-palco');
    // textContent junta "Scizor" e "Nv 100" sem espaço: sem \b antes do Nv
    return !!palco && !/Nv\s*\d/.test(palco.textContent || '');
  }

  function verificar() {
    const input = document.querySelector('.cm-folha #cm-preco');
    const folha = input && input.closest('.cm-folha');
    const visivel = folha && folha.getClientRects().length > 0;
    // no Editar, só com o card de Pokémon clicado em "Meus anúncios" (o de item não abre painel)
    const ehPokemon = folha && !telaDeItem(folha) && !(ehEdicao(folha) && (!edicao || edicao.item));
    const ligado = !window.PIConfig || window.PIConfig.ligado('painel'); // pode ser desligado no popup
    if (painel && (!ligado || !painel.input.isConnected || painel.input !== input || !visivel || !ehPokemon)) desmontar();
    if (ligado && !painel && input && visivel && ehPokemon) montar(folha, input);
    // o jogo pode redesenhar o palco (troca de moeda, digitação): a ficha volta para o palco novo
    if (painel && painel.palcoFicha && !painel.palcoFicha.isConnected) colocarFichaNoPalco();
    // o jogo pode trocar só a placa da estadia (controle da estadia, "+1 dia"): a nova nasce no canto da
    // ficha, então volta para baixo do preço (2ª revisão de 15/11/2026)
    else if (painel && painel.palcoFicha && !painel.palcoFicha.hidden) {
      const dias = painel.folha.querySelector('.dlg-palco .dlg-placa-dias');
      if (dias && !dias.dataset.ppMovida) colocarFichaNoPalco();
    }
    // o painel está na página, não dentro da folha: acompanha a caixa do jogo se ela se mexer
    if (painel) posicionar();
  }

  new MutationObserver(muts => {
    if (painel && muts.every(m => painel.el.contains(m.target))) return;
    // No máximo uma checagem a cada 120 ms, mas sempre acontece: o jogo muda a tela o tempo
    // todo (XP, chat), e uma espera "até parar de mudar" nunca terminaria
    if (agendado) return;
    agendado = setTimeout(() => { agendado = null; verificar(); }, 120);
  }).observe(document.documentElement, { childList: true, subtree: true });

  if (window.PIConfig) window.PIConfig.aoMudar(verificar);

  window.PIPainelAnuncio = {}; // só marca que o painel já foi carregado
})();
