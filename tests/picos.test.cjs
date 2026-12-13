// Leituras fora do comum da carteira. Rodar: npm test
const P = require(require('path').join(__dirname, '..', '.test-build', 'lib', 'picos.js'));
let ok = 0, bad = 0;
const eq = (n, a, b) => { if (JSON.stringify(a) === JSON.stringify(b)) ok++; else { bad++; console.log('FALHOU', n, '| veio', JSON.stringify(a), '| esperado', JSON.stringify(b)); } };
const s = (l) => P.separaPicos(l, (x) => x);
// o caso do relato: 12/12
eq('um dia que pula e volta', s([1783, 1778, 1778, 7061, 1778]), { ok: [1783, 1778, 1778, 1778], picos: [7061] });
eq('queda de um dia tambem', s([1000, 200, 1010]).picos, [200]);
eq('deposito que ficou nao e pico', s([1000, 5000, 5100, 5050]).picos, []);
eq('ultimo dia nunca e pico', s([1000, 1000, 7000]).picos, []);
eq('subida comum', s([1000, 1200, 1000]).picos, []);
eq('dois dias altos nao sao pico', s([1000, 7000, 7000, 1000]).picos, []);
eq('lista vazia', s([]), { ok: [], picos: [] });

const H = 3600000, L = (total, h, x = {}) => ({ address: 'w', total, at: h * H, ...x });
const passo = (prev, total, h) => { const d = L(total, h); return { ...d, ...P.conferirSalto(prev, d) }; };
let a = passo(undefined, 1778, 0);
eq('primeira leitura vale', [a.firme.total, a.salto], [1778, null]);
a = passo(a, 7061, 1);
eq('salto fica em espera', [a.firme.total, a.salto], [1778, { total: 7061, at: H, de: 1778 }]);
const volta = passo(a, 1779, 1.5);
eq('voltou: nada entrou', [volta.firme.total, volta.salto], [1779, null]);
let d = passo(a, 7050, 2);
eq('antes de 2 h continua em espera, com a hora do comeco', d.salto.at, H);
d = passo(d, 7050, 3.1);
eq('depois de 2 h igual: e de verdade', [d.firme.total, d.salto], [7050, null]);
eq('outro valor recomeca a espera', passo(a, 15000, 4).salto, { total: 15000, at: 4 * H, de: 1778 });
eq('trocou de carteira: vale na hora', P.conferirSalto(a, { address: 'x', total: 9000, at: 5 * H }).salto, null);
eq('carteira pequena nao segura', passo(passo(undefined, 20, 0), 80, 1).salto, null);
eq('documento antigo, sem a marca', P.conferirSalto(L(1778, 0), L(1800, 1)), { firme: { total: 1800, at: H }, salto: null });
const pos = (symbol, qty, value, app = 'A', chain = 'arb', type = 'deposit') => ({ symbol, qty, value, app, chain, type });
eq('aponta a posicao que mudou', P.oQueMudou([pos('USDT', 622, 622), pos('USDC', 918, 918)], [pos('USDT', 622, 5904), pos('USDC', 918, 918.2)]), [{ nome: 'USDT (A, arb, deposit)', de: 622, para: 5904, qDe: 622, qPara: 622 }]);
eq('posicao repetida soma', P.oQueMudou([pos('USDC', 10, 10)], [pos('USDC', 10, 10), pos('USDC', 10, 10)])[0].para, 20);
eq('preco absurdo de dolar digital vira 1', [P.valorEstavel('USDT', 622, 5904), P.valorEstavel('USDC', 100, 99.9), P.valorEstavel('USDC', 100, 60), P.valorEstavel('sUSDe', 100, 125), P.valorEstavel('WBTC', 1, 47000)], [622, 99.9, 60, 125, 47000]);
console.log('picos: ' + ok + ' certos, ' + bad + ' falhas'); process.exit(bad ? 1 : 0);
