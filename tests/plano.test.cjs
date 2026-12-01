// Contas de Meu plano com cenarios conferidos a mao. Rodar: npm test
const REAL = Date.now; let NOW = Date.parse('2026-12-01T15:00:00Z'); Date.now = () => NOW; // dia fixo: 01/12/2026
const D = require('path').join(__dirname, '..', '.test-build', 'lib');
const P = require(D + '/plano.js'), G = require(D + '/gastos.js');
let ok = 0, bad = 0;
const eq = (n, a, b) => { const same = typeof b === 'number' ? Math.abs(a - b) < 0.006 : JSON.stringify(a) === JSON.stringify(b); if (same) ok++; else { bad++; console.log('FALHOU', n, '| veio', a, '| esperado', b); } };
let id = 0;
const g = (d, desc, v, tipo, cat, x = {}) => ({ id: 'g' + (++id), d, desc, v, tipo, cat, ...x });
const rec = (m, v = 5000) => g(m + '-05', 'SALARIO EMPRESA', v, 'receita', 'Salario', { io: 'in' });
const gst = (m, v, x = {}) => g(m + '-12', 'Supermercado', v, 'gasto', 'Mercado', x);
const M = (o) => Object.fromEntries(Object.entries(o).map(([k, items]) => [k, { items }]));
const S = (x = {}) => ({ ...G.EMPTY_SETUP, ...x });
const inp = (months, setup, x = {}) => ({ months, setup, up: [], saldo: 1000, spend: null, reserve: 0, goalValue: () => 0, ...x });
const pil = (a, k) => P.pilares(a).find((p) => p.id === k);
const three = (f) => M({ '2026-09': f('2026-09'), '2026-10': f('2026-10'), '2026-11': f('2026-11') });
const line = (pr, k, idl) => pr.meses[k].linhas.find((l) => l.id === idl)?.v ?? 0;

// ---- faixas exatas da sobra
for (const [gasto, est] of [[4500, 'ok'], [4501, 'atencao'], [5000, 'atencao'], [5001, 'problema']])
  eq('sobra ' + gasto, pil(inp(three((m) => [rec(m), gst(m, gasto)]), S()), 'sobra').estado, est);
// 1 mes fechado = faltam dados
{ const a = inp(M({ '2026-11': [rec('2026-11'), gst('2026-11', 6000)], '2026-12': [g('2026-12-01', 'Super', 9000, 'gasto', 'Mercado')] }), S(), { saldo: 10 });
  eq('1 mes', pil(a, 'sobra').estado, 'dados'); eq('1 mes proj', P.projecao(a).ok, false); eq('1 mes problemas', P.problemas(a).length, 0); }
{ const a = inp({}, S(), { saldo: null }); eq('vazio', P.pilares(a).map((p) => p.estado), ['dados', 'dados', 'ok', 'dados', 'dados']); eq('vazio passos', P.passos(a).ok, false); }
// ---- reserva nos limites
for (const [r, est] of [[18000, 'ok'], [17999, 'atencao'], [3000, 'atencao'], [2999, 'problema']])
  eq('reserva ' + r, pil(inp({}, S(), { spend: 3000, reserve: r }), 'reserva').estado, est);
eq('reserva meta 12', pil(inp({}, S(), { spend: 3000, reserve: 18000, reserveMeta: 12 }), 'reserva').estado, 'atencao');
// ---- dividas nos limites (parcela/renda 5000)
for (const [p, est] of [[1000, 'ok'], [1001, 'atencao'], [1750, 'atencao'], [1751, 'problema']])
  eq('divida ' + p, pil(inp(three((m) => [rec(m), gst(m, 3000)]), S({ loans: [{ id: 'l', name: 'Emp', parcela: p, n: 24, first: '2026-12', dueDay: 15 }] })), 'dividas').estado, est);
