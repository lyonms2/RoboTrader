// Parametros do robo por moeda. Rodar: npm test
const D = require('path').join(__dirname, '..', '.test-build', 'lib');
const S = require(D + '/strategy.js');
let ok = 0, bad = 0;
const eq = (n, a, b) => { if (JSON.stringify(a) === JSON.stringify(b)) ok++; else { bad++; console.log('FALHOU', n, '| veio', JSON.stringify(a), '| esperado', JSON.stringify(b)); } };
const chave = (p) => [p.sma, p.bufferPct, p.hma, p.reentry, p.volTargetPct, p.maxLev];

eq('BTC segue a regra padrao', chave(S.paramsDe('BTCUSDT', false)), chave({ ...S.DEFAULT_PARAMS, reentry: false }));
eq('ETH ajustado', chave(S.paramsDe('ETHUSDT', false)), [200, 1, 100, false, 80, 1]);
eq('SOL ajustado, com reentrada', chave(S.paramsDe('SOLUSDT', true)), [180, 1, 70, true, 80, 1]);
eq('moeda sem ajuste usa a padrao', chave(S.paramsDe('XYZUSDT', true)), chave({ ...S.DEFAULT_PARAMS, reentry: true }));
eq('o padrao nao e alterado', [S.DEFAULT_PARAMS.sma, S.DEFAULT_PARAMS.bufferPct, S.DEFAULT_PARAMS.hma], [150, 2, 100]);

// ---- sinais x operacoes (desvios)
const DV = require(D + '/desvios.js');
const DIA = 86400000, T = Date.UTC(2026, 0, 10);
const ev = [
  { t: T, kind: 'entrada', price: 100, reason: '', ret: null },              // fecha em T+1
  { t: T + 20 * DIA, kind: 'saida', price: 120, reason: '', ret: 0.2 },     // fecha em T+21
  { t: T + 40 * DIA, kind: 'entrada', price: 110, reason: '', ret: null },  // ninguem comprou
];
const tr = [
  { symbol: 'BTCUSDT', side: 'compra', qty: 1, price: 103, t: T + 3 * DIA },   // 2 dias depois do fechamento, 3% mais caro
  { symbol: 'BTCUSDT', side: 'venda', qty: 1, price: 117.6, t: T + 21 * DIA }, // no dia, 2% mais barato
  { symbol: 'BTCUSDT', side: 'compra', qty: 1, price: 90, t: T + 60 * DIA },   // sem sinal
];
const dv = DV.desviosDoSinal(ev, tr, T, T + 100 * DIA);
const tipo = (t) => dv.find((x) => x.t === t);
eq('entrada seguida com atraso e preco pior', [tipo(T + DIA).tipo, tipo(T + DIA).atrasoDias, Math.round(tipo(T + DIA).custo * 1000) / 1000], ['seguiu', 2, 0.03]);
eq('saida seguida no dia, vendeu mais barato', [tipo(T + 21 * DIA).atrasoDias, Math.round(tipo(T + 21 * DIA).custo * 1000) / 1000], [0, 0.02]);
eq('sinal sem operacao', tipo(T + 41 * DIA).tipo, 'nao_seguiu');
eq('operacao sem sinal', tipo(T + 60 * DIA).tipo, 'sem_sinal');
eq('mais recente primeiro', dv[0].t, T + 60 * DIA);
eq('sinal de ontem ainda nao conta', DV.desviosDoSinal([{ t: T, kind: 'entrada', price: 1, reason: '', ret: null }], [], T, T + DIA + 3600000).length, 0);


