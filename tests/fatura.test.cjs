// Importar fatura: cenarios conferidos a mao (dados ficticios). Rodar: npm test
Date.now = () => Date.parse('2026-12-01T15:00:00Z'); // dia fixo: 01/12/2026
const D = require('path').join(__dirname, '..', '.test-build', 'lib');
const F = require(D + '/fatura.js'), G = require(D + '/gastos.js');
let ok = 0, bad = 0, id = 0;
const eq = (n, a, b) => { const same = typeof b === 'number' ? Math.abs(a - b) < 0.006 : JSON.stringify(a) === JSON.stringify(b); if (same) ok++; else { bad++; console.log('FALHOU', n, '| veio', JSON.stringify(a), '| esperado', JSON.stringify(b)); } };
const newId = () => 'n' + (++id);
const card = { id: 'c', name: 'Cartao A', closeDay: 3, dueDay: 10 }; // compras de 03/11 a 02/12 caem na fatura de dezembro
const g = (d, desc, v, x = {}) => ({ id: 'g' + (++id), d, desc, v, tipo: 'gasto', cat: 'Compras', card: 'c', ...x });
const M = (items) => { const o = {}; for (const i of items) (o[i.d.slice(0, 7)] ??= { items: [] }).items.push(i); return o; };
const S = (x = {}) => ({ ...G.EMPTY_SETUP, cards: [card], ...x });
const L = (d, desc, amount) => ({ d, desc, amount, ext: '' });
const FM = '2026-12';
const arq = (raws) => F.linhasDe(raws);
const roda = (linhas, months, setup = S(), resp = {}, opt = {}) => {
  const c = opt.card ?? card, a = F.analisar(c, opt.fm ?? FM, linhas, months, setup);
  const r = F.aplicar(c, opt.fm ?? FM, a, resp, months, { novas: a.novas.map((n) => ({ nova: n, on: true, cat: n.cat })), newId, setup, ...opt });
  const c2 = r.subs ? { ...c, subs: r.subs } : c;
  return { a, r, c2, tot: F.totalNoSite(c2, opt.fm ?? FM, r.months), tot2: (fm) => F.totalNoSite(c2, fm, r.months) };
};

// ---- leitura
eq('parcela no fim', F.parcela('LOJA ROUPAS 03/10'), { desc: 'LOJA ROUPAS', parc: [3, 10] });
eq('parcela com nome', F.parcela('Loja - Parcela 3/10'), { desc: 'Loja', parc: [3, 10] });
eq('parcela 3 de 10', F.parcela('Loja 3 de 10'), { desc: 'Loja', parc: [3, 10] });
eq('PARC 03/10 no meio', F.parcela('LOJA PARC 03/10 SAO PAULO'), { desc: 'LOJA SAO PAULO', parc: [3, 10] });
eq('nao e parcela', [F.parcela('POSTO 24').parc, F.parcela('LOJA 10/03').parc, F.parcela('99 APP').parc], [undefined, undefined, undefined]);
eq('tipos', [['Pagamento recebido', true], ['Estorno Loja', true], ['IOF compra exterior', false], ['Anuidade', false], ['Mercado', false], ['Pagamento de conta Loja', false]].map(([d, e]) => F.tipoLinha(d, e)), ['pagamento', 'credito', 'encargo', 'encargo', 'compra', 'compra']);
eq('sinal trocado', [F.sinalTrocado([L('2026-11-10', 'A', 10), L('2026-11-11', 'B', 20), L('2026-11-12', 'Pagamento recebido', -30)]), F.sinalTrocado([L('2026-11-10', 'A', -10), L('2026-11-11', 'B', -20), L('2026-11-12', 'Pagamento recebido', 30)])], [true, false]);
const linhas = arq([L('2026-11-28', 'SUPERMERCADO BOM PRECO', -236.4), L('2026-11-25', 'Estorno loja online', 44.5), L('2026-11-10', 'Anuidade', -22), L('2026-11-12', 'Pagamento recebido', 980)]);
eq('prova', [F.prova(linhas, 213.9).ok, F.prova(linhas, 214).dif, F.prova(linhas, null).ok], [true, 0.1, false]);
eq('mes da fatura', [F.mesFatura(card, { linhas, venc: '2026-12-10' }), F.mesFatura(card, { linhas, venc: null })], [FM, FM]);

