// Minha renda e concentracao: cenarios conferidos a mao (dados ficticios). Rodar: npm test
const NOW = Date.parse('2026-12-01T15:00:00Z'); Date.now = () => NOW;
const D = require('path').join(__dirname, '..', '.test-build', 'lib');
const R = require(D + '/renda.js'), M = require(D + '/financeMath.js');
let ok = 0, bad = 0;
const eq = (n, a, b) => { const same = typeof b === 'number' && typeof a === 'number' ? Math.abs(a - b) < 1e-4 : JSON.stringify(a) === JSON.stringify(b); if (same) ok++; else { bad++; console.log('FALHOU', n, '| veio', JSON.stringify(a), '| esperado', JSON.stringify(b)); } };
const ex = (d, v) => ({ t: Date.parse(d + 'T13:00:00Z'), v });
const em = (d) => Date.parse(d + 'T12:00:00-03:00');
const cot = (price, type, divs) => ({ name: 'Nome', price, change: null, type, at: NOW, divs });
const fin = (quotes) => ({ at: NOW, usdbrl: null, cdi: { d: [], v: [] }, ipca12m: null, ipcaRef: null, tesouro: null, errors: [], quotes });
let id = 0; const it = (tk, qty, x = {}) => ({ id: 'i' + (++id), kind: 'acao', name: tk, ticker: tk, qty, ...x });
const pv = (d, v, t = 'dividendo') => ({ k: 'k' + (++id), d, t, v });
const roda = (items, f, doc, gasto = null) => R.minhaRenda(items.map((i) => M.financeRow(i, f)), f, doc, gasto);
const F = fin({ AAAA3: cot(20, 'acao', [ex('2026-03-10', 1), ex('2026-09-10', 1)]), AAAA4: cot(18, 'acao', [ex('2026-03-10', 1)]), FFFF11: cot(100, 'fii', [ex('2026-10-30', 1), ex('2026-11-30', 1)]), BBBB34: cot(50, 'acao', []) });
const l = (r, tk) => r.linhas.find((x) => x.tk === tk);

// ---- fonte de cada papel
const a = roda([it('AAAA3', 100, { avg: 10, since: em('2026-06-01') }), it('FFFF11', 10, { avg: 90 })], F, null, 1000);
eq('estimado so depois da compra', [l(a, 'AAAA3').fonte, l(a, 'AAAA3').total, l(a, 'AAAA3').pgtos], ['estimado', 100, [{ d: '2026-09-10', v: 100 }]]);
eq('sem data da compra nao vira zero calado', [l(a, 'FFFF11').fonte, a.semData.map((x) => x.tk)], ['semdata', ['FFFF11']]);
eq('total e cobertura', [a.total, a.porMes, Math.round(a.cobre * 1e4) / 1e4], [100, 8.33, 0.0083]);
eq('rendimento ignora quem nao tem renda conhecida', [a.sobreCusto.base, a.sobreCusto.pct, a.sobrePreco.base], [1000, 0.1, 2000]);
eq('novo na carteira', [l(a, 'AAAA3').novo, a.novos], [true, true]);
eq('soma dos meses = total', a.meses.reduce((s, m) => s + m.v, 0), a.total);
eq('sem provento nenhum: a data nao importa', roda([it('BBBB34', 5)], F, null).linhas[0].fonte, 'estimado');
eq('sem cotacao e sem extrato', roda([it('ZZZZ3', 5, { since: em('2020-01-01') })], F, null).linhas[0].fonte, 'semdata');