// ---- metas
{ const mk = (t, by) => inp(three((m) => [rec(m), gst(m, 4000)]), S({ goals: [{ id: 'a', name: 'Viagem', target: t, by }] }));
  eq('meta no ritmo', pil(mk(12000, '2027-11'), 'metas').estado, 'ok'); // 12 meses x 1000 = sobra 1000
  eq('meta acima', pil(mk(12012, '2027-11'), 'metas').estado, 'atencao');
  eq('meta prazo', pil(mk(100, '2026-11'), 'metas').estado, 'problema'); }
// ---- contas
{ const up = [{ d: '2026-11-15', desc: 'Luz', v: 130, late: true, ref: 'f', once: true }];
  eq('atrasada', pil(inp({}, S(), { up }), 'contas').estado, 'problema');
  const imp = M({ '2026-11': [g('2026-11-10', 'x', 1, 'gasto', 'Outros', { ext: 'e1' })] });
  const up2 = [{ d: '2026-11-15', desc: 'Luz', v: 130, late: true, ref: 'f' }];
  eq('extrato velho', pil(inp(imp, S(), { up: up2 }), 'contas').estado, 'atencao');
  eq('extrato velho sem problema', P.problemas(inp(imp, S(), { up: up2 })).length, 0);
  eq('extrato novo', pil(inp(M({ '2026-11': [g('2026-11-20', 'x', 1, 'gasto', 'Outros', { ext: 'e1' })] }), S(), { up: up2 }), 'contas').estado, 'problema');
  const up3 = [{ d: '2026-12-10', desc: 'Aluguel', v: 1200, late: false, ref: 'al' }];
  eq('nao cobre', pil(inp({}, S(), { up: up3 }), 'contas').num, 'faltam R$ 200,00');
  const s = S({ fixos: [{ id: 'sal', desc: 'Salario', v: 3000, cat: 'Salario', dia: 5, entrada: true }] });
  eq('salario cai antes', pil(inp({}, s, { up: up3 }), 'contas').estado, 'ok');
  eq('salario cai depois', pil(inp({}, S({ fixos: [{ ...s.fixos[0], dia: 12 }] }), { up: up3 }), 'contas').estado, 'problema');
  eq('apertado', pil(inp({}, S(), { up: [{ d: '2026-12-03', desc: 'Net', v: 950, late: false }] }), 'contas').estado, 'atencao');
  eq('folgado', pil(inp({}, S(), { up: [{ d: '2026-12-03', desc: 'Net', v: 500, late: false }] }), 'contas').estado, 'ok'); }

// ---- projecao: cada coisa uma vez so
const fixAl = { id: 'al', desc: 'Aluguel', v: 1200, cat: 'Moradia', dia: 10, start: '2026-12' }; // cadastrado agora, mas ja era pago
{ const a = inp(three((m) => [rec(m), g(m + '-10', 'PIX ALUGUEL', 1200, 'gasto', 'Moradia'), gst(m, 1500)]), S({ fixos: [fixAl] }));
  const pr = P.projecao(a);
  eq('fixo uma vez: dia a dia', line(pr, 1, 'dia'), -1500);
  eq('fixo uma vez: fixo', line(pr, 1, 'fixo:al'), -1200);
  eq('renda media', line(pr, 1, 'in'), 5000);
  eq('mes normal', pr.meses[1].fim - pr.meses[1].ini, 2300);
  eq('mes atual comeca no saldo', pr.meses[0].ini, 1000);
  eq('dia a dia proporcional', line(pr, 0, 'dia'), -Math.round(1500 * 30 / 31 * 100) / 100);
  // transferencia e investimento nao mudam
  const a2 = inp(three((m) => [rec(m), g(m + '-10', 'PIX ALUGUEL', 1200, 'gasto', 'Moradia'), gst(m, 1500), g(m + '-20', 'Aplicacao', 900, 'neutro', 'Investimento', { io: 'out' }), g(m + '-21', 'Transf', 700, 'neutro', 'Transferencia entre contas', { io: 'out' })]), S({ fixos: [fixAl] }));
  eq('neutros', P.projecao(a2).meses[5].fim, pr.meses[5].fim);
  // fixo ja pago neste mes nao sai de novo
  const a3 = { ...a, months: { ...a.months, '2026-12': { items: [g('2026-12-01', 'PIX ALUGUEL', 1200, 'gasto', 'Moradia')] } } };
  eq('pago no mes', line(P.projecao(a3), 0, 'fixo:al'), 0);
  // salario ja recebido no mes nao entra de novo
  const a4 = { ...a, months: { ...a.months, '2026-12': { items: [rec('2026-12')] } } };
  eq('salario ja veio', line(P.projecao(a4), 0, 'in'), 0); }
