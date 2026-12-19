// Day trade no papel: regra congelada, sem olhar o futuro. Rodar: npm test
const D = require('path').join(__dirname, '..', '.test-build', 'lib');
const T = require(D + '/daytrade.js');
let ok = 0, bad = 0;
const eq = (n, a, b) => { if (JSON.stringify(a) === JSON.stringify(b)) ok++; else { bad++; console.log('FALHOU', n, '| veio', JSON.stringify(a), '| esperado', JSON.stringify(b)); } };
const H = 3600000, DIA = 24 * H, d0 = Date.UTC(2026, 11, 21), r4 = (x) => Math.round(x * 1e4) / 1e4;
eq('regra congelada', [T.REGRA_DT.hora, T.REGRA_DT.forca, T.REGRA_DT.janela, T.REGRA_DT.stop, T.REGRA_DT.custo, T.REGRA_DT.desde], [10, 1, 30, 0.1, 0.0005, Date.UTC(2026, 11, 20)]);
// 31 dias alternando 100 e 102: normal = ln(1,02) = 1,98%
const diario = Array.from({ length: 40 }, (_, i) => { const c = i % 2 ? 100 : 102; return [d0 - (40 - i) * DIA, c, c, c, c]; });
// dia com a abertura, o preco das 7h e o resto do dia
const dia = (as7, fim, minima = null, n = 24) => Array.from({ length: n }, (_, i) => { const c = i < 9 ? 100 : i === 9 ? as7 : fim; return [d0 + i * H, i ? c : 100, c, i === 15 && minima ? minima : c, c]; });
const av = (hs, agora) => T.avaliarDt('ETHUSDT', diario, hs, agora);
eq('normal do dia', r4(T.normalDoDia(diario, d0)), r4(Math.log(1.02)));
eq('sem historico nao calcula', T.normalDoDia(diario.slice(-20), d0), null);
eq('falta o dia anterior: nao calcula', T.normalDoDia(diario.slice(0, -1), d0), null);
let r = av(dia(103, 106), d0 + DIA);
eq('entra as 7h e sai as 21h, com custo', [r.ops.length, r.ops[0].entrada, r.ops[0].saida, r.ops[0].motivo, r4(r.ops[0].ret)], [1, 103, 106, 'dia', r4(106 / 103 - 1 - 0.001)]);
eq('subiu menos que o normal: fora', av(dia(101.5, 110), d0 + DIA).ops, []);
eq('queda forte: fora (so compra)', av(dia(90, 80), d0 + DIA).ops, []);
r = av(dia(103, 106, 92), d0 + DIA);
eq('stop de 10%', [r.ops[0].motivo, r4(r.ops[0].ret)], ['stop', r4(0.9 * 0.9995 - 1 - 0.001)]);
eq('minima acima do stop nao para', av(dia(103, 106, 93), d0 + DIA).ops[0].motivo, 'dia');
eq('antes das 7h: aguardando', av(dia(103, 106, null, 9), d0 + 8.5 * H).hoje.estado, 'aguardando');
eq('candle das 7h ainda aberto: nao decide', [av(dia(103, 106, null, 10), d0 + 9.5 * H).ops.length, av(dia(103, 106, null, 10), d0 + 9.5 * H).hoje.estado], [0, 'aguardando']);
r = av(dia(103, 106, null, 14), d0 + 13.5 * H);
eq('depois das 7h: comprado e aberto', [r.hoje.estado, r.ops[0].ret], ['comprado', null]);
eq('mudar o futuro nao muda a entrada', av(dia(103, 50), d0 + DIA).ops[0].entrada, av(dia(103, 200), d0 + DIA).ops[0].entrada);
eq('sem a abertura do dia nao conta', av(dia(103, 106).slice(1), d0 + DIA).ops, []);
const op = (dd, s, ret) => ({ symbol: s, dia: T.REGRA_DT.desde + dd * DIA, forca: 0.05, normal: 0.03, entrada: 1, saida: ret === null ? null : 1 + ret, motivo: ret === null ? null : 'dia', ret });
eq('fechada nao e refeita', T.juntarDt([op(1, 'A', 0.02)], [op(1, 'A', 0.5)])[0].ret, 0.02);
eq('aberta e atualizada', T.juntarDt([op(1, 'A', null)], [op(1, 'A', 0.01)])[0].ret, 0.01);
eq('antiga fora da janela fica', T.juntarDt([op(1, 'A', 0.02)], [op(50, 'A', 0.01)]).length, 2);
eq('antes do inicio do teste nao entra', T.juntarDt([], [op(-1, 'A', 0.01)]), []);
const p = T.placarDt([op(1, 'A', 0.03), op(1, 'B', -0.06), op(2, 'A', 0.03), op(3, 'A', null)]);
eq('placar', [p.n, p.abertas, r4(p.acerto), r4(p.media), p.pior, r4(p.total), r4(p.queda)], [3, 1, 0.6667, 0, -0.06, r4(0.99 * 1.01 - 1), -0.01]);
eq('placar vazio', T.placarDt([]).n, 0);
console.log(`daytrade: ${ok} certos, ${bad} falhas`);
process.exit(bad ? 1 : 0);
