// Filtro de acoes perenes: leitura do arquivo, mudancas e motivos, com papeis inventados. Rodar: npm test
const path = require('path'), fs = require('fs');
const E = require(path.join(__dirname, '..', '.test-build', 'lib', 'perenes.js'));
let ok = 0, bad = 0;
const eq = (n, a, b) => { if (JSON.stringify(a) === JSON.stringify(b)) ok++; else { bad++; console.log('FALHOU', n, '| veio', JSON.stringify(a), '| esperado', JSON.stringify(b)); } };
const p = (t, vol, cortes = [], x = {}) => ({ t, vol, v60: vol, liq: 20, pay: 0.5, inst: 0.2, div: 0.5, tri: 10, pagou: 4, cortes, dpa: 1, dys: [0.06, 0.05, 0.07], ...x });
const r = { aa: 0.1, seis: 0.1, mes: -0.1, queda: -0.2 }, s = { perenes: 1, ibovespa: 1, cdi: 1 };
const L = Array.from({ length: 12 }, (_, i) => p(`AA${String.fromCharCode(65 + i)}A3`, 0.1 + i / 100));
const doc = { gerado: '2026-12-14', precos: '2026-12-11', trimestre: '2026-09-30', exercicio: 2025, corteInst: 1.2, corteDiv: 1.5, liqMin: 13,
  revisao: { data: '2026-12-01', papeis: [...L.slice(0, 7).map((x) => x.t), 'AALA3', 'CORT3', 'SUMI3'] },
  lista: [p('CORT3', 0.05, ['divida'], { div: 1.7 }), ...L].reverse(),
  teste: { de: '2014-12-01', ate: '2026-12-11', seisDe: '2020-12-01', giro: 0.5, prov: [{ a: 2015, v: 0.05, n: 10 }], resumo: { perenes: r, ibovespa: r, cdi: r }, anos: [{ a: 2015, perenes: 0.2, ibovespa: 0.1, cdi: 0.3 }, { a: 2016, perenes: 0.2, ibovespa: 0.1, cdi: 0.1 }], meses: [{ m: '2014-12', ...s }, { m: '2015-01', ...s }] } };
const x = E.ler(doc, ['AAAA4', 'XXXX3'], Date.parse('2026-12-21T12:00:00Z'));
eq('ordem pela oscilacao', x.passam.map((v) => v.t), L.map((v) => v.t));
eq('entraram', x.entraram, ['AAHA3', 'AAIA3', 'AAJA3']);
eq('sairam com motivo', x.sairam.map((v) => v.por), ['agora em 12º', 'entre as 10% mais endividadas (dívida líquida de 1,70 do patrimônio; corte 1,50)', 'fora das ações negociadas com a liquidez mínima']);
eq('meu pela raiz', x.passam.filter((v) => v.meu).map((v) => v.t), ['AAAA3']);
eq('dias, proxima e placar', [x.dias, x.proxima, x.anos, x.ibov, x.cdi], [10, 2027, 2, 2, 1]);
eq('preco travado', [E.travado(p('A', 0.2, [], { v60: 0.1 })), E.travado(p('A', 0.2))], [true, false]);
eq('motivos', [E.motivo('prejuizo', p('A', 1, [], { tri: -40 }), doc), E.motivo('payout', p('A', 1, [], { pay: null }), doc), E.motivo('divida', p('A', 1, [], { div: 99 }), doc)], ['prejuízo de R$\u00a040 mi no último trimestre', 'sem lucro no último ano', 'patrimônio negativo']);
eq('ritmo e fora do comum', [E.ritmo(p('A', 1, [], { dys: [0.4, 0.14, 0.11] })), E.foraDoComum(p('A', 1, [], { dys: [0.4, 0.14, 0.11] })), E.foraDoComum(p('A', 1))], [0.14, true, false]);
eq('renda da carteira', [E.renda([p('A', 1, [], { dys: [0.1, 0.06, 0.06] }), p('B', 1, [], { dys: [0.02, 0.04, 0.04] })], 1000), E.renda([], 1000).ano], [{ ano: 0.060000000000000005, normal: 0.05, valorAno: 60.00000000000001, valorNormal: 50 }, 0]);
eq('arquivo certo', E.lerPerenes(JSON.stringify(doc))?.lista.length, 13);
eq('arquivo errado', [E.lerPerenes('{}'), E.lerPerenes('x'), E.lerPerenes(JSON.stringify({ ...doc, lista: [{ t: 'A' }] })), E.lerPerenes(JSON.stringify({ ...doc, precos: 'ontem' }))], [null, null, null, null]);
// arquivo real, se passado: node tests/perenes.test.cjs CAMINHO
if (process.argv[2]) { const d = E.lerPerenes(fs.readFileSync(process.argv[2], 'utf8')); eq('arquivo real', !!d, true); if (d) { const y = E.ler(d, []); console.log(y.passam.length, 'passam;', y.passam.filter(E.travado).map((v) => v.t), 'travadas; entraram', y.entraram, 'placar', y.ibov, y.cdi, y.anos); for (const v of y.cortadas.slice(0, 8)) console.log(v.t, v.cortes.map((c) => E.motivo(c, v, d)).join(' | ')); } }
console.log('perenes: ' + ok + ' certos, ' + bad + ' falhas'); process.exit(bad ? 1 : 0);
