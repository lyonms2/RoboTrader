// Parametros do robo por moeda. Rodar: npm test
const D = require('path').join(__dirname, '..', '.test-build', 'lib');
const S = require(D + '/strategy.js');
let ok = 0, bad = 0;
const eq = (n, a, b) => { if (JSON.stringify(a) === JSON.stringify(b)) ok++; else { bad++; console.log('FALHOU', n, '| veio', JSON.stringify(a), '| esperado', JSON.stringify(b)); } };
const chave = (p) => [p.sma, p.bufferPct, p.hma, p.reentry, p.volTargetPct, p.maxLev];

eq('BTC segue a regra padrao', chave(S.paramsDe('BTCUSDT', false)), chave({ ...S.DEFAULT_PARAMS, reentry: false }));
eq('ETH ajustado', chave(S.paramsDe('ETHUSDT', false)), [200, 1, 100, false, 80, 1]);
eq('SOL ajustado, com reentrada', chave(S.paramsDe('SOLUSDT', true)), [180, 1, 70, true, 80, 1]);
eq('moeda sem ajuste usa a padrao', chave(S.paramsDe('XYZUSDT', true)), chave({ ...S.DEFAULT_PARAMS, reentry: true }));
eq('o padrao nao e alterado', [S.DEFAULT_PARAMS.sma, S.DEFAULT_PARAMS.bufferPct, S.DEFAULT_PARAMS.hma], [150, 2, 100]);

console.log(`robo: ${ok} certos, ${bad} falhas`);
if (bad) process.exit(1);
