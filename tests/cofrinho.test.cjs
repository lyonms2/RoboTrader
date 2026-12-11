// Cofrinho: aporte no mesmo dia da conferencia e lucro desde o primeiro aporte. Rodar: npm test
const NOW = Date.parse('2026-12-11T15:00:00Z'); Date.now = () => NOW;
const M = require(require('path').join(__dirname, '..', '.test-build', 'lib', 'financeMath.js'));
let ok = 0, bad = 0;
const eq = (n, a, b) => { const same = typeof b === 'number' ? Math.abs(a - b) < 0.006 : JSON.stringify(a) === JSON.stringify(b); if (same) ok++; else { bad++; console.log('FALHOU', n, '| veio', JSON.stringify(a), '| esperado', JSON.stringify(b)); } };
const dia = (d) => Date.parse(d + 'T12:00:00-03:00');
const base = { id: 'ml', kind: 'caixa', name: 'ML', balance: 4000, balanceAt: dia('2026-12-09'), cdiPct: 100 };
const f650 = { d: '2026-12-09', v: 650, id: 'g650' };
const valor = (it, fl) => M.financeRow(it, null, fl);

// o relato: conferiu de manha (09/12) e lancou o aporte de 650 no mesmo dia, depois
eq('sem a lista, o aporte do mesmo dia some (como era)', valor(base, [f650]).value, 4000);
const conferido = { ...base, incl: [] };
eq('aporte lancado depois da conferencia do mesmo dia soma', valor(conferido, [f650]).value, 4650);
eq('aporte que ja estava dentro nao soma de novo', valor({ ...base, incl: ['g650'] }, [f650]).value, 4000);
eq('aporte de outro dia soma', valor(conferido, [{ d: '2026-12-10', v: 100, id: 'x' }]).value, 4100);

// lucro: dinheiro seu x saldo
eq('sem total aplicado, o lucro conta da ultima conferencia', valor({ ...conferido, balance: 4100 }, []).cost, 4100);
const comAplic = { ...conferido, balance: 4100, aplicado: 3800 };
eq('com total aplicado', [valor(comAplic, []).cost, valor(comAplic, []).value - valor(comAplic, []).cost], [3800, 300]);
eq('aporte novo soma no aplicado', valor(comAplic, [{ d: '2026-12-10', v: 650, id: 'y' }]).cost, 4450);

// foto do saldo na conferencia
const foto = M.fotoDoSaldo({ ...base, aplicado: 3800, incl: [] }, [f650, { d: '2026-12-01', v: 100, id: 'old' }], dia('2026-12-11'));
eq('conferencia guarda o que esta dentro e leva o aporte para o aplicado', foto, { incl: ['g650', 'old'], aplicado: 4450 });
eq('sem aplicado, parte do saldo antigo', M.fotoDoSaldo(base, [{ d: '2026-12-10', v: 50, id: 'z' }], dia('2026-12-11')).aplicado, 4050);
eq('resgate reduz o aplicado', M.fotoDoSaldo({ ...base, aplicado: 3800 }, [{ d: '2026-12-10', v: -300, id: 'r' }], dia('2026-12-11')).aplicado, 3500);
eq('movimento futuro fica fora da foto', M.fotoDoSaldo(base, [{ d: '2026-12-20', v: 50, id: 'f' }], dia('2026-12-11')), { incl: [], aplicado: 4000 });
console.log('cofrinho: ' + ok + ' certos, ' + bad + ' falhas'); process.exit(bad ? 1 : 0);
