// Crescimento do patrimonio. Rodar: npm test
const L = (n) => require(require('path').join(__dirname, '..', '.test-build', 'lib', n));
const C = L('crescimento.js');
let ok = 0, bad = 0;
const eq = (n, a, b) => { if (JSON.stringify(a) === JSON.stringify(b)) ok++; else { bad++; console.log('FALHOU', n, '| veio', JSON.stringify(a), '| esperado', JSON.stringify(b)); } };
const perto = (n, a, b, t = 0.01) => { if (a !== null && Math.abs(a - b) <= t) ok++; else { bad++; console.log('FALHOU', n, '| veio', a, '| esperado', b); } };
const D0 = Date.UTC(2026, 5, 1, 12), dia = (i) => new Date(D0 + i * 864e5).toISOString().slice(0, 10);
const Z = { reserva: 0, conta: 0, rendafixa: 0, acoes: 0, fiis: 0, outro: 0, cripto: 0, dolar: 0, bens: 0 };
const foto = (i, g, dividas = 0, x = {}) => { const byGroup = { ...Z, ...g }, bens = Object.values(byGroup).reduce((a, b) => a + b, 0); return { t: D0 + i * 864e5, day: dia(i), bens, dividas, net: bens - dividas, byGroup, ...x }; };
const lanc = (...items) => ({ x: { items } });
const G = (i, v, tipo, cat, x = {}) => ({ id: `g${i}${v}`, d: dia(i), desc: 'x', v, tipo, cat, ...x });

// cofrinho de 10.000 rendendo 0,05% ao dia; salario sobra na conta
let h = Array.from({ length: 41 }, (_, i) => foto(i, { reserva: 10000 * 1.0005 ** i, conta: i >= 20 ? 3000 : 1000 }));
let o = C.origem(h, null, {}, null);
perto('rendeu so o cofrinho', o.rendeu, 10000 * (1.0005 ** 40 - 1));
perto('guardou o que entrou na conta', o.guardou, 2000);
perto('retorno', o.ret, 1.0005 ** 40 - 1, 1e-9);
eq('periodo', [o.de, o.ate, o.dias], [dia(0), dia(40), 40]);
perto('a soma fecha', o.ini + o.guardou + o.rendeu, o.fim, 1e-6);