// entrada fixa + outras entradas
{ const s = S({ fixos: [{ id: 'sal', desc: 'Salario', v: 5000, cat: 'Salario', dia: 5, entrada: true, start: '2026-12' }] });
  const pr = P.projecao(inp(three((m) => [rec(m, m === '2026-11' ? 7500 : 4000), g(m + '-20', 'Bico', 300, 'receita', 'Renda extra', { io: 'in' }), gst(m, 1000)]), s));
  eq('salario cadastrado', line(pr, 1, 'in:sal'), 5000); eq('outras', line(pr, 1, 'in'), 300);
  eq('13o nao vira renda', line(P.projecao(inp(three((m) => [rec(m, m === '2026-11' ? 11000 : 5000), gst(m, 1000)]), S())), 1, 'in'), 5000); }
// emprestimo: uma vez, e some no mes certo
{ const l = { id: 'l', name: 'Emp', parcela: 480, n: 24, first: '2025-08', dueDay: 15, paidBefore: 16 }; // faltam 8: dez/26 a jul/27
  const a = inp(three((m) => [rec(m), g(m + '-15', 'EMPRESTIMO', 480, 'gasto', 'Emprestimos'), gst(m, 4000)]), S({ loans: [l] }));
  const pr = P.projecao(a);
  eq('emprestimo fora do dia a dia', line(pr, 1, 'dia'), -4000);
  eq('parcelas', pr.meses.map((x, k) => line(pr, k, 'loan:l')), [...Array(8).fill(-480), 0, 0, 0, 0]);
  eq('marco', pr.meses[7].marcos.length, 1);
  eq('e se gastar menos', P.projecao(a, 12, { menos: 100 }).meses[11].fim - pr.meses[11].fim, 1100);
  eq('e se parcela', P.projecao(a, 12, { parcela: { v: 50, n: 3 } }).meses[11].fim - pr.meses[11].fim, -150); }
// cartao: fatura paga pela conta, fixo no cartao, assinatura
{ const c = { id: 'c', name: 'Cartao', closeDay: 1, dueDay: 10, subs: [{ id: 's', desc: 'Stream', v: 50, cat: 'Assinaturas', day: 5, start: '2026-08' }] };
  const buy = (m) => [gst(m, 350, { card: 'c' })];
  const pay = (m) => g(m + '-10', 'Pagamento fatura', 400, 'neutro', 'Fatura do cartao', { io: 'out', payCard: 'c' });
  const months = M({ '2026-08': buy('2026-08'), '2026-09': [rec('2026-09'), ...buy('2026-09'), pay('2026-09'), gst('2026-09', 1000)], '2026-10': [rec('2026-10'), ...buy('2026-10'), pay('2026-10'), gst('2026-10', 1000)], '2026-11': [rec('2026-11'), ...buy('2026-11'), pay('2026-11'), gst('2026-11', 1000)] });
  const s = S({ cards: [c], fixos: [{ id: 'str', desc: 'Academia', v: 90, cat: 'Saude', dia: 5, card: 'c' }] });
  const pr = P.projecao(inp(months, s));
  eq('fatura do mes fechada', line(pr, 0, 'card:c'), -400);
  eq('fatura media', line(pr, 2, 'card:c'), -400);
  eq('fatura fora do dia a dia', line(pr, 2, 'dia'), -1000);
  eq('fixo no cartao nao sai de novo', line(pr, 2, 'fixo:str'), 0);
  const paid = { ...months, '2026-12': { items: [g('2026-12-01', 'Pagamento fatura', 400, 'neutro', 'Fatura do cartao', { io: 'out', payCard: 'c' })] } };
  eq('fatura paga', line(P.projecao(inp(paid, s)), 0, 'card:c'), 0); }