// ---- curva da carteira
const CR = require(D + '/carteiraRobo.js');
const k = Array.from({ length: 400 }, (_, i) => [i * DIA, 0, 0, 0, 100 * (1 + Math.sin(i / 25) * 0.3 + i / 400)]);
const st = S.runStrategy(k, S.DEFAULT_PARAMS);
const cm = CR.curvaMoeda(k, st);
const ST = require(D + '/robotStats.js').robotStats(k, st);
eq('curva bate com o backtest', Math.abs(cm.s[cm.s.length - 1] - 1 - ST.totalRet) < 1e-4 && Math.abs(cm.h[cm.h.length - 1] - 1 - ST.bhRet) < 1e-4, true);
eq('de 7 em 7 dias no calendario e o ultimo', [cm.t.slice(1, -1).every((t) => (t / DIA) % 7 === 0), cm.t[cm.t.length - 1]], [true, 399 * DIA]);
const um = { t: [0, 7, 14], s: [1, 1.1, 1.21], h: [1, 0.9, 1.0] }, dois = { t: [7, 14, 21, 28], s: [1, 1, 1.5, 1.5], h: [1, 2, 2, 2] }, tres = { t: [0, 7, 14, 21], s: [1, 1, 1, 1], h: [1, 1, 1, 1] };
const cc = CR.curvaCarteira([{ symbol: 'A', curva: tres }, { symbol: 'B', curva: dois }], { A: 0.5, B: 0.5 });
eq('so os dias em comum', cc && cc.t, [7, 14, 21]);
eq('dias demais de diferenca: sem curva', CR.curvaCarteira([{ symbol: 'A', curva: um }, { symbol: 'B', curva: dois }], { A: 0.5, B: 0.5 }), null);
const c1 = CR.curvaCarteira([{ symbol: 'A', curva: um }, { symbol: 'B', curva: um }], { A: 0.6, B: 0.4 });
eq('pesos', [Math.round(c1.s[2] * 1e6) / 1e6, Math.round(c1.estr.mdd * 1e6) / 1e6, Math.round(c1.seg.mdd * 1e6) / 1e6], [1.21, 0, -0.1]);
eq('sem curva', CR.curvaCarteira([{ symbol: 'A', curva: null }], { A: 1 }), null);
eq('peso zero fica fora', CR.curvaCarteira([{ symbol: 'A', curva: um }, { symbol: 'B', curva: dois }], { A: 1, B: 0 }).moedas, ['A']);

// ---- venda nas quedas (modo de teste)
const V = require(D + '/venda.js');
const cai = Array.from({ length: 500 }, (_, i) => [i * DIA, 0, 0, 0, 100 * Math.exp(-i / 300) * (1 + Math.sin(i / 9) * 0.01)]);
const sobe = Array.from({ length: 500 }, (_, i) => [i * DIA, 0, 0, 0, 100 * Math.exp(i / 300) * (1 + Math.sin(i / 9) * 0.01)]);
const vc = V.vendaExpo(cai, 'BTCUSDT'), vs = V.vendaExpo(sobe, 'BTCUSDT');
eq('em queda fica vendido, ate meia mao', [vc.slice(-50).some((x) => x < 0), Math.min(...vc) >= -0.5, vc.every((x) => x <= 0)], [true, true, true]);
eq('em alta nunca vende', vs.every((x) => x === 0), true);
eq('sem regra para a moeda', V.vendaExpo(cai, 'XYZUSDT').every((x) => x === 0), true);
eq('resultado desde: ganha na queda', V.vendaDesde(cai, vc, 300 * DIA).ret > 0, true);
eq('resultado desde: comeca no dia', V.vendaDesde(cai, vc, 499 * DIA).dias, 1);
const cv = CR.curvaMoeda(cai, S.runStrategy(cai, S.DEFAULT_PARAMS), 7, vc);
eq('curva com venda sobe na queda', cv.v[cv.v.length - 1] > cv.s[cv.s.length - 1], true);
const ca = CR.curvaCarteira([{ symbol: 'A', curva: cv }, { symbol: 'B', curva: CR.curvaMoeda(cai, S.runStrategy(cai, S.DEFAULT_PARAMS)) }], { A: .5, B: .5 });
eq('carteira sem venda numa moeda: sem a linha de teste', ca.v === undefined, true);
// ---- sinal vencido: o candle de 18/12 fecha as 21:00 de 18/12 (00:00 UTC de 19/12) e vale ate as 21:00 de 19/12
const RS = require(D + '/robotStats.js'), c18 = Date.UTC(2026, 11, 18), prox = Date.UTC(2026, 11, 20);
eq('fecha 24 h depois de abrir', RS.fechouEm(c18), Date.UTC(2026, 11, 19));
eq('vale ate o proximo fechamento', RS.sinalVencido([c18], prox - 1), false);
eq('folga de 1 minuto', RS.sinalVencido([c18], prox + 59_000), false);
eq('vencido depois do fechamento', RS.sinalVencido([c18], prox + 60_000), true);
eq('uma moeda atrasada basta', RS.sinalVencido([c18 + 86400000, c18], prox + 60_000), true);
eq('sem sinal nao vence', RS.sinalVencido([], prox), false);
console.log(`robo: ${ok} certos, ${bad} falhas`);
if (bad) process.exit(1);
