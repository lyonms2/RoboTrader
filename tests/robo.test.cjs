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

console.log(`robo: ${ok} certos, ${bad} falhas`);
if (bad) process.exit(1);