// ---- fatura simples: total do site = total do banco
{ const x = roda(linhas, {}); eq('simples', [x.tot, x.r.novas, x.a.pagamentos.length], [213.9, 3, 1]);
  eq('encargo', x.r.months['2026-11'].items.find((i) => i.desc === 'Anuidade').cat, 'Impostos e tarifas');
  eq('estorno e credito', x.r.months['2026-11'].items.find((i) => i.desc.startsWith('Estorno')).tipo, 'receita');
  const de = F.analisar(card, FM, linhas, x.r.months, S()); eq('reimportar nao duplica', [de.novas.length, de.perguntas.length, de.ja.length], [0, 0, 3]);
  const vol = F.desfazer(x.r.desfazer, x.r.months); eq('desfazer', vol['2026-11'].items.length, 0); }
// ---- duas compras iguais no mesmo dia
{ const l = arq([L('2026-11-20', 'PADARIA', -10), L('2026-11-20', 'PADARIA', -10)]); const x = roda(l, {}); eq('iguais', [x.tot, x.r.novas], [20, 2]); eq('iguais de novo', F.analisar(card, FM, l, x.r.months, S()).ja.length, 2); }

// ---- parcela 3/10 com a data da compra original: cai na fatura do arquivo e some da previsao
{ const l = arq([L('2026-09-14', 'LOJA ROUPAS 03/10', -140)]);
  eq('onde', F.onde(card, FM, l[0]), { d: '2026-11-14' });
  const x = roda(l, {}); eq('parcela na fatura certa', [x.tot, x.tot2('2026-11'), x.tot2('2027-01'), x.tot2('2027-07'), x.tot2('2027-08')], [140, 0, 140, 140, 0]);
  // mes seguinte: o banco traz a 4/10 e ela nao soma com a prevista
  const l2 = arq([L('2026-09-14', 'LOJA ROUPAS 04/10', -140)]); const y = roda(l2, x.r.months, S(), {}, { fm: '2027-01' });
  eq('parcela seguinte sozinha', [y.a.perguntas.length, y.a.novas[0].auto !== undefined, y.tot, y.tot2('2027-02')], [0, true, 140, 140]); }
// banco que mostra a data da parcela (nao a da compra)
eq('data ja da parcela', F.onde(card, FM, { d: '2026-11-14', desc: 'x', v: 1, tipo: 'compra', parc: [3, 10], n: 0 }), { d: '2026-11-14' });
// compra no dia do fechamento que o banco jogou em outra fatura
eq('fat guardada', F.onde(card, FM, { d: '2026-12-03', desc: 'x', v: 1, tipo: 'compra', n: 0 }), { d: '2026-12-03', fat: FM });
{ const x = roda(arq([L('2026-12-03', 'LOJA X', -50)]), {}); eq('fat conta na fatura do banco', [x.tot, x.tot2('2027-01')], [50, 0]); }
// virada de ano
{ const x = roda(arq([L('2026-11-20', 'CURSO 02/03', -90)]), {}, S(), {}, { fm: '2027-01' }); eq('virada de ano', [x.tot, x.tot2('2027-02')], [90, 90]); }

// ---- ja lancado a mao
{ const m = M([g('2026-11-22', 'Restaurante', 86.5, { cat: 'Alimentacao' })]); const l = arq([L('2026-11-22', 'REST SABOR DA VILA', -86.5)]);
  const x = roda(l, m); eq('mesma', [x.a.perguntas.map((p) => p.kind), x.tot, x.r.ligadas, x.r.novas], [['mesma'], 86.5, 1, 0]);
  eq('mantem nome e categoria', [x.r.months['2026-11'].items[0].desc, x.r.months['2026-11'].items[0].cat], ['Restaurante', 'Alimentacao']);
  eq('sao duas', roda(l, m, S(), { [x.a.perguntas[0].id]: 'outra' }).tot, 173);
  eq('desfazer volta igual', F.desfazer(x.r.desfazer, x.r.months), m);
  const d = roda(arq([L('2026-11-22', 'RESTAURANTE VILA', -88)]), m); const pid = d.a.perguntas[0].id;
  eq('valor diferente', [d.a.perguntas[0].difValor, d.tot, roda(arq([L('2026-11-22', 'RESTAURANTE VILA', -88)]), m, S(), { [pid]: 'meu' }).tot], [true, 88, 86.5]);
  const k = roda(arq([L('2026-11-05', 'FARMACIA', -86.5)]), m); eq('mesmo valor, longe e outro nome: nao e a mesma', [k.a.perguntas.map((p) => p.kind), k.a.novas.length], [['ausente'], 1]); }