// aporte da conta para o cofrinho nao e rendimento, nem dinheiro novo
h = [0, 1, 2].map((i) => foto(i, { reserva: i ? 5000 : 4000, conta: i ? 0 : 1000 }));
o = C.origem(h, null, {}, null);
eq('aporte nao rende', [o.rendeu, o.guardou, o.ret], [0, 0, 0]);
// aporte pequeno (1,5% do cofrinho): so com o lancamento ligado da para saber
h = [foto(0, { reserva: 10000, conta: 150 }), foto(1, { reserva: 10150 })];
eq('aporte pequeno ligado', C.origem(h, null, lanc(G(1, 150, 'neutro', 'Investimento', { inv: 'i1', io: 'out' })), null).rendeu, 0);
// extrato importado depois: o valor sai e volta, sem inventar rendimento
h = [10000, 13000, 10000, 13000].map((v, i) => foto(i, { rendafixa: v }));
eq('vai e volta', [C.origem(h, null, {}, null).rendeu, C.origem(h, null, {}, null).guardou], [0, 3000]);
// acao que cai e proventos
h = [foto(0, { acoes: 10000, conta: 0 }), foto(1, { acoes: 9700, conta: 80 })];
o = C.origem(h, null, lanc(G(1, 80, 'receita', 'Rendimentos', { io: 'in', desc: 'JUROS SOBRE CAPITAL' })), null);
perto('queda mais provento', o.rendeu, -220);
perto('provento nao e dinheiro guardado', o.guardou, 0);
// aluguel na categoria Rendimentos: e dinheiro que entrou, nao rendimento dos investimentos
h = [foto(0, { reserva: 10000, conta: 0 }), foto(1, { reserva: 10005, conta: 400 })];
o = C.origem(h, null, lanc(G(1, 400, 'receita', 'Rendimentos', { io: 'in', desc: 'Aluguel' })), null);
perto('aluguel nao rende', o.rendeu, 5); perto('aluguel e guardado', o.guardou, 400); perto('aluguel fora do retorno', o.ret, 0.0005, 1e-9);
// trocar dolar por cripto na carteira
o = C.origem([foto(0, { dolar: 9914, cripto: 56 }), foto(1, { dolar: 9722, cripto: 230 })], null, {}, null);
eq('troca na carteira', [Math.round(o.rendeu), Math.round(o.guardou)], [-18, 0]);
eq('deposito na carteira', C.origem([foto(0, { dolar: 9900 }), foto(1, { dolar: 10900 })], null, {}, null).rendeu, 0);
// ---------- carteira em dolar ----------
const cart = (i, stable, btc = 0, x = {}) => ({ t: D0 + i * 864e5, total: stable + btc, byClass: { stable, BTC: btc, ETH: 0, SOL: 0, outro: 0 }, addr: 'a', ...x });
const fx0 = { at: 0, usdbrl: 5, cdi: { d: [], v: [] }, ipca12m: null, ipcaRef: null, tesouro: null, quotes: {}, errors: [], usd: { d: [dia(0), dia(1), dia(2)], v: [5, 5.1, 5.2] } };
const wal = (cs, f, x = {}, m = {}) => C.origem(cs.map((c, i) => foto(i, { dolar: c.byClass.stable * f[i], cripto: c.byClass.BTC * f[i] })), null, m, null, 365, { carteira: cs, fin: fx0, ...x });
const campos = (o) => [o.guardou, o.rendeu, o.cambio, o.confirmar].map(Math.round);
// so o dolar mudou
o = wal([cart(0, 1000), cart(1, 1000), cart(2, 1000)], [5, 5.1, 5.2]);
eq('so cambio', campos(o), [0, 0, 200, 0]); perto('retorno com dolar', o.ret, 0.04, 1e-9); perto('retorno sem dolar', o.retSemDolar, 0, 1e-9); eq('dia sem quantidade', o.estimadoAte, dia(2));
// deposito sem explicacao fica a confirmar; a resposta resolve
const dep = [cart(0, 1000), cart(1, 1200), cart(2, 1200)];
o = wal(dep, [5, 5.1, 5.2]); eq('a confirmar', campos(o), [0, 0, 220, 1020]); eq('movimento', o.movs, [{ dia: dia(1), v: 200, r: null, fonte: null }]);
eq('resposta: dinheiro', campos(wal(dep, [5, 5.1, 5.2], { respostas: { [dia(1)]: { v: 200, r: 'dinheiro' } } })), [1020, 0, 220, 0]);
eq('resposta: ganho', campos(wal(dep, [5, 5.1, 5.2], { respostas: { [dia(1)]: { v: 200, r: 'resultado' } } })), [0, 1020, 220, 0]);
eq('resposta de outro valor nao vale', campos(wal(dep, [5, 5.1, 5.2], { respostas: { [dia(1)]: { v: 60, r: 'resultado' } } }))[3], 1020);
eq('compra de cripto lancada', wal(dep, [5, 5.1, 5.2], {}, lanc(G(0, 1030, 'neutro', 'Compra de cripto', { io: 'out' }))).movs[0].fonte, 'lancamento');
eq('venda lancada nao explica entrada', wal(dep, [5, 5.1, 5.2], {}, lanc(G(0, 1030, 'neutro', 'Venda de cripto', { io: 'in' }))).movs[0].fonte, null);
eq('retirada', campos(wal([cart(0, 1000), cart(1, 800), cart(2, 800)], [5, 5, 5]))[3], -1000);
// leitura que pula e volta, e carteira nova cadastrada
eq('pula e volta', campos(wal([cart(0, 1800), cart(1, 1855), cart(2, 1801)], [5, 5, 5])), [0, 5, 0, 0]);
eq('carteira cadastrada', campos(wal([cart(0, 1000), cart(1, 3000, 0, { addr: 'a,b' }), cart(2, 3000, 0, { addr: 'a,b' })], [5, 5, 5])), [10000, 0, 0, 0]);
// com quantidades: preco e troca nao sao movimento, retirada pequena aparece
const Q = (i, us, n, p, x = {}) => cart(i, us, n * p, { q: { USDC: [us, us], ...(n ? { BTC: [n, n * p] } : {}) }, ...x });
const dc = (a, b) => { const x = C.diasCarteira([a, b])[0]; return [Math.round(x.y), Math.round(x.mov), x.exato]; };
eq('preco', dc(Q(0, 1000, 0.01, 50000), Q(1, 1000, 0.01, 40000)), [-100, 0, true]);
eq('troca', dc(Q(0, 1000, 0, 50000), Q(1, 499, 0.01, 50000)), [-1, 0, true]);
eq('retirada com preco caindo', dc(Q(0, 1000, 0.01, 50000), Q(1, 940, 0.01, 45000)), [-50, -60, true]);
eq('posicao na Lighter', dc(Q(0, 1000, 0, 1, { perp: { BTC: [-0.01, 50000] } }), Q(1, 1100, 0, 1, { perp: { BTC: [-0.01, 40000] } })), [100, 0, true]);
// ---------- papeis com quantidade ----------
const pap = (i, q, p, c, x = {}) => foto(i, { acoes: q * p, ...x }, 0, { itens: q ? { p1: { g: 'acoes', q, p, c } } : {} });
const ori = (h, itens = [{ id: 'p1', kind: 'acao', name: 'X' }]) => { const o = C.origem(h, null, {}, null, 365, { itens }); return [Math.round(o.guardou), Math.round(o.rendeu), o.estimadoAte]; };
eq('acao que subiu 20% num dia', ori([pap(0, 100, 10, 9), pap(1, 100, 12, 9)]), [0, 200, null]);
eq('comprou mais: vale o preco pago', ori([pap(0, 100, 10, 10), pap(1, 200, 12, 10.5)]), [1100, 300, null]);
eq('vendeu parte', ori([pap(0, 100, 10, 9), pap(1, 60, 11, 9)]), [-440, 100, null]);
eq('desdobramento', ori([pap(0, 100, 10, 9), pap(1, 200, 5.1, 4.5)]), [0, 20, null]);
eq('papel novo comprado no periodo', ori([pap(0, 0, 0, 0), pap(1, 100, 11, 10)], [{ id: 'p1', kind: 'acao', name: 'X', since: D0 + 864e5 }]), [1000, 100, null]);
eq('papel antigo cadastrado agora', ori([pap(0, 0, 0, 0), pap(1, 100, 11, 5)], [{ id: 'p1', kind: 'acao', name: 'X', since: D0 - 400 * 864e5 }]), [1100, 0, null]);
// cofrinho: aporte lancado no dia seguinte e diferenca da conferencia com o banco
const cof = [{ id: 'i1', kind: 'caixa', reserva: true, name: 'C', checks: [{ d: dia(1), bank: 5020, est: 5010 }] }];
perto('aporte lancado em outro dia', C.origem([foto(0, { reserva: 5000 }), foto(1, { reserva: 5653 })], null, lanc(G(0, 650, 'neutro', 'Investimento', { inv: 'i1', io: 'out' })), null, 365, { itens: cof }).rendeu, 3);
perto('conferencia', C.origem([foto(0, { reserva: 5000 }), foto(1, { reserva: 5020 })], null, {}, null, 365, { itens: cof }).rendeu, 10);
// bens fora; divida paga conta como guardado
h = [foto(0, { conta: 1000, bens: 50000 }, 5000), foto(1, { conta: 1000, bens: 90000 }, 4000)];
o = C.origem(h, null, {}, null);
eq('bens fora e divida paga', [o.ini, o.fim, o.guardou, o.ret], [-4000, -3000, 1000, null]);
// foto incompleta e foto antiga sem as classes ficam de fora
h = [foto(0, { conta: 10 }), foto(1, {}, 0, { partial: ['cripto'] }), { ...foto(2, {}), byGroup: undefined }, foto(3, { conta: 20 })];
eq('foto incompleta', [C.origem(h, null, {}, null).guardou, C.origem(h, null, {}, null).salto], [10, null]);
// comeco escolhido, limite de um ano, foto de agora
h = Array.from({ length: 401 }, (_, i) => foto(i, { conta: i }));
eq('12 meses', C.origem(h, null, {}, null).dias, 365);
eq('comeco escolhido', C.origem(h, null, {}, dia(390)).de, dia(390));
eq('agora vale no lugar da foto do dia', C.origem(h, foto(400, { conta: 900 }), {}, null).fim, 900);
eq('sem historico', [C.origem([], null, {}, null), C.origem([foto(0, {})], null, {}, null)], [null, null]);
// cadastro novo avisa; salario lancado nao
h = [foto(0, { conta: 2000 }), foto(1, { conta: 2000, acoes: 20000 }), foto(2, { conta: 2000, acoes: 20100 })];
eq('cadastro novo', C.origem(h, null, {}, null).salto, { de: dia(0), dia: dia(1), v: 20000 });
h = [foto(0, { conta: 2000 }), foto(1, { conta: 7000 })];
eq('salario lancado', C.origem(h, null, lanc(G(1, 5000, 'receita', 'Salario')), null).salto, null);
eq('compra entre classes nao avisa', C.origem([foto(0, { conta: 9000 }), foto(1, { acoes: 9000 })], null, {}, null).salto, null);