// ---- com extrato
const doc = { ops: { AAAA3: [{ k: 'o', d: '2025-01-10', t: 'compra', q: 100, v: 1000 }] }, prov: { AAAA3: [pv('2026-03-28', 95), pv('2026-09-28', 85, 'jcp'), pv('2025-03-28', 70), pv('2026-10-01', -5)], CCCC3: [pv('2026-02-01', 40)], DDDD3: [pv('2025-02-01', 40)], FFFF11: [pv('2026-11-14', 10, 'rendimento'), pv('2026-11-15', 30, 'amortizacao')] }, nomes: { CCCC3: 'VENDIDA SA' }, de: '2025-01-10', ate: '2026-11-15' };
const b = roda([it('AAAA3', 100, { avg: 10 }), it('FFFF11', 10, { avg: 90 })], F, doc, 2000);
eq('extrato vale mais que a estimativa, com estorno', [l(b, 'AAAA3').fonte, l(b, 'AAAA3').total, l(b, 'AAAA3').todos.length], ['extrato', 175, 4]);
eq('amortizacao fica fora da renda', [l(b, 'FFFF11').total, l(b, 'FFFF11').amort, b.amort], [10, 30, 30]);
eq('vendida entra no recebido, sem rendimento', [l(b, 'CCCC3').total, l(b, 'CCCC3').itens, l(b, 'CCCC3').nome], [40, [], 'VENDIDA SA']);
eq('vendida sem pagamento em 12 meses some', l(b, 'DDDD3'), undefined);
eq('total', [b.total, b.real, b.est], [225, 225, 0]);
eq('rendimento sem a vendida', [b.sobreCusto.base, Math.round(b.sobreCusto.pct * 1e4) / 1e4], [1900, 0.0974]);
eq('meses', b.meses.filter((m) => m.v !== 0).map((m) => [m.m, m.v]), [['2026-02', 40], ['2026-03', 95], ['2026-09', 85], ['2026-10', -5], ['2026-11', 10]]);
eq('papel novo fora do extrato: estimado', (() => { const r = roda([it('AAAA3', 100, { avg: 10 }), it('AAAA4', 10, { since: em('2026-01-01'), avg: 1 })], F, doc); return [l(r, 'AAAA4').fonte, r.real, r.est]; })(), ['estimado', 225, 10]);
eq('papel no extrato sem provento: zero de verdade', (() => { const r = roda([it('AAAA3', 1)], F, { ...doc, prov: {} }); return [r.linhas[0].fonte, r.total]; })(), ['extrato', 0]);
eq('em dia', [b.atraso, b.faltaInicio], [null, false]);
eq('extrato velho', roda([it('AAAA3', 1)], F, { ...doc, ate: '2026-10-01' }).atraso, 61);
eq('extrato comeca no meio dos 12 meses', [roda([it('AAAA3', 1)], F, { ...doc, de: '2026-05-01' }).faltaInicio, roda([it('AAAA3', 1, { since: em('2026-05-01') })], F, { ...doc, de: '2026-05-01', prov: { AAAA3: doc.prov.AAAA3 } }).faltaInicio], [true, false]);
eq('fora do patrimonio nao entra', roda([it('AAAA3', 1, { ignore: true })], F, doc).linhas.map((x) => x.tk).includes('AAAA3'), false);
eq('dois cadastros do mesmo papel somam', (() => { const r = roda([it('AAAA3', 10, { avg: 10, since: em('2026-01-01') }), it('AAAA3', 5, { avg: 10, since: em('2026-06-01') })], F, null); return [l(r, 'AAAA3').qty, l(r, 'AAAA3').total, l(r, 'AAAA3').custo]; })(), [15, 25, 150]);
eq('sem preco medio nao ha rendimento', roda([it('AAAA3', 10, { since: em('2026-01-01') })], F, null).sobreCusto, null);
eq('nada', (() => { const r = roda([], null, null); return [r.total, r.linhas, r.cobre, r.sobreCusto]; })(), [0, [], null, null]);

// ---- concentracao
const c = roda([it('AAAA3', 100, { since: em('2025-01-01') }), it('AAAA4', 100, { since: em('2025-01-01') }), it('FFFF11', 50, { since: em('2025-01-01') })], F, null);
eq('mesma empresa junta', R.concentracao(c.linhas, 'empresa').map((x) => [x.nome, x.v, x.p]), [['AAAA3 e AAAA4', 300, 0.75], ['FFFF11', 100, 0.25]]);
eq('por tipo', R.concentracao(c.linhas, 'tipo').map((x) => [x.nome, x.p]), [['Ações', 0.75], ['Fundos imobiliários', 0.25]]);
eq('sem renda', R.concentracao([], 'tipo'), []);
eq('tipo pelo codigo', [R.tipoPapel('ABCD34'), R.tipoPapel('ABCD11'), R.tipoPapel('ABCD4'), R.tipoPapel('ABCD39', { type: 'etf' })], ['bdr', 'outro', 'acao', 'etf']);
// ---- regua
const anosDe = (vs) => vs.map((v, k) => ex(`${2026 - k}-06-10`, v)).filter((x) => x.v > 0);
const rg = R.regua(anosDe([2.5, 1.9, 1.8, 2.1, 1.7]), 27.1, 0.08);
eq('regua: mediana de 5 anos', [rg.mediana, rg.teto, Math.round(rg.hoje * 1e4) / 1e4], [1.9, 23.75, 0.0701]);
eq('regua: um ano fora do padrao pesa pouco', R.regua(anosDe([9, 1.9, 1.8, 2.1, 1.7]), 27.1, 0.08).mediana, 1.9);
eq('regua: historico curto', [R.regua(anosDe([2, 2, 0, 0, 0]), 10, 0.08).teto, R.regua(anosDe([2, 2, 2, 0, 0]), 10, 0.08).mediana], [null, 2]);
eq('regua: sem preco', R.regua(anosDe([1, 1, 1, 1, 1]), null, 0.1).hoje, null);
// ---- imposto
const L = (tk, tipo, pgtos) => ({ tk, tipo, pgtos });
eq('maior mes por empresa, so dividendo de acao', R.maiorMes([L('AAAA3', 'acao', [{ d: '2026-03-10', v: 30000, t: 'dividendo' }, { d: '2026-03-20', v: 5000, t: 'jcp' }]), L('AAAA4', 'acao', [{ d: '2026-03-25', v: 21000 }]), L('FFFF11', 'fii', [{ d: '2026-03-10', v: 90000 }])]), { raiz: 'AAAA', mes: '2026-03', v: 51000, passou: true });
eq('abaixo do limite', R.maiorMes([L('AAAA3', 'acao', [{ d: '2026-03-10', v: 50000, t: 'dividendo' }])]).passou, false);
eq('sem dividendo', R.maiorMes([]), null);
console.log('renda: ' + ok + ' certos, ' + bad + ' falhas'); process.exit(bad ? 1 : 0);