// lancada numa fatura e cobrada em outra
{ const m = M([g('2026-12-03', 'Cinema', 58)]); const x = roda(arq([L('2026-12-02', 'CINEMA CENTER', -58)]), m); eq('muda de fatura', [x.a.perguntas[0].kind, x.tot, x.tot2('2027-01')], ['mesma', 58, 0]); }
// parcelas lancadas a mao (todas de uma vez)
{ const m = M([1, 2, 3].map((k) => g(`2026-${String(8 + k).padStart(2, '0')}-14`, 'Loja de roupas', 140, { parc: [k, 3] })));
  const x = roda(arq([L('2026-09-14', 'LJ RPS 03/03', -140)]), m); eq('parcela lancada', [x.a.perguntas.map((p) => p.kind), x.tot], [['mesma'], 140]); }
// parcela prevista por uma lancada a mao
{ const m = M([g('2026-10-14', 'Geladeira', 300, { parc: [1, 10], cat: 'Moradia' })]); const x = roda(arq([L('2026-10-14', 'MAGAZINE 02/10', -300)]), m);
  eq('parcela prevista', [x.a.perguntas.map((p) => p.kind), x.tot, x.tot2('2027-01'), x.tot2('2027-08')], [['parcela'], 300, 300, 300]);
  eq('continua com o nome', x.r.months['2026-11'].items[0].desc, 'Geladeira'); }

// ---- assinaturas
const comSub = { ...card, subs: [{ id: 's', desc: 'Streaming', v: 29.9, cat: 'Assinaturas', day: 5, start: '2026-06' }] };
{ const st = S({ cards: [comSub] }); const l = arq([L('2026-11-05', 'STREAMING MENSAL', -29.9)]); const x = roda(l, {}, st, {}, { card: comSub });
  eq('assinatura conta uma vez', [x.a.perguntas.map((p) => p.kind), x.tot, x.r.novas], [['assinatura'], 29.9, 0]);
  const l2 = arq([L('2026-11-05', 'STREAMING MENSAL', -34.9)]);
  const v = (r, t) => { const y = roda(l2, {}, st, { 'sub:s': r }, { card: comSub }); return [y.tot, G.subValue(y.r.subs[0], '2026-10'), G.subValue(y.r.subs[0], '2026-11'), G.subValue(y.r.subs[0], '2026-12')]; };
  eq('daqui em diante', v('novo'), [34.9, 29.9, 34.9, 34.9]); eq('so este mes', v('sim'), [34.9, 29.9, 34.9, 29.9]);
  eq('e outra', roda(l, {}, st, { 'sub:s': 'outra' }, { card: comSub }).tot, 59.8);
  const n = roda(arq([L('2026-11-20', 'MERCADO', -10)]), {}, st, {}, { card: comSub }); eq('assinatura nao cobrada', [n.a.perguntas.map((p) => p.kind), n.tot, n.r.subs[0].skip], [['subAusente'], 10, ['2026-11']]);
  eq('cancelada', roda(arq([L('2026-11-20', 'MERCADO', -10)]), {}, st, { 'subaus:s': 'cancelar' }, { card: comSub }).r.subs[0].end, '2026-10');
  eq('manter', roda(arq([L('2026-11-20', 'MERCADO', -10)]), {}, st, { 'subaus:s': 'manter' }, { card: comSub }).tot, 39.9); }

// ---- nao veio na fatura
{ const m = M([g('2026-11-29', 'Cinema', 58)]); const l = arq([L('2026-11-20', 'MERCADO', -10)]); const t = (r) => { const x = roda(l, m, S(), r ? { [Object.values(m)[0].items[0].id]: r, ['aus:' + m['2026-11'].items[0].id]: r } : {}); return [x.tot, x.tot2('2027-01')]; };
  eq('proxima', t(), [10, 58]); eq('manter', t('manter'), [68, 0]); eq('apagar', t('apagar'), [10, 0]);
  const x = roda(l, m); eq('desfazer proxima', F.desfazer(x.r.desfazer, x.r.months)['2026-11'].items, m['2026-11'].items); }