// indices
const cd = Array.from({ length: 30 }, (_, i) => dia(i));
const f = { at: 0, usdbrl: 5.5, cdi: { d: cd, v: cd.map(() => 0.05) }, ipca12m: 0.048, ipcaRef: null, tesouro: null, quotes: {}, errors: [], ipcaM: { m: ['2026-06'], v: [0.6] }, usd: { d: [dia(0), dia(3)], v: [5, 5.2] } };
perto('CDI do periodo', C.cdiPeriodo(f, dia(0), dia(10)), 1.0005 ** 10 - 1, 1e-12);
eq('CDI sem cobrir o comeco', C.cdiPeriodo(f, '2026-05-01', dia(10)), null);
perto('IPCA meio mes', C.ipcaPeriodo(f, '2026-06-01', '2026-06-16'), 1.006 ** 0.5 - 1, 1e-12);
perto('IPCA com mes sem divulgar', C.ipcaPeriodo(f, '2026-06-01', '2026-08-01'), 1.006 * 1.048 ** (1 / 12) - 1, 1e-12);
perto('IPCA de 12 meses sem a serie', C.ipcaPeriodo({ ...f, ipcaM: undefined }, '2025-06-01', '2026-06-01'), 0.048, 1e-12);
eq('IPCA sem dado', C.ipcaPeriodo(null, '2026-06-01', '2026-06-10'), null);

