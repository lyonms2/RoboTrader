// Proventos e cotacoes: cenarios conferidos a mao (dados ficticios). Rodar: npm test
const NOW = Date.parse('2026-12-01T15:00:00Z'); Date.now = () => NOW;
const D = require('path').join(__dirname, '..', '.test-build', 'lib');
const P = require(D + '/proventos.js'), C = require(D + '/cotacoes.js'), M = require(D + '/financeMath.js');
let ok = 0, bad = 0;
const eq = (n, a, b) => { const same = typeof b === 'number' ? Math.abs(a - b) < 1e-6 : JSON.stringify(a) === JSON.stringify(b); if (same) ok++; else { bad++; console.log('FALHOU', n, '| veio', JSON.stringify(a), '| esperado', JSON.stringify(b)); } };
const ex = (d, v) => ({ t: Date.parse(d + 'T13:00:00Z'), v }); // data ex as 10h de Brasilia
const compra = (d) => Date.parse(d + 'T12:00:00-03:00');

// ---- recebido: so depois da compra
const divs = [ex('2026-02-10', 1), ex('2026-05-11', 1), ex('2026-08-10', 1), ex('2026-11-10', 1)];
const meio = P.recebido12m(divs, compra('2026-06-01'), 100);
eq('comprou no meio do ano', [meio.total, meio.pagamentos], [200, 2]);
eq('comprou antes de tudo', P.recebido12m(divs, compra('2024-01-05'), 100).total, 400);
eq('comprou depois de tudo', P.recebido12m(divs, compra('2026-11-20'), 100).total, 0);
eq('comprou na vespera da ex: recebe', P.recebido12m(divs, compra('2026-11-09'), 100).total, 100);
eq('comprou no dia ex: nao recebe', P.recebido12m(divs, compra('2026-11-10'), 100).total, 0);
eq('sem data da compra', P.recebido12m(divs, undefined, 100), null);
eq('ex no futuro nao entra', P.recebido12m([ex('2026-12-10', 5)], compra('2025-01-01'), 10).total, 0);
eq('mais de 12 meses nao entra', P.recebido12m([ex('2025-11-28', 5)], compra('2025-01-01'), 10).total, 0);
eq('mes do provento', P.recebido12m([ex('2026-11-10', 2)], compra('2026-01-01'), 10).list, [{ m: '2026-11', v: 20 }]);
const ms = P.mesesDaJanela();
eq('janela em 01/12', [ms[0], ms[ms.length - 1], ms.length], ['2025-12', '2026-12', 13]);
const tudo = P.recebido12m([ex('2025-12-02', 3), ...divs], compra('2024-01-01'), 10);
eq('soma das barras = total', tudo.list.filter((x) => ms.includes(x.m)).reduce((s, x) => s + x.v, 0), tudo.total);

// ---- fora do padrao
const anos = (a, b, c, d) => [ex('2023-06-10', a), ex('2024-06-10', b), ex('2025-06-10', c), ex('2026-06-10', d)].filter((x) => x.v > 0);
const r1 = P.ritmo(anos(1, 1.1, 1.2, 2.42));
eq('extraordinario: usa a mediana', [r1.fora, r1.normal, r1.ano], [true, 1.1, 2.42]);
eq('extraordinario: quantas vezes', r1.vezes, 2.2);
const r2 = P.ritmo(anos(1, 1.1, 1.2, 1.4));
eq('crescimento comum', [r2.fora, r2.normal], [false, 1.4]);
eq('exatamente 1,5x nao e fora', P.ritmo(anos(1, 1, 1, 1.5)).fora, false);
const r3 = P.ritmo(anos(0, 1, 1, 5));
eq('historico curto: sem padrao', [r3.fora, r3.mediana, r3.normal], [false, null, 5]);
const r4 = P.ritmo(anos(2, 2, 2, 0.5));
eq('queda fica como esta', [r4.fora, r4.normal], [false, 0.5]);
const r5 = P.ritmo([]);
eq('sem proventos', [r5.ano, r5.fora, r5.normal], [0, false, 0]);

// ---- cotacao
const y = (meta, dividends) => ({ chart: { result: [{ meta: { regularMarketPrice: 36.81, regularMarketTime: 1796159150, longName: 'Empresa Modelo', chartPreviousClose: 20.43, ...meta }, events: { dividends } }] } });
eq('variacao do dia', C.lerYahoo('X', y({ regularMarketChangePercent: -3.538 })).change, -0.03538);
eq('sem variacao: nunca o preco de 5 anos atras', C.lerYahoo('X', y({})).change, null);
eq('fechamento anterior serve', C.lerYahoo('X', y({ previousClose: 36 })).change, 0.0225);
eq('proventos em ordem e sem zero', C.lerYahoo('X', y({}, { a: { amount: 2, date: 200 }, b: { amount: 1, date: 100 }, c: { amount: 0, date: 150 } })).divs, [{ t: 100000, v: 1 }, { t: 200000, v: 2 }]);
eq('tipo', [C.lerYahoo('X', y({ longName: 'Fundo De Investimento Imobiliario' })).type, C.lerYahoo('X', y({ instrumentType: 'ETF' })).type, C.lerYahoo('X', y({})).type], ['fii', 'etf', 'acao']);
eq('fonte', C.lerYahoo('X', y({})).src, 'Yahoo Finance');
let erro = ''; try { C.lerYahoo('X', { chart: { result: [] } }); } catch (e) { erro = e.message; }
eq('sem preco da erro', erro, 'X: sem cotacao');

// ---- linha da carteira e comparacao com o CDI
const fin = (d, cdi = { d: [], v: [] }) => ({ at: NOW, usdbrl: null, cdi, ipca12m: null, ipcaRef: null, tesouro: null, errors: [], quotes: { X: { name: 'X', price: 20, change: null, type: 'acao', at: NOW, divs: d } } });
const it = { id: 'a', kind: 'acao', name: 'X', ticker: 'X', qty: 120, avg: 10 };
const row = M.financeRow(it, fin(anos(1, 1.1, 1.2, 2.42)));
eq('renda do mes sem o extraordinario', row.monthly, 11);
eq('taxa sem o extraordinario', row.yieldYear, 0.055);
eq('aviso na linha', /fora do padrão/.test(row.note), true);
eq('linha comum', M.financeRow(it, fin(anos(1, 1, 1, 1.2))).monthly, 12);
const f2 = fin(divs, { d: ['2026-01-02'], v: [0.05] }), it2 = { ...it, since: compra('2026-11-10') };
eq('CDI: compra no dia ex nao soma', M.compareCdi([M.financeRow(it2, f2)], f2).list[0].divs, 0);
eq('CDI: compra na vespera soma', M.compareCdi([M.financeRow({ ...it2, since: compra('2026-11-09') }, f2)], f2).list[0].divs, 120);
console.log('proventos: ' + ok + ' certos, ' + bad + ' falhas'); process.exit(bad ? 1 : 0);