// ---- arquivo parcial ou de outro cartao: nada do que estava lancado e mexido pela sugestao
{ const its = ['AAA', 'BBB', 'CCC', 'DDD'].map((n, k) => g('2026-11-1' + k, n + ' LOJA', 10 * (k + 1))); const m = M(its); const c = { ...card, subs: [{ id: 's', desc: 'Streaming', v: 5, cat: 'Assinaturas', day: 5, start: '2026-06' }] }; const st = S({ cards: [c] });
  const x = roda(arq([L('2026-11-20', 'MERCADO', -7)]), m, st, {}, { card: c });
  eq('parcial mantem', [x.a.parcial, x.tot, x.r.desfazer.prev.length, x.r.subs === undefined], [true, 112, 0, true]);
  const y = roda(arq([...its.slice(0, 3).map((i) => L(i.d, i.desc, -i.v)), L('2026-11-05', 'STREAMING', -5)]), m, st, {}, { card: c });
  eq('so uma ausente: continua proxima', [y.a.parcial, y.tot, y.tot2('2027-01')], [false, 65, 40]); }

// ---- lembrete de fatura fechada (hoje 01/12; fecha dia 28, vence 10)
{ const c = { ...card, closeDay: 28 }; const m = M([g('2026-11-20', 'x', 50)]); const q = (st, hoje = '2026-12-01', v) => F.fechadasSemImportar(st, m, hoje, v).map((x) => [x.fm, x.v, x.due]);
  eq('lembra', q(S({ cards: [c] })), [['2026-12', 50, '2026-12-10']]);
  eq('ja importada', q(S({ cards: [c], fatImports: { c: { at: 1, fm: '2026-12', add: [], prev: [] } } })), []);
  eq('ja conferi', q(S({ cards: [c] }), '2026-12-01', ['fat:c:2026-12']), []);
  eq('passou muito', [q(S({ cards: [c] }), '2026-12-15').length, q(S({ cards: [c] }), '2026-12-16').length], [1, 0]);
  eq('ainda aberta', q(S()), []); eq('cartao parado', F.fechadasSemImportar(S({ cards: [c] }), {}, '2026-12-01'), []); }

// ---- parcial e depois fechada
{ const p1 = arq([L('2026-11-10', 'A LOJA', -10), L('2026-11-12', 'B LOJA', -20)]); const x = roda(p1, {});
  const p2 = arq([L('2026-11-10', 'A LOJA', -10), L('2026-11-12', 'B LOJA', -20), L('2026-11-30', 'C LOJA', -30)]); const y = roda(p2, x.r.months);
  eq('parcial + fechada', [y.a.ja.length, y.a.novas.length, y.a.perguntas.length, y.tot], [2, 1, 0, 60]); }
// ---- ajuste e pagamento
{ const x = roda(arq([L('2026-11-10', 'A LOJA', -10)]), {}, S(), {}, { ajuste: 5.5 }); eq('ajuste', x.tot, 15.5);
  const y = roda(arq([L('2026-11-10', 'A LOJA', -10)]), {}, S(), {}, { ajuste: -2 }); eq('ajuste para menos', y.tot, 8); }
// ---- fechamento cadastrado errado
{ const l = arq(['05', '10', '20', '26', '28', '29'].map((d) => L('2026-11-' + d, 'x' + d, -1)));
  eq('sugere fechamento', [F.fechamentoErrado({ ...card, closeDay: 25 }, FM, l), F.fechamentoErrado(card, FM, l)], [30, null]);
  // sem fat, as faturas continuam iguais
  const it = [g('2026-11-02', 'a', 5), g('2026-11-03', 'b', 7), g('2026-12-02', 'c', 11), g('2026-12-03', 'd', 13)]; eq('sem fat nada muda', it.map((x) => G.fatOf(card, x)), it.map((x) => G.faturaMonth(card, x.d))); }