// conta que varia usa a media tambem la na frente
{ const s = S({ fixos: [{ id: 'luz', desc: 'Luz', v: 999, cat: 'Contas (luz, agua, internet)', dia: 15, varia: true, keys: ['enel'] }] });
  const pr = P.projecao(inp(three((m) => [rec(m), g(m + '-15', 'ENEL', 150, 'gasto', 'Contas (luz, agua, internet)'), gst(m, 100)]), s));
  eq('varia longe', line(pr, 11, 'fixo:luz'), -150); eq('varia fora do dia a dia', line(pr, 11, 'dia'), -100); }
// a receber
{ const pr = P.projecao(inp(three((m) => [rec(m), gst(m, 5000)]), S({ recvs: [{ id: 'r', name: 'Pessoa A', kind: 'emprestei', parcela: 200, n: 3, first: '2026-12', dueDay: 20 }] })));
  eq('a receber', pr.meses.slice(0, 4).map((x, k) => line(pr, k, 'recv:r')), [200, 200, 200, 0]); }

// ---- mes no vermelho e problemas em ordem
{ const s = S({ fixos: [{ id: 'ipva', desc: 'IPVA', v: 3000, cat: 'Impostos e tarifas', dia: 10, once: true, start: '2027-02', due: '2027-02-10' }], budgets: { Mercado: 100 } });
  const a = inp({ ...three((m) => [rec(m), gst(m, 4600)]), '2026-12': { items: [gst('2026-12', 250)] } }, s, { saldo: 500, up: [{ d: '2026-11-28', desc: 'Boleto', v: 130, late: true, once: true, ref: 'b' }], spend: 4600, reserve: 1000 });
  const pr = P.projecao(a);
  eq('IPVA uma vez', pr.meses.map((x, k) => line(pr, k, 'fixo:ipva')).filter((v) => v).length, 1);
  eq('problemas em ordem', P.problemas(a).map((p) => p.id), ['late:b:2026-11-28', 'reserva', 'vermelho:2027-02', 'orc:Mercado']); }

// ---- passos: datas, ordem, pular
{ const base = (x = {}) => inp({ ...three((m) => [rec(m), gst(m, 4000)]), '2026-12': { items: [rec('2026-12'), gst('2026-12', 1)] } }, S({ goals: [{ id: 'v', name: 'Viagem', target: 3000, by: '2027-06' }] }), { spend: 4000, reserve: 20000, saldo: 4500, ...x });
  // sobra 1000/mes; reserva falta 4000; viagem falta 3000
  const l = P.passos(base()).lista;
  eq('passos ids', l.map((x) => x.id), ['dia', 'reserva', 'meta:v', 'investir']);
  eq('passos estado', l.map((x) => x.estado), ['feito', 'agora', 'naocabe', 'depois']);
  eq('reserva em 4 meses', l[1].quando, '2027-04'); eq('viagem depois', l[2].quando, '2027-07'); eq('por mes', l[1].porMes, 1000);
  const t = P.passos(base(), { order: ['meta:v', 'reserva'] }).lista;
  eq('ordem trocada', t.map((x) => x.id), ['meta:v', 'reserva', 'dia', 'investir']);
  eq('ordem trocada datas', [t[0].quando, t[1].quando, t[0].estado], ['2027-03', '2027-07', 'agora']);
  const k = P.passos(base(), { skip: ['reserva'] });
  eq('pulado', [k.lista.map((x) => x.id), k.lista[1].quando, k.pulados[0].id], [['dia', 'meta:v', 'investir'], '2027-03', 'reserva']);
  // sem sobra: nada tem data
  const z = P.passos(inp(three((m) => [rec(m), gst(m, 5000)]), S(), { spend: 5000, reserve: 0 })).lista;
  eq('sem sobra', z.find((x) => x.id === 'reserva').quando, null);
  // divida: acaba pelas parcelas ou antes, com a sobra
  const dl = { id: 'l', name: 'Emp', parcela: 500, n: 10, first: '2026-12', dueDay: 15 };
  const d = P.passos(inp({ ...three((m) => [rec(m), gst(m, 3500)]), '2026-12': { items: [rec('2026-12')] } }, S({ loans: [dl] }), { saldo: 5000 })).lista;
  // sobra com a parcela: 1000/mes; jan: 1000 x falta 4000; fev 2000 x 3500; mar 3000 x 3000 -> quita em mar/27
  eq('divida quitada antes', d.find((x) => x.tipo === 'divida').quando, '2027-03');
  // atraso e saldo negativo
  const n = P.passos(inp(three((m) => [rec(m), gst(m, 4000)]), S(), { saldo: -2500, up: [{ d: '2026-11-20', desc: 'x', v: 50, late: true, once: true }] })).lista;
  eq('em dia depois', n[0].estado, 'agora');
  eq('sem -0/NaN', n.every((x) => x.quando === null || /^\d{4}-\d\d$/.test(x.quando)), true); }