// futuro: mes a mes tem que dar igual
const aMao = (ini, m, t, n) => { const i = (1 + t) ** (1 / 12) - 1; for (let k = 0; k < n; k++) ini = ini > 0 || ini === 0 ? ini * (1 + i) + m : ini + m; return ini; };
perto('10 anos', C.futuro(104200, 1200, 0.04, 120), 330277, 1);
for (const [a, m, t, n] of [[0, 500, 0.06, 240], [104200, 0, 0.02, 60], [-4000, 1000, 0.04, 120], [-4300, 1000, 0.04, 120]]) perto(`futuro ${a}`, C.futuro(a, m, t, n), aMao(a, m, t, n), 0.01);
eq('divida sem guardar nada', C.futuro(-4000, 0, 0.04, 120), -4000);
eq('divida maior que o prazo', C.futuro(-4000, 10, 0.04, 12), -3880);

// robos: o dolar entra
const r = C.roboCdi(f, Date.UTC(2026, 5, 1), 0.02, Date.UTC(2026, 5, 11, 15));
perto('robo em reais', r.ret, 1.02 * 1.1 - 1, 1e-12);
perto('contra o CDI', r.dif, 1.02 * 1.1 - 1.0005 ** 10, 1e-12);
eq('dia do comeco', [r.desde, r.dias], ['2026-06-01', 10]);
eq('dolar no fim de semana', [C.dolarEm(f, dia(2)), C.dolarEm(f, dia(9)), C.dolarEm(f, '2026-05-01')], [5, 5.2, null]);
const s = C.roboCdi({ ...f, usd: undefined }, Date.UTC(2026, 5, 1), 0.02, Date.UTC(2026, 5, 11, 15));
eq('sem cambio nao compara', [s.ret, s.cambio, s.dif], [0.02, false, null]);
eq('teste que ainda nao comecou', [C.roboCdi(f, Date.UTC(2026, 5, 20), 0, Date.UTC(2026, 5, 11)).dias, C.roboCdi(f, Date.UTC(2026, 5, 20), 0, Date.UTC(2026, 5, 11)).cdi], [0, null]);

console.log(`crescimento: ${ok} ok, ${bad} falhas`);
if (bad) process.exit(1);