// ---- fatura inteira do exemplo aprovado
{ const c = { ...card, subs: [{ id: 's', desc: 'Streaming', v: 29.9, cat: 'Assinaturas', day: 5, start: '2026-06' }] };
  const m = M([g('2026-11-22', 'Restaurante', 86.5), ...[1, 2, 3].map((k) => g(`2026-${String(8 + k).padStart(2, '0')}-14`, 'Loja de roupas', 140, { parc: [k, 3] })), g('2026-11-29', 'Cinema', 58)]);
  const l = arq([['2026-11-28', 'SUPERMERCADO BOM PRECO', -236.4], ['2026-11-26', 'POSTO AVENIDA', -180], ['2026-11-25', 'ESTORNO LOJA ONLINE', 44.5], ['2026-11-24', 'FARMACIA CENTRAL', -64.9], ['2026-11-22', 'REST SABOR DA VILA', -86.5],
    ['2026-11-20', 'APP DE TRANSPORTE', -23.8], ['2026-11-18', 'PADARIA', -18.5], ['2026-11-16', 'LIVRARIA', -72], ['2026-09-14', 'LOJA ROUPAS 03/03', -140], ['2026-10-12', 'ELETRONICOS 02/06', -310], ['2026-11-10', 'ANUIDADE', -22], ['2026-11-05', 'STREAMING MENSAL', -34.9], ['2026-11-12', 'PAGAMENTO RECEBIDO', 980]].map((x) => L(...x)));
  eq('prova do exemplo', F.prova(l, 1144.5).ok, true);
  const x = roda(l, m, S({ cards: [c] }), {}, { card: c });
  eq('exemplo', [x.a.perguntas.map((p) => p.kind).sort(), x.r.novas, x.r.ligadas, x.tot], [['assinatura', 'ausente', 'mesma', 'mesma'], 9, 3, 1144.5]); }

// ---- formatos (modelos ficticios): todos viram a mesma lista
{ const ler = (t) => { const ofx = /<OFX>/.test(t); const r = ofx ? { rows: G.parseOFX(t) } : G.parseCSV(t); if (r.error) return r.error; const tr = F.sinalTrocado(r.rows); return F.linhasDe(tr ? r.rows.map((x) => ({ ...x, amount: -x.amount })) : r.rows); };
  const alvo = [['2026-11-20', 'MERCADO BOM', 100.5, 'compra', null], ['2026-09-14', 'LOJA ROUPAS', 140, 'compra', [3, 10]], ['2026-11-25', 'ESTORNO LOJA', 44.5, 'credito', null], ['2026-11-12', 'PAGAMENTO RECEBIDO', 980, 'pagamento', null]];
  const limpa = (l) => (Array.isArray(l) ? l.map((x) => [x.d, x.desc, x.v, x.tipo, x.parc ?? null]) : l);
  const cs = {
    'titulo e valor positivo': 'date,title,amount\n2026-11-20,MERCADO BOM,100.50\n2026-09-14,LOJA ROUPAS - Parcela 3/10,140.00\n2026-11-25,ESTORNO LOJA,-44.50\n2026-11-12,PAGAMENTO RECEBIDO,-980.00\n',
    'ponto e virgula e real': 'Data;Lançamento;Valor\n20/11/2026;MERCADO BOM;R$ 100,50\n14/09/2026;LOJA ROUPAS 03/10;R$ 140,00\n25/11/2026;ESTORNO LOJA;-R$ 44,50\n12/11/2026;PAGAMENTO RECEBIDO;-R$ 980,00\n',
    'valor negativo': 'Data;Descrição;Valor\n20/11/2026;MERCADO BOM;-100,50\n14/09/2026;LOJA ROUPAS 03/10;-140,00\n25/11/2026;ESTORNO LOJA;44,50\n12/11/2026;PAGAMENTO RECEBIDO;980,00\n',
    'parcela em coluna e dolar': 'Data de Compra;Nome no Cartão;Final do Cartão;Categoria;Descrição;Parcela;Valor (em US$);Cotação (em R$);Valor (em R$)\n20/11/2026;FULANO;1234;Mercado;MERCADO BOM;Única;0;0;100,50\n14/09/2026;FULANO;1234;Roupas;LOJA ROUPAS;3/10;0;0;140,00\n25/11/2026;FULANO;1234;Roupas;ESTORNO LOJA;Única;0;0;-44,50\n12/11/2026;FULANO;1234;-;PAGAMENTO RECEBIDO;Única;0;0;-980,00\n',
    'sem cabecalho': '20/11/2026;MERCADO BOM;100,50\n14/09/2026;LOJA ROUPAS 03/10;140,00\n25/11/2026;ESTORNO LOJA;-44,50\n12/11/2026;PAGAMENTO RECEBIDO;-980,00\n',
    'ofx': '<OFX><CREDITCARDMSGSRSV1>' + [['20261120', '-100.50', 'MERCADO BOM'], ['20260914', '-140.00', 'LOJA ROUPAS 03/10'], ['20261125', '44.50', 'ESTORNO LOJA'], ['20261112', '980.00', 'PAGAMENTO RECEBIDO']].map(([d, v, m], i) => `<STMTTRN><TRNTYPE>X<DTPOSTED>${d}<TRNAMT>${v}<FITID>${i}<MEMO>${m}\n</STMTTRN>`).join('') + '</OFX>',
  };
  for (const [n, t] of Object.entries(cs)) eq('formato: ' + n, limpa(ler(t)), alvo); }