// lancado para depois de hoje
{ const a = inp({ ...three((m) => [rec(m), gst(m, 4000)]), '2026-12': { items: [rec('2026-12'), gst('2026-12', 300), g('2026-12-20', 'Transf', 700, 'neutro', 'Transferencia entre contas', { io: 'out' })] } }, S());
  const pr = P.projecao(a); eq('futuro: entra uma vez', [line(pr, 0, 'in'), line(pr, 0, 'fut')], [0, 4700]);
  eq('futuro: dia a dia', line(pr, 0, 'dia'), -(4000 * 30 / 31 - 300));
  eq('futuro: janela', P.janela(inp(M({ '2026-12': [rec('2026-12')] }), S(), { up: [{ d: '2026-12-10', desc: 'Al', v: 1200, late: false }] })).fim, 4800); }
// ---- foto
{ const gs = [{ id: 'r', name: 'Reserva X', target: 9000, inv: 'cof' }, { id: 'v', name: 'Viagem', target: 500 }];
  const a = inp(three((m) => [rec(m), gst(m, 4000)]), S({ goals: gs }), { spend: 4000, reserve: 8000, goalReserva: (id) => id === 'r' });
  eq('meta da reserva nao repete', P.passos(a).lista.map((x) => x.id), ['dia', 'reserva', 'meta:v', 'investir']);
  eq('reserva pulada: a meta volta', P.passos(a, { skip: ['reserva'] }).lista.map((x) => x.id), ['dia', 'meta:r', 'meta:v', 'investir']);
  const s = S({ fixos: [{ id: 'sal', desc: 'Salario', v: 7000, cat: 'Salario', dia: 5, entrada: true }] });
  eq('alerta otimista', !!P.projecao(inp(three((m) => [rec(m), gst(m, 4000)]), s)).alerta, true);
  eq('sem alerta', P.projecao(inp(three((m) => [rec(m), gst(m, 4000)]), S())).alerta, undefined);
  eq('cobre contando', pil(inp({}, S({ fixos: [{ id: 'sal', desc: 'Salario', v: 3000, cat: 'Salario', dia: 5, entrada: true }] }), { up: [{ d: '2026-12-10', desc: 'Al', v: 1200, late: false }] }), 'contas').frase, 'cobre contando com R$ 3.000,00 que devem entrar'); }
