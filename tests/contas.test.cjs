// Contas do mes pagas em outro mes (atrasada ou adiantada). Rodar: npm test
Date.now = () => Date.parse('2026-12-01T15:00:00Z');
const G = require(require('path').join(__dirname, '..', '.test-build', 'lib', 'gastos.js'));
let ok = 0, bad = 0;
const eq = (n, a, b) => { if (JSON.stringify(a) === JSON.stringify(b)) ok++; else { bad++; console.log('FALHOU', n, '| veio', JSON.stringify(a), '| esperado', JSON.stringify(b)); } };
const f = { id: 'acad', desc: 'Academia', v: 120, cat: 'Saude', dia: 20 };
const setup = { ...G.EMPTY_SETUP, fixos: [f] };
const pg = (id, d, x = {}) => ({ id, d, desc: 'Academia', v: 120, tipo: 'gasto', cat: 'Saude', src: 'fixo', ref: 'acad', ...x });
const M = (items) => { const o = {}; for (const i of items) (o[i.d.slice(0, 7)] ??= { items: [] }).items.push(i); return o; };
const pago = (months, m) => G.monthBills(m, months[m]?.items ?? [], setup, months)[0].paid?.id ?? null;

// o caso do relato: conta de novembro paga em 01/12
const a = M([pg('p1', '2026-12-01', { fm: '2026-11' })]);
eq('atrasada conta em novembro', [pago(a, '2026-11'), pago(a, '2026-12')], ['p1', null]);
eq('dezembro continua a pagar', G.pendingFor('2026-12', a['2026-12'].items, setup, a).map((b) => b.ref), ['acad']);
// como ficava antes (sem fm): paga dezembro e deixa novembro em aberto
const b = M([pg('p1', '2026-12-01')]);
eq('sem marcacao: e de dezembro', [pago(b, '2026-11'), pago(b, '2026-12')], [null, 'p1']);
// as duas pagas
const c = M([pg('p1', '2026-12-01', { fm: '2026-11' }), pg('p2', '2026-12-18')]);
eq('as duas pagas em dezembro', [pago(c, '2026-11'), pago(c, '2026-12')], ['p1', 'p2']);
// adiantada: dezembro pago em 28/11
const d = M([pg('p1', '2026-11-20'), pg('p2', '2026-11-28', { fm: '2026-12' })]);
eq('adiantada', [pago(d, '2026-11'), pago(d, '2026-12')], ['p1', 'p2']);
// valor que varia: a media usa o mes da conta
const fv = { ...f, varia: true };
const e = M([pg('a', '2026-09-20', { v: 100 }), pg('b', '2026-11-02', { v: 140, fm: '2026-10' }), pg('c', '2026-11-20', { v: 120 })]);
eq('historico pelo mes da conta', G.fixoHistory(fv, '2026-12', e).map((x) => [x.m, x.v]), [['2026-11', 120], ['2026-10', 140], ['2026-09', 100]]);
// parcela de emprestimo paga atrasada
const loan = { id: 'l', name: 'Emprestimo', parcela: 300, n: 10, first: '2026-06', dueDay: 15, paidBefore: 0 };
const s2 = { ...G.EMPTY_SETUP, loans: [loan] };
const f2 = M([{ id: 'x', d: '2026-12-02', desc: 'Emprestimo', v: 300, tipo: 'gasto', cat: 'Emprestimos', src: 'emprestimo', ref: 'l', parc: [6, 10], fm: '2026-11' }]);
eq('parcela atrasada', [G.monthBills('2026-11', [], s2, f2)[0].paid?.id ?? null, G.monthBills('2026-12', f2['2026-12'].items, s2, f2)[0].paid?.id ?? null], ['x', null]);
// longe demais (mais de 3 meses) nao entra
eq('fora da janela', G.itemsDaConta('2026-05', [], M([pg('z', '2026-12-01', { fm: '2026-05' })])).length, 0);
console.log('contas: ' + ok + ' certos, ' + bad + ' falhas'); process.exit(bad ? 1 : 0);
