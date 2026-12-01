// Dados da CVM: contas com empresas ficticias e conferencia do arquivo gerado. Rodar: npm test
const path = require('path'), fs = require('fs');
const E = require(path.join(__dirname, '..', '.test-build', 'lib', 'empresas.js'));
const R = require(path.join(__dirname, '..', '.test-build', 'lib', 'renda.js'));
let ok = 0, bad = 0;
const eq = (n, a, b) => { const same = typeof b === 'number' && typeof a === 'number' ? Math.abs(a - b) < 1e-6 : JSON.stringify(a) === JSON.stringify(b); if (same) ok++; else { bad++; console.log('FALHOU', n, '| veio', JSON.stringify(a), '| esperado', JSON.stringify(b)); } };
const emp = (l, x = {}) => ({ n: 'Modelo', s: 'Setor', tk: ['MODL3'], a: Object.fromEntries(l.map((v, i) => [2025 - l.length + 1 + i, v])), ...x });
const an = (l) => E.analisar(emp(l));

const a = an([[410, 690, 1, 1], [430, 705, 1, 1], [445, 700, 1, 1], [460, 710, 1, 1], [980, 720, 1, 1]]);
eq('fora do padrao e mais que o lucro', [a.fora, a.maisQueLucro, a.mediana, a.vezes], [true, true, 437.5, 2.24]);
eq('parte do lucro', a.anos.map((x) => Math.round(x.parte * 100)), [59, 61, 64, 65, 136]);
eq('anos pagos e quedas', [a.nPagos, a.nAnos, a.quedas], [5, 5, 0]);
const b = an([[100, 200, 1, 1], [100, 200, 1, 1], [60, 200, 1, 1], [0, -50, 1, 1], [90, -10, 1, 1]]);
eq('prejuizo: parte nao se calcula', b.anos.map((x) => x.parte), [0.5, 0.5, 0.3, null, null]);
eq('pagou sem lucro', [b.semLucro, b.maisQueLucro], [true, false]);
eq('quedas de mais de 30%', b.quedas, 2);
eq('pagou 4 de 5', [b.nPagos, b.nAnos], [4, 5]);
const c = an([[null, 10, 1, 1], [null, 10, 1, 1], [5, 10, 1, 1], [0, 10, 1, 1]]);
eq('sem linha nao e zero', [c.nAnos, c.nPagos, c.parou, c.mediana, c.fora], [2, 1, true, null, false]);
eq('nunca pagou nao e parou', an([[0, 1, 1, 1], [0, 1, 1, 1]]).parou, false);
eq('ano faltando nao conta queda', E.analisar({ n: '', s: '', tk: [], a: { 2020: [100, 1, 1, 1], 2023: [10, 1, 1, 1] } }).quedas, 0);
eq('so os 10 ultimos', an(Array.from({ length: 14 }, () => [1, 2, 3, 4])).anos.length, 10);
eq('consolidado marcado', an([[1, 2, 3, 4, 'c'], [1, 2, 3, 4]]).consolidado, true);
eq('exatamente 1,5x nao e fora', an([[10, 50, 1, 1], [10, 50, 1, 1], [10, 50, 1, 1], [15, 50, 1, 1]]).fora, false);

// ---- achar
const base = { gerado: '', fonte: '', licenca: '', empresas: [emp([[1, 1, 1, 1]], { n: 'K', tk: ['KKKK11'] }), emp([[1, 1, 1, 1]], { n: 'M', tk: ['MODL3', 'MODL4'] })] };
eq('pelo codigo, pela raiz, e o que nao acha', ['MODL4', 'modl3', 'KKKK11', 'KKKK4', 'MODL11', 'MODL34', 'ZZZZ3'].map((t) => E.acharEmpresa(base, t)?.n ?? null), ['M', 'M', 'K', 'K', null, null, null]);
eq('sem base', E.acharEmpresa(null, 'MODL3'), null);

// ---- concentracao por setor
const l = (tk, tipo, total) => ({ tk, tipo, total });
eq('setor', R.concentracao([l('AAAA3', 'acao', 60), l('BBBB3', 'acao', 20), l('FFFF11', 'fii', 20)], 'setor', (t) => (t === 'AAAA3' ? 'Energia' : null)).map((x) => [x.nome, x.p]), [['Energia', 0.6], ['Setor não encontrado', 0.2], ['Fundos imobiliários', 0.2]]);

// ---- arquivo publicado: formato e valores conferidos nas demonstracoes da CVM (01/12/2026)
const J = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'public', 'dados', 'empresas.json'), 'utf8'));
eq('tem atribuicao e licenca', [/CVM/.test(J.fonte), /ODbL/.test(J.licenca), /^\d{4}-\d\d-\d\d$/.test(J.gerado)], [true, true, true]);
eq('muitas empresas', J.empresas.length > 300, true);
const tks = J.empresas.flatMap((e) => e.tk);
eq('codigo nao se repete', new Set(tks).size, tks.length);
eq('formato', J.empresas.every((e) => Object.entries(e.a).every(([y, v]) => /^20\d\d$/.test(y) && v.length >= 4 && v.slice(0, 4).every((x) => x === null || Number.isFinite(x)) && (v[0] === null || v[0] >= 0))), true);
const v = (tk, ano) => E.acharEmpresa(J, tk)?.a[ano]?.slice(0, 2);
const CONF = JSON.parse(fs.readFileSync(path.join(__dirname, 'cvm-conferidos.json'), 'utf8'));
for (const [tk, ano, div, lucro] of CONF) eq(`conferido ${tk} ${ano}`, v(tk, ano), [div, lucro]);
eq('banco sem divida liquida', Object.values(E.acharEmpresa(J, 'BBAS3').a).every((x) => x[3] === null), true);
console.log('empresas: ' + ok + ' certos, ' + bad + ' falhas'); process.exit(bad ? 1 : 0);