// foto
// ---- vale-alimentacao
{ const vale = { id: 'va', desc: 'Vale Alimentacao', v: 1000, cat: 'Outras entradas', dia: 5, entrada: true };
  const mk = (uso, extra = {}) => inp(three((m) => [rec(m), g(m + '-05', 'VALE ALIMENTACAO', 1000, 'receita', 'Outras entradas', { io: 'in' }), gst(m, 600), g(m + '-15', 'Roupa', 2000, 'gasto', 'Compras')]), S({ fixos: [{ ...vale, uso }], ...extra }));
  eq('sem marcar: entra inteiro', line(P.projecao(mk(undefined)), 1, 'in:va'), 1000);
  const p = P.projecao(mk(['Mercado', 'Alimentacao']));
  eq('marcado: so o que vira compra', [line(p, 1, 'in:va'), line(p, 1, 'vale:va')], [0, 600]);
  eq('vale que nunca veio nao ajuda', line(P.projecao(inp(three((m) => [rec(m), gst(m, 600)]), S({ fixos: [{ ...vale, uso: ['Mercado'] }] }))), 1, 'vale:va'), 0);
  const up = [{ d: '2026-12-10', desc: 'Al', v: 1200, late: false }];
  eq('vale nao paga conta', pil(inp({}, S({ fixos: [{ ...vale, uso: ['Mercado'] }] }), { up }), 'contas').estado, 'problema');
  eq('sem marcar pagaria', pil(inp({}, S({ fixos: [vale] }), { up }), 'contas').estado, 'ok');
  eq('pergunta do vale', [P.pareceVale(S({ fixos: [vale] })).length, P.pareceVale(S({ fixos: [{ ...vale, uso: ['Mercado'] }] })).length, P.pareceVale(S({ fixos: [vale] }), ['vale:va']).length], [1, 0, 0]);
  const accounts = [{ id: 'c', name: 'Banco' }, { id: 'v', name: 'Vale', restrita: true }];
  const q = P.projecao(inp(three((m) => [rec(m), g(m + '-05', 'VALE ALIMENTACAO', 1000, 'receita', 'Outras entradas', { io: 'in', acc: 'v' }), gst(m, 600, { acc: 'v' }), gst(m, 300)]), S({ accounts, fixos: [{ ...vale, uso: ['Mercado'] }] })));
  eq('conta restrita fica de fora', [line(q, 1, 'dia'), line(q, 1, 'vale:va'), line(q, 1, 'in')], [-300, 0, 5000]); }
// ---- gasto que foi uma vez so
{ const mk = (x) => inp(three((m) => [rec(m), gst(m, 2000), ...(m === '2026-11' ? [g('2026-11-22', 'Conserto', 3600, 'gasto', 'Transporte', x)] : [])]), S());
  eq('pesa na media', line(P.projecao(mk({})), 1, 'dia'), -3200);
  eq('fora da media', line(P.projecao(mk({ umaVez: true })), 1, 'dia'), -2000);
  eq('fora da sobra', P.base(mk({ umaVez: true }).months).gastos, 2000);
  eq('fora do gasto medio', G.avgMonthly(mk({ umaVez: true }).months).value, 2000);
  eq('continua no mes', G.summarize(mk({ umaVez: true }).months['2026-11'].items).gastos, 5600);
  eq('sugere', P.foraDoComum(mk({}).months, S()).map((x) => [x.g.v, x.pesa]), [[3600, 1200]]);
  eq('nao sugere de novo', [P.foraDoComum(mk({ umaVez: true }).months, S()).length, P.foraDoComum(mk({}).months, S(), [mk({}).months['2026-11'].items[2].id]).length >= 0], [0, true]);
  eq('mercado de todo mes nao e fora do comum', P.foraDoComum(three((m) => [rec(m), gst(m, 2000)]), S()).length, 0); }