// ---- texto e PDF (modelos ficticios)
{ const T = require(D + '/faturaTexto.js');
  const r = (t) => { const f = T.lerTexto(t.trim().split('\n')); return { f, l: f.linhas.map((x) => [x.d, x.desc, x.v, x.tipo, x.parc ?? null]), ok: F.prova(f.linhas, f.total).ok }; };
  // A: data curta, valor no fim, pagamento negativo, proximas faturas no fim
  const a = r(`
BANCO MODELO S.A.
Vencimento 10/12/2026
Total desta fatura R$ 1.196,00
Pagamento mínimo R$ 120,00
Limite total R$ 5.000,00
Pagamentos e créditos
12/11 PAGAMENTO RECEBIDO -980,00
25/11 ESTORNO LOJA -44,50
Lançamentos: compras e saques
20/11 MERCADO BOM 1.100,50
14/09 LOJA ROUPAS 03/10 140,00
Subtotal 1.240,50
Compras parceladas - próximas faturas
14/09 LOJA ROUPAS 04/10 140,00
14/09 LOJA ROUPAS 05/10 140,00
Opções de parcelamento
10/12 12x de 120,00
`);
  eq('texto A', [a.l, a.f.total, a.f.venc, a.ok], [[['2026-11-12', 'PAGAMENTO RECEBIDO', 980, 'pagamento', null], ['2026-11-25', 'ESTORNO LOJA', 44.5, 'credito', null], ['2026-11-20', 'MERCADO BOM', 1100.5, 'compra', null], ['2026-09-14', 'LOJA ROUPAS', 140, 'compra', [3, 10]]], 1196, '2026-12-10', true]);
  // B: "20 NOV", valor com R$ e sinal, total na linha de baixo, virada de ano
  const b = r(`
Olá, esta é a sua fatura de janeiro, no valor de
R$ 190,40
Data de vencimento: 08 JAN 2027
TRANSAÇÕES DE 02 DEZ A 01 JAN
28 DEZ Padaria Pão Quente R$ 18,40
02 DEZ Livraria - Parcela 2/3 R$ 72,00
15 DEZ App de transporte R$ 100,00
10 DEZ Pagamento em 10 DEZ −R$ 300,00
`);
  eq('texto B', [b.l.map((x) => [x[0], x[2], x[3], x[4]]), b.f.total, b.f.venc, b.ok], [[['2026-12-28', 18.4, 'compra', null], ['2026-12-02', 72, 'compra', [2, 3]], ['2026-12-15', 100, 'compra', null], ['2026-12-10', 300, 'pagamento', null]], 190.4, '2027-01-08', true]);
  // C: agrupada por dia, data sozinha
  const c = r(`
Vence em 05/12/2026
Total a pagar
R$ 77,30
Movimentações
20 de novembro de 2026
Farmácia Central R$ 64,90
Padaria R$ 2,40
21 de novembro de 2026
Café R$ 10,00
Limite disponível
R$ 4.000,00
`);
  eq('texto C', [c.l.map((x) => [x[0], x[1], x[2]]), c.ok], [[['2026-11-20', 'Farmácia Central', 64.9], ['2026-11-20', 'Padaria', 2.4], ['2026-11-21', 'Café', 10]], true]);
  // D: data com ano, duas datas, dolar e real, C/D no fim, iof
  const d = r(`
Vencimento: 15/12/2026   Valor da fatura: R$ 265,12
Despesas no exterior
18/11/2026 19/11/2026 SOFTWARE INC US$ 20,00 R$ 110,00 D
18/11/2026 19/11/2026 IOF COMPRA EXTERIOR 5,12 D
Despesas no Brasil
05/11/2026 06/11/2026 POSTO AVENIDA 180,00 D
07/11/2026 07/11/2026 ESTORNO POSTO 30,00 C
`);
  eq('texto D', [d.l.map((x) => [x[0], x[1], x[2], x[3]]), d.ok], [[['2026-11-18', 'SOFTWARE INC', 110, 'compra'], ['2026-11-18', 'IOF COMPRA EXTERIOR', 5.12, 'encargo'], ['2026-11-05', 'POSTO AVENIDA', 180, 'compra'], ['2026-11-07', 'ESTORNO POSTO', 30, 'credito']], true]);
  // E: descricao em duas linhas e valor embaixo
  const e = r(`
Vencimento 10/12/2026
Total da fatura R$ 95,00
Lançamentos
20/11 LOJA DE NOME
MUITO COMPRIDO 45,00
21/11 OUTRA LOJA
R$ 50,00
`);
  eq('texto E', [e.l.map((x) => [x[1], x[2]]), e.ok], [[['LOJA DE NOME MUITO COMPRIDO', 45], ['OUTRA LOJA', 50]], true]);
  // F: valor ilegivel vira duvida e a soma nao bate (nunca grava calado)
  const f = r(`
Vencimento 10/12/2026
Total desta fatura R$ 172,00
Lançamentos
16/11 LIVRARIA DO CENTRO 72,0O
20/11 MERCADO 100,00
`);
  eq('texto F', [f.l.length, f.f.duvidas, f.ok, F.prova(f.f.linhas, f.f.total).dif], [1, ['16/11 LIVRARIA DO CENTRO 72,0O'], false, 72]);
  // parcela longa: o ano certo
  const g2 = r(`
Vencimento 10/12/2026
Total desta fatura R$ 50,00
Lançamentos
14/01 GELADEIRA 23/24 50,00
`);
  eq('ano da parcela longa', [g2.l[0][0], F.onde(card, FM, g2.f.linhas[0])], ['2025-01-14', { d: '2026-11-14' }]);
  // duas colunas na mesma pagina
  const w = []; const lin = (x, y, t) => { let cx = x; for (const s of t.split(' ')) { w.push({ p: 1, x: cx, y, w: s.length * 4, h: 8, s }); cx += s.length * 4 + 4; } };
  lin(40, 20, 'Vencimento 10/12/2026 Total desta fatura R$ 210,00'); lin(40, 40, 'Lançamentos');
  [['05/11 AAA LOJA 10,00', '20/11 DDD LOJA 40,00'], ['06/11 BBB LOJA 20,00', '21/11 EEE LOJA 50,00'], ['07/11 CCC LOJA 30,00', '22/11 FFF LOJA 60,00']].forEach(([x, y], i) => { lin(40, 60 + i * 14, x); lin(320, 60 + i * 14, y); });
  const z = T.lerTexto(T.linhasDoPdf(w)); eq('duas colunas', [z.linhas.map((x) => x.v), F.prova(z.linhas, z.total).ok], [[10, 20, 30, 40, 50, 60], true]);
  // relato sem dados
  const rel = T.relato(['20/11 MERCADO BOM 1.100,50', 'Total desta fatura R$ 1.196,00', 'FULANO DE TAL 123.456.789-00'], a.f);
  eq('relato nao tem dados', [/MERCADO|FULANO|1\.100|123|20\/11/.test(rel), /Total desta fatura R\$ 9\.999,99/.test(rel)], [false, true]); }

console.log('fatura: ' + ok + ' certos, ' + bad + ' falhas'); process.exit(bad ? 1 : 0);
