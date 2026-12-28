// Testes do pokeidle.io/multi (28/12/2026): cada uma das quatro telas é um iframe com o seu ws.js,
// e o jogo separa o localStorage de cada tela por conta (chaves "multi:N:…", visto em 28/12/2026).
// Mesmo assim a fila, o freio e a Tabela fora do ar têm de valer para todas: só o localStorage da
// página de fora (window.top) é comum.
// Rodar: node --test tests/*.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('vm');
const fs = require('fs');
const path = require('path');

const RAIZ = path.join(__dirname, '..');
const SRC = path.join(RAIZ, 'src');
const esperar = ms => new Promise(r => setTimeout(r, ms));

/** O que as telas dividem: o localStorage da página de fora e um relógio que o teste adianta. */
function navegador() {
  const guardado = new Map();
  const r = { desloc: 0 };
  r.localStorage = {
    getItem: k => guardado.has(k) ? guardado.get(k) : null,
    setItem: (k, v) => { guardado.set(k, String(v)); },
    removeItem: k => { guardado.delete(k); },
  };
  r.Relogio = class extends Date { static now() { return Date.now() + r.desloc; } };
  r.enviados = []; // o que saiu de todas as telas, na ordem
  return r;
}

/** Uma tela do /multi: um ws.js próprio, com a sua conexão falsa. */
function tela(nav, conta, responder) {
  const ouvintes = [];
  const receber = j => ouvintes.forEach(fn => fn({ data: JSON.stringify(j) }));
  class FakeWS {
    constructor(url) { this.url = url; this.readyState = 1; }
    addEventListener(t, fn) { if (t === 'message') ouvintes.push(fn); }
    send(d) {
      const j = JSON.parse(d);
      nav.enviados.push({ conta, j, em: nav.Relogio.now() });
      setTimeout(() => (responder || (m => receber({ t: 'market', aba: 'historicoGlobal', seq: m.seq, linhas: [], temMais: false })))(j, receber), 5);
    }
  }
  const window = { WebSocket: FakeWS, top: { localStorage: nav.localStorage } };
  // o localStorage visto de dentro da tela, como o jogo deixa: cada conta com as suas chaves
  const daTela = {
    getItem: k => nav.localStorage.getItem('multi:' + conta + ':' + k),
    setItem: (k, v) => nav.localStorage.setItem('multi:' + conta + ':' + k, v),
    removeItem: k => nav.localStorage.removeItem('multi:' + conta + ':' + k),
  };
  // esperas longas (o teto por minuto) não seguram o processo do teste aberto
  const agendar = (fn, ms) => { const t = setTimeout(fn, ms); if (ms > 10000) t.unref(); return t; };
  const ctx = vm.createContext({ window, document: {}, location: { href: 'https://pokeidle.io/app?conta=' + conta }, URL, setTimeout: agendar, clearTimeout,
    Date: nav.Relogio, localStorage: daTela, console: { warn() {}, info() {}, log() {} } });
  vm.runInContext(fs.readFileSync(path.join(SRC, 'ws.js'), 'utf8'), ctx);
  new window.WebSocket('wss://pokeidle.io/');
  return { ws: window.PIWs, receber };
}

test('manifest: os scripts entram em todos os quadros (as telas do /multi são iframes)', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(RAIZ, 'manifest.json'), 'utf8'));
  assert.ok(manifest.content_scripts.length >= 2);
  for (const c of manifest.content_scripts) assert.equal(c.all_frames, true, c.world);
});

test('fila dividida: consultas de telas diferentes saem uma por vez, com 1,5 s entre elas', async () => {
  const nav = navegador();
  const a = tela(nav, 1), b = tela(nav, 2);
  await Promise.all([a.ws.consultarHistorico({ pagina: 0 }), b.ws.consultarHistorico({ pagina: 0 })]);
  assert.equal(nav.enviados.length, 2);
  const gap = nav.enviados[1].em - nav.enviados[0].em;
  assert.ok(gap >= 1490, 'intervalo entre telas foi ' + gap + ' ms');
});

test('fila dividida: o teto de 12 por minuto soma as quatro telas', async () => {
  const nav = navegador();
  const a = tela(nav, 1), b = tela(nav, 2);
  for (let i = 0; i < 12; i++) { nav.desloc += 2000; await a.ws.consultarHistorico({ pagina: i }); }
  nav.desloc += 2000;
  b.ws.consultarHistorico({ pagina: 0 }).catch(() => {});
  await esperar(300);
  assert.equal(nav.enviados.length, 12, 'a 13ª do minuto, de outra tela, tem de esperar');
});

test('freio dividido: o aviso numa tela pausa as outras e dobra o intervalo nelas', async () => {
  const nav = navegador();
  const a = tela(nav, 1), b = tela(nav, 2);
  a.receber({ t: 'erro', msg: 'Devagar aí — muitas mensagens.' });
  assert.equal(b.ws.pausado(), true);
  assert.equal(b.ws.ritmo().intervalo, 3000);
  await assert.rejects(b.ws.consultarHistorico({ pagina: 0 }), /mais devagar/);
  assert.equal(nav.enviados.length, 0);
});

test('Tabela fora do ar numa tela vale para as outras, e a volta também', async () => {
  const nav = navegador();
  const a = tela(nav, 1, (m, receber) => receber({ t: 'erro', msg: 'Comando desconhecido' }));
  const b = tela(nav, 2);
  for (let i = 0; i < 3; i++) { nav.desloc += 2000; await assert.rejects(a.ws.consultarHistorico({ pagina: 0 })); }
  assert.equal(b.ws.tabela().fora, true, 'a poda das outras telas depende disto');
  const n = nav.enviados.length;
  await assert.rejects(b.ws.consultarHistorico({ pagina: 0 }), /Tabela de preços/);
  assert.equal(nav.enviados.length, n);
  nav.desloc += 3600e3; // o teste da hora, na tela que está respondendo
  await b.ws.consultarHistorico({ pagina: 0 });
  assert.equal(a.ws.tabela().fora, false);
});

test('localStorage que recusa a gravação: o ritmo e a Tabela fora continuam valendo na tela', async () => {
  const nav = navegador();
  nav.localStorage.setItem('pism-ritmo', JSON.stringify({ ultimaEm: 1, envios: [] })); // um valor antigo que não muda mais
  nav.localStorage.setItem = () => { throw new Error('cheio'); };
  const a = tela(nav, 1, (m, receber) => receber({ t: 'erro', msg: 'Comando desconhecido' }));
  for (let i = 0; i < 3; i++) await assert.rejects(a.ws.consultarHistorico({ pagina: 0 }), /desconhecido/);
  assert.ok(nav.enviados[2].em - nav.enviados[1].em >= 1490, 'o intervalo continua');
  assert.equal(a.ws.tabela().fora, true);
});