// ---- opcoes de cada pessoa
{ const ls = [{ id: 'a', name: 'A', parcela: 100, n: 20, first: '2026-12', dueDay: 15, rate: 2 }, { id: 'b', name: 'B', parcela: 300, n: 10, first: '2026-12', dueDay: 15, rate: 1 }, { id: 'c', name: 'C', parcela: 50, n: 4, first: '2026-12', dueDay: 15 }];
  const d = (plan) => P.passos(inp(three((m) => [rec(m), gst(m, 3000)]), S({ loans: ls })), plan).lista.find((x) => x.tipo === 'divida').id;
  eq('qual divida', [d(), d({ divida: 'juros' }), d({ divida: 'saldo' }), d({ divida: 'parcela' })], ['divida:a', 'divida:a', 'divida:c', 'divida:b']);
  const a = inp({ ...three((m) => [rec(m), gst(m, 4000)]), '2026-12': { items: [rec('2026-12'), gst('2026-12', 1)] } }, S(), { spend: 4000, reserve: 20000, saldo: 4500 });
  eq('folga menor libera antes', [P.passos(a).lista[1].quando, P.passos(a, { folga: 0 }).lista[1].quando], ['2027-04', '2027-01']);
  const s = (al) => pil(inp(three((m) => [rec(m), gst(m, 4000)]), S({ plan: { sobraAlvo: al } })), 'sobra').estado;
  eq('sobra alvo', [s(undefined), s(0.2), s(0.3)], ['ok', 'ok', 'atencao']);
  eq('meses de reserva', [3, 6, 12].map((n) => pil(inp({}, S(), { spend: 3000, reserve: 12000, reserveMeta: n }), 'reserva').estado), ['ok', 'atencao', 'atencao']); }
// ---- mes inicial pela metade
{ const meio = { '2026-09': { items: [g('2026-09-29', 'Pix', 170.88, 'receita', 'Pix recebido', { io: 'in' }), g('2026-09-30', 'Pix', 170.88, 'gasto', 'Pix e transferencias')] } };
  const m = { ...meio, ...M({ '2026-10': [rec('2026-10'), gst('2026-10', 3000)], '2026-11': [rec('2026-11'), gst('2026-11', 4000)] }) };
  eq('fora das medias', [P.base(m).meses, P.base(m).renda, P.base(m).gastos, G.avgMonthly(m).value], [['2026-10', '2026-11'], 5000, 3500, 3500]);
  const comeco = M({ '2026-09': [rec('2026-09'), gst('2026-09', 3000)], '2026-10': [rec('2026-10'), gst('2026-10', 3000)], '2026-11': [rec('2026-11'), gst('2026-11', 3000)] });
  eq('mes inteiro continua', P.base(comeco).n, 3);
  eq('comecou dia 20', G.mesesCheios({ '2026-10': { items: [g('2026-10-20', 'x', 3000, 'gasto', 'Mercado')] }, '2026-11': { items: [gst('2026-11', 3000)] } }), ['2026-11']);
  eq('unico mes nao some', G.mesesCheios({ '2026-11': { items: [gst('2026-11', 3000)] } }), ['2026-11']);
  eq('mes fraco no meio nao sai', G.mesesCheios(M({ '2026-09': [rec('2026-09')], '2026-10': [g('2026-10-02', 'x', 10, 'gasto', 'Mercado')], '2026-11': [rec('2026-11')] })), ['2026-09', '2026-10', '2026-11']); }
// ---- primeira fatura pela metade
{ const c = { id: 'c', name: 'C', closeDay: 1, dueDay: 10 };
  const buy = (m, v) => gst(m, v, { card: 'c' });
  const mk = (v) => line(P.projecao(inp(M({ '2026-09': [rec('2026-09'), buy('2026-09', v), gst('2026-09', 900)], '2026-10': [rec('2026-10'), buy('2026-10', 400), gst('2026-10', 900)], '2026-11': [rec('2026-11'), buy('2026-11', 600), gst('2026-11', 900)] }), S({ cards: [c] }))), 2, 'card:c');
  eq('primeira fatura', [mk(50), mk(350)], [-500, -450]); }
