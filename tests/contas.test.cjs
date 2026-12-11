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

// ---- faturas do cartao no "a pagar" do mes
{
  const c = { id: 'pp', name: 'PicPay', closeDay: 3, dueDay: 10 }, c2 = { id: 'mp', name: 'Mercado Pago', closeDay: 28, dueDay: 7 };
  const s3 = { ...G.EMPTY_SETUP, cards: [c, c2] };
  const compra = (id, d, v, card = 'pp') => ({ id, d, desc: 'Loja ' + id, v, tipo: 'gasto', cat: 'Compras', card });
  const mm = M([compra('a', '2026-11-10', 821.15), compra('b', '2026-12-05', 300), compra('c', '2026-12-10', 200, 'mp')]);
  const hoje = '2026-12-11';
  const f = G.faturasDoMes('2026-12', mm, s3, hoje);
  eq('fatura vencida no mes entra', f.map((x) => [x.name, x.due, x.rest, x.status]), [['PicPay', '2026-12-10', 821.15, 'vencida']]);
  eq('fatura que vence no mes seguinte fica para ele', G.faturasDoMes('2027-01', mm, s3, hoje).map((x) => [x.name, x.due, x.rest]), [['Mercado Pago', '2027-01-07', 200], ['PicPay', '2027-01-10', 300]]);
  const pago = M([compra('a', '2026-11-10', 821.15), { id: 'p', d: '2026-12-10', desc: 'Pagamento fatura', v: 821.15, tipo: 'neutro', cat: 'Fatura do cartao', payCard: 'pp', io: 'out' }]);
  eq('fatura paga sai', G.faturasDoMes('2026-12', pago, s3, hoje).length, 0);
  const meio = M([compra('a', '2026-11-10', 821.15), { id: 'p', d: '2026-12-10', desc: 'Pagamento fatura', v: 500, tipo: 'neutro', cat: 'Fatura do cartao', payCard: 'pp', io: 'out' }]);
  eq('fatura paga em parte: so o resto', G.faturasDoMes('2026-12', meio, s3, hoje).map((x) => x.rest), [321.15]);
  const velha = M([compra('v', '2026-10-10', 90)]);
  eq('atrasada de outro mes aparece no mes atual', [G.faturasDoMes('2026-12', velha, s3, hoje).map((x) => x.due), G.faturasDoMes('2027-01', velha, s3, hoje).length], [['2026-11-10'], 0]);
}
console.log('contas: ' + ok + ' certos, ' + bad + ' falhas'); process.exit(bad ? 1 : 0);