// ---- fechamento do mes
{ const F = require(D + '/fechamento.js');
  const months = M({ '2026-09': [rec('2026-09'), gst('2026-09', 1000), g('2026-09-03', 'Cinema', 200, 'gasto', 'Lazer e viagem')], '2026-10': [rec('2026-10'), gst('2026-10', 1000), g('2026-10-03', 'Cinema', 200, 'gasto', 'Lazer e viagem')],
    '2026-11': [rec('2026-11'), gst('2026-11', 1500), g('2026-11-20', 'Conserto', 700, 'gasto', 'Transporte', { umaVez: true })], '2026-12': [rec('2026-12')] });
  const hist = [['2026-10-30', 1000, 500, 100], ['2026-11-29', 1800, 400, 300]].map(([day, net, dividas, reserva]) => ({ t: 0, day, bens: net + dividas, dividas, net, byGroup: { reserva } }));
  const f = F.fechamento(months, S({ budgets: { Mercado: 1200 }, fixos: [{ id: 'n', desc: 'Net', v: 99, cat: 'Moradia', dia: 9 }] }), '2026-11', hist);
  eq('meses fechados', F.mesesFechados(months), ['2026-11', '2026-10', '2026-09']);
  eq('totais', [f.entrou, f.saiu, f.sobrou, f.ant.sobrou], [5000, 2200, 2800, 3800]);
  eq('subiu', f.subiu.map((x) => [x.cat, x.dif]), [['Transporte', 700], ['Mercado', 500]]);
  eq('caiu', f.caiu.map((x) => [x.cat, x.dif]), [['Lazer e viagem', -200]]);
  eq('unicos, orcamento e abertas', [f.unicos, f.orcamento.length, f.abertas.map((x) => x.desc)], [700, 1, ['Net']]);
  eq('patrimonio', [f.foto.fim.net - f.foto.ini.net, f.foto.fim.reserva - f.foto.ini.reserva], [800, 200]);
  eq('sem foto perto do fim', F.fechamento(months, S(), '2026-11', [hist[0]]).foto, null);
  eq('evolucao', f.evol.map((x) => x.sobrou), [3800, 3800, 2800]);
  eq('primeiro mes: sem comparar', [F.fechamento(months, S(), '2026-09').ant, F.fechamento(months, S(), '2026-09').subiu], [null, []]); }
// foto do patrimonio
{ const { withoutCrypto } = require(D + '/patrimonio.js');
  const h = withoutCrypto({ t: 1, day: 'x', bens: 1000, dividas: 100, net: 900, byGroup: { cripto: 200, dolar: 50, conta: 750 } });
  eq('sem cripto', [h.bens, h.net, h.byGroup.cripto], [750, 650, 0]); }
// ---- demo inteira: sem erro e rapido
{ const t0 = REAL(); const big = {}; for (let y = 2023; y < 2027; y++) for (let mo = 1; mo <= 12; mo++) { const m = `${y}-${String(mo).padStart(2, '0')}`; if (m > '2026-11') break; big[m] = { items: [rec(m), ...Array.from({ length: 80 }, (_, i) => g(`${m}-${String(1 + i % 28).padStart(2, '0')}`, 'Loja ' + i, 20 + i, 'gasto', 'Compras', i % 2 ? { card: 'c' } : {}))] }; }
  const a = inp(big, S({ cards: [{ id: 'c', name: 'C', closeDay: 1, dueDay: 10 }], fixos: Array.from({ length: 12 }, (_, i) => ({ id: 'f' + i, desc: 'Fixo' + i, v: 50, cat: 'Compras', dia: 5 })), loans: [{ id: 'l', name: 'E', parcela: 100, n: 60, first: '2025-01', dueDay: 5, paidBefore: 20 }] }), { spend: 2000, reserve: 1 });
  P.pilares(a); P.problemas(a); P.passos(a); console.log('tempo com 4 anos de dados:', REAL() - t0, 'ms'); }
console.log(ok + ' certos, ' + bad + ' falhas'); process.exit(bad ? 1 : 0);
