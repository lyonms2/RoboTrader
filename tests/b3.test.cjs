// Extrato da B3: cenarios conferidos a mao (planilhas ficticias, montadas aqui). Rodar: npm test
const NOW = Date.parse('2026-12-01T15:00:00Z'); Date.now = () => NOW;
const path = require('path'), zlib = require('zlib');
const D = path.join(__dirname, '..', '.test-build', 'lib');
const X = require(D + '/xlsx.js'), B = require(D + '/b3.js');
let ok = 0, bad = 0, id = 0;
const eq = (n, a, b) => { const same = typeof b === 'number' && typeof a === 'number' ? Math.abs(a - b) < 1e-4 : JSON.stringify(a) === JSON.stringify(b); if (same) ok++; else { bad++; console.log('FALHOU', n, '| veio', JSON.stringify(a), '| esperado', JSON.stringify(b)); } };
const newId = () => 'n' + (++id);

// ---- planilha .xlsx de verdade (zip + xml), para testar o leitor
function zip(files, stored) {
  const loc = [], cen = []; let at = 0;
  for (const [nome, txt] of Object.entries(files)) {
    const raw = Buffer.from(txt), dat = stored ? raw : zlib.deflateRawSync(raw), nb = Buffer.from(nome);
    const l = Buffer.alloc(30); l.writeUInt32LE(0x04034b50, 0); l.writeUInt16LE(20, 4); l.writeUInt16LE(stored ? 0 : 8, 8); l.writeUInt32LE(dat.length, 18); l.writeUInt32LE(raw.length, 22); l.writeUInt16LE(nb.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(stored ? 0 : 8, 10); c.writeUInt32LE(dat.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(nb.length, 28); c.writeUInt32LE(at, 42);
    loc.push(l, nb, dat); cen.push(c, nb); at += 30 + nb.length + dat.length;
  }
  const cd = Buffer.concat(cen), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(Object.keys(files).length, 8); e.writeUInt16LE(Object.keys(files).length, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(at, 16);
  return Buffer.concat([...loc, cd, e]);
}
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
function xlsx(abas, { shared = true, stored = false } = {}) {
  const ss = []; const col = (i) => String.fromCharCode(65 + i);
  const cel = (v, r, i) => v === '' ? '' : typeof v === 'number' ? `<c r="${col(i)}${r}"><v>${v}</v></c>`
    : shared ? `<c r="${col(i)}${r}" t="s"><v>${ss.push(v) - 1}</v></c>` : `<c r="${col(i)}${r}" t="inlineStr"><is><t>${esc(v)}</t></is></c>`;
  const files = {}; const nomes = Object.keys(abas);
  nomes.forEach((n, k) => { files[`xl/worksheets/sheet${k + 1}.xml`] = `<?xml version="1.0"?><worksheet><sheetData>${abas[n].map((l, r) => `<row r="${r + 1}">${l.map((v, i) => cel(v, r + 1, i)).join('')}</row>`).join('')}</sheetData></worksheet>`; });
  files['xl/workbook.xml'] = `<workbook><sheets>${nomes.map((n, k) => `<sheet name="${esc(n)}" sheetId="${k + 1}" r:id="rId${k + 1}"/>`).join('')}</sheets></workbook>`;
  files['xl/_rels/workbook.xml.rels'] = `<Relationships>${nomes.map((n, k) => `<Relationship Id="rId${k + 1}" Target="worksheets/sheet${k + 1}.xml"/>`).join('')}</Relationships>`;
  files['xl/sharedStrings.xml'] = `<sst>${ss.map((s) => `<si><t xml:space="preserve">${esc(s)}</t></si>`).join('')}</sst>`;
  const b = zip(files, stored); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
}
const CAB = ['Entrada/Saída', 'Data', 'Movimentação', 'Produto', 'Instituição', 'Quantidade', 'Preço unitário', 'Valor da Operação'];
const br = (d) => d.split('-').reverse().join('/');
const m = (es, d, mov, prod, q, pu = '-', v = '-', inst = 'CORRETORA A') => [es === '+' ? 'Credito' : 'Debito', br(d), mov, prod, inst, q, pu, v];
const LIQ = 'Transferência - Liquidação', JCP = 'Juros Sobre Capital Próprio';
const EN = 'ENMO3 - ENERGIA MODELO S.A.', BA = 'BAMO4 - BANCO MODELO S.A.', FI = 'FIMO11 - FUNDO MODELO FII';
const mov = (linhas) => ({ nome: 'Movimentação', linhas: [CAB, ...linhas] });
const posi = (o, nome = 'Acoes') => ({ nome, linhas: [['Produto', 'Instituição', 'Conta', 'Código de Negociação', 'Quantidade', 'Valor Atualizado'], ...Object.entries(o).map(([k, q]) => [k + ' - X', 'CORRETORA A', '1', k, q, 1]), ['', '', '', '', '', ''], ['Total', '', '', '', '', 5]] });
const ler = (linhas, pos) => B.lerB3([mov(linhas), ...(pos ? [posi(pos)] : [])]);
const pos = (linhas, tk = 'ENMO3') => { const l = ler(linhas); return B.posicaoDe(l.ops[tk] ?? [], l.prov[tk] ?? []); };

(async () => {
  // ---- leitor de planilha
  const linhas = [m('+', '2026-02-27', 'Dividendo', EN, 200, 0.51, 102), m('+', '2026-01-10', LIQ, EN, 200, 20.5, 4100)];
  for (const op of [{}, { shared: false }, { stored: true }]) {
    const abas = await X.lerXlsx(xlsx({ 'Movimentação': [CAB, ...linhas] }, op));
    eq('xlsx ' + JSON.stringify(op), [abas[0].nome, abas[0].linhas], ['Movimentação', [CAB, ...linhas]]);
  }
  eq('celula vazia no meio e &', (await X.lerXlsx(xlsx({ 'A & B': [['x', '', 'y & z']] })))[0], { nome: 'A & B', linhas: [['x', '', 'y & z']] });
  for (const [n, b] of [['texto', Buffer.from('oi, nao sou planilha de jeito nenhum')], ['cortado', Buffer.from(xlsx({ A: [['x']] })).subarray(0, 90)]]) {
    let e = ''; try { await X.lerXlsx(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); } catch (x) { e = x.message; }
    eq('arquivo ruim da erro: ' + n, e.length > 0, true);
  }

  // ---- papel
  eq('papel', [B.papel(EN).tk, B.papel('ENMO3F').tk, B.papel('FIMO11 - X').tk, B.papel('ABCD34').tk], ['ENMO3', 'ENMO3', 'FIMO11', 'ABCD34']);
  eq('direito e recibo', [B.papel('FIMO12 - X'), B.papel('FIMO13 - X'), B.papel('ENMO1'), B.papel('ENMO9')], ['direito', 'direito', 'direito', 'direito']);
  eq('renda fixa e Tesouro', [B.papel('CDB - CDB1234 - BANCO'), B.papel('Tesouro Selic 2029'), B.papel('LCA - 23A001')], [null, null, null]);

  // ---- leitura
  const l1 = ler([...linhas, m('+', '2026-03-01', JCP, BA, 300, '0,10', 'R$ 25,50'), m('+', '2026-03-02', 'Rendimento', 'Tesouro IPCA+ 2035', 1, '-', 30),
    m('+', '2026-03-03', JCP + ' - Transferido', BA, 300, 0.1, 25.5), m('+', '2026-03-04', 'Direito de Subscrição', 'FIMO12 - X', 3), m('+', '2026-03-05', 'Incorporação', EN, 10), m('-', '2026-03-06', 'Dividendo', EN, 200, 0.01, 2)]);
  eq('provento, jcp como veio, estorno', [l1.prov.ENMO3.map((p) => [p.d, p.t, p.v]), l1.prov.BAMO4.map((p) => [p.t, p.v])], [[['2026-02-27', 'dividendo', 102], ['2026-03-06', 'dividendo', -2]], [['jcp', 25.5]]]);
  eq('de fora, por motivo', l1.fora, { 'Tesouro e renda fixa': 1, 'repetem outra linha (transferido)': 1, 'direitos de subscrição': 1 });
  eq('nao entendida aparece', l1.naoEntendidas, [{ d: '2026-03-05', mov: 'Incorporação', prod: 'ENMO3' }]);
  eq('periodo e nomes', [l1.de, l1.ate, l1.nomes.ENMO3, l1.linhas], ['2026-01-10', '2026-03-06', 'ENERGIA MODELO S.A.', 8]);
  eq('corretora nao fica gravada', /CORRETORA/.test(JSON.stringify(l1)), false);
  eq('provento sem valor nao vira zero', [ler([m('+', '2026-03-01', 'Dividendo', EN, 1)]).prov, ler([m('+', '2026-03-01', 'Dividendo', EN, 1)]).naoEntendidas.length], [{}, 1]);
  eq('data invalida nao entra', ler([m('+', '2026-02-31', 'Dividendo', EN, 1, 1, 1)]).naoEntendidas.length, 1);
  eq('negociacao e proventos: avisa', [B.lerB3([{ nome: 'N', linhas: [['Data do Negócio', 'Código de Negociação', 'Quantidade']] }]).avisos.length, B.lerB3([{ nome: 'P', linhas: [['Produto', 'Pagamento', 'Tipo de Evento']] }]).avisos.length], [1, 1]);
  eq('titulo antes do cabecalho e data do Excel', B.lerB3([{ nome: 'M', linhas: [['Extrato'], [], CAB, ['Credito', 46080, 'Dividendo', EN, 'X', 1, 1, 1]] }]).prov.ENMO3[0].d, '2026-02-27');

  // ---- posicao e preco medio
  const base = [m('+', '2026-01-10', LIQ, EN, 100, 20, 2000), m('+', '2026-03-10', LIQ, EN, 100, 22, 2200)];
  const p = (a) => [a.q, a.avg, a.since];
  eq('duas compras', p(pos(base)), [200, 21, '2026-01-10']);
  eq('venda parcial nao muda o preco medio', p(pos([...base, m('-', '2026-04-01', LIQ, EN, 50, 30, 1500)])), [150, 21, '2026-01-10']);
  eq('vendeu tudo e recomprou', p(pos([...base, m('-', '2026-04-01', LIQ, EN, 200, 30, 6000), m('+', '2026-05-01', LIQ, EN, 10, 25, 250)])), [10, 25, '2026-05-01']);
  eq('compra e venda no mesmo dia, em qualquer ordem', p(pos([m('-', '2026-04-01', LIQ, EN, 10, 30, 300), m('+', '2026-04-01', LIQ, EN, 30, 20, 600)])), [20, 20, '2026-04-01']);
  eq('desdobro traz as novas', p(pos([...base, m('+', '2026-05-01', 'Desdobro', EN, 200)])), [400, 10.5, '2026-01-10']);
  eq('bonificacao sem custo: aproximado', [p(pos([...base, m('+', '2026-05-01', 'Bonificação em Ativos', EN, 20)])), pos([...base, m('+', '2026-05-01', 'Bonificação em Ativos', EN, 20)]).aprox], [[220, 19.0909, '2026-01-10'], true]);
  eq('grupamento e a quantidade que ficou', p(pos([...base, m('+', '2026-05-01', 'Grupamento', EN, 20)])), [20, 210, '2026-01-10']);
  eq('grupamento com desdobro no mesmo dia', p(pos([...base, m('+', '2026-05-01', 'Grupamento', EN, 2), m('+', '2026-05-01', 'Desdobro', EN, 198)]))[0], 200);
  eq('fracao sai, leilao nao mexe', pos([...base, m('+', '2026-05-01', 'Bonificação em Ativos', EN, 20.5), m('-', '2026-05-02', 'Fração em Ativos', EN, 0.5), m('+', '2026-05-20', 'Leilão de Fração', EN, 0.5, 20, 10)]).q, 220);
  eq('fracao com quantidade zero', pos([...base, m('+', '2026-05-01', 'Bonificação em Ativos', EN, 20.5), m('-', '2026-05-02', 'Fração em Ativos', EN, 0)]).q, 220);
  eq('troca de corretora se anula', p(pos([...base, m('-', '2026-05-01', 'Transferência', EN, 200), m('+', '2026-05-01', 'Transferência', EN, 200, '-', '-', 'CORRETORA B')])), [200, 21, '2026-01-10']);
  eq('veio de fora sem preco: sem preco medio', p(pos([...base, m('+', '2026-05-01', 'Transferência', EN, 50)])), [250, null, '2026-01-10']);
  eq('aluguel: sai sem preco e volta', p(pos([...base, m('-', '2026-05-01', LIQ, EN, 80), m('+', '2026-06-01', LIQ, EN, 80, 35, 2800)])), [200, 21, '2026-01-10']);
  eq('atualizacao igual a posicao nao soma', pos([...base, m('+', '2026-05-01', 'Atualização', EN, 120), m('+', '2026-05-01', 'Atualização', EN, 80, '-', '-', 'CORRETORA B')]).q, 200);
  eq('atualizacao diferente soma', pos([...base, m('+', '2026-05-01', 'Atualização', EN, 15)]).q, 215);
  eq('historia incompleta', [pos([m('-', '2026-04-01', LIQ, EN, 50, 30, 1500), m('+', '2026-05-01', LIQ, EN, 10, 25, 250)]).faltaHist, pos([m('-', '2026-04-01', LIQ, EN, 50, 30, 1500), m('+', '2026-05-01', LIQ, EN, 10, 25, 250)]).avg], [true, null]);
  eq('amortizacao de FII reduz o custo e nao e renda', (() => { const l = ler([m('+', '2026-01-10', LIQ, FI, 30, 100, 3000), m('+', '2026-02-10', 'Amortização', FI, 30, 2, 60), m('+', '2026-02-10', 'Rendimento', FI, 30, 1, 30)]); const d = B.juntar(B.PROV_VAZIO, l).doc; return [B.posicaoDe(l.ops.FIMO11, l.prov.FIMO11).avg, B.recebidoB3(d, '2026-12-01')]; })(), [98, { total: 30, n: 1 }]);
  eq('resgate zera', pos([...base, m('-', '2026-05-01', 'Resgate', EN, 200, 22, 4400)]).q, 0);

  // ---- nao repete
  const iguais = [m('+', '2026-02-27', 'Dividendo', EN, 100, 0.5, 50), m('+', '2026-02-27', 'Dividendo', EN, 100, 0.5, 50)];
  const a1 = B.juntar(B.PROV_VAZIO, ler([...base, ...iguais]));
  eq('linhas iguais no mesmo dia contam as duas', a1.doc.prov.ENMO3.length, 2);
  const a2 = B.juntar(a1.doc, ler([...base, ...iguais, m('+', '2026-05-27', 'Dividendo', EN, 100, 0.6, 60)]));
  eq('reimportar so soma o novo', [a2.doc.prov.ENMO3.length, a2.ks.length, a2.repetidas], [3, 1, 4]);
  eq('mesmo arquivo duas vezes na mesma escolha', B.lerB3([mov(iguais), mov(iguais)]).prov.ENMO3.length, 2);
  eq('ordem das linhas nao importa', B.juntar(a1.doc, ler([...iguais, ...base].reverse())).ks.length, 0);

  // ---- prova e perguntas
  const l2 = ler([...base, m('+', '2026-01-10', LIQ, BA, 300, 11.2, 3360), m('+', '2025-06-10', LIQ, FI, 30, 95, 2850)], { ENMO3: 200, BAMO4: 310, FIMO11: 30 });
  const d2 = B.juntar(B.PROV_VAZIO, l2).doc, pv = B.provar(d2, l2.posicao);
  eq('prova', pv.map((x) => [x.tk, x.calc, x.b3, x.ok]), [['BAMO4', 300, 310, false], ['ENMO3', 200, 200, true], ['FIMO11', 30, 30, true]]);
  eq('sem posicao: sem prova', B.provar(d2, null).map((x) => x.ok), [null, null, null]);
  eq('emprestadas contam', B.provar(B.juntar(B.PROV_VAZIO, ler(base)).doc, { ENMO3: { q: 120, emp: 80 } })[0].ok, true);
  eq('aba de emprestimos', B.lerB3([posi({ ENMO3: 80 }, 'Empréstimos'), posi({ ENMO3: 120 })]).posicao, { ENMO3: { q: 120, emp: 80 } });
  const meu = { id: 'a1', kind: 'acao', name: 'ENMO3', ticker: 'ENMO3', qty: 200, avg: 20.5, since: Date.parse('2026-01-12T12:00:00-03:00'), ignore: true };
  const mba = { id: 'a2', kind: 'acao', name: 'BAMO4', ticker: 'BAMO4', qty: 300, avg: 11 };
  const items = [meu, mba, { id: 'c', kind: 'caixa', name: 'Cofrinho', balance: 10 }];
  const pg = B.perguntas(pv, items, d2, true);
  eq('perguntas', pg.map((x) => [x.tk, x.kind, B.sugestaoB3(x), x.avg]), [['BAMO4', 'muda', 'meu', null], ['ENMO3', 'muda', 'b3', 21], ['FIMO11', 'nova', 'b3', 95]]);
  eq('igual ao extrato: nao pergunta', B.perguntas(pv, [{ ...meu, avg: 21, since: Date.parse('2026-01-10T12:00:00-03:00') }, mba], d2, true).map((x) => x.tk), ['BAMO4', 'FIMO11']);
  eq('dois cadastros do mesmo papel: nao mexe', B.perguntas(pv, [meu, { ...meu, id: 'a9' }], d2, true).find((x) => x.tk === 'ENMO3').kind, 'varias');

  // ---- aplicar e desfazer
  const r = B.aplicarB3(B.PROV_VAZIO, l2, items, pg, {}, newId);
  eq('aplicar', [r.items.map((x) => [x.ticker ?? x.name, x.qty, x.avg]), r.novos, r.mudou], [[['ENMO3', 200, 21], ['BAMO4', 300, 11], ['Cofrinho', null, null], ['FIMO11', 30, 95]], 1, 1]);
  eq('mantem o que nao e do extrato', [r.items[0].ignore, r.items[0].id], [true, 'a1']);
  const u = B.desfazerB3(r.doc, r.items);
  eq('desfazer volta ao que era', [u.items, u.doc.ops, u.doc.prov, u.mantidos, u.doc.ultima], [items, {}, {}, 0, null]);
  const ed = r.items.map((x) => (x.ticker === 'ENMO3' ? { ...x, qty: 250 } : x));
  eq('desfazer nao mexe no que voce alterou depois', [B.desfazerB3(r.doc, ed).items[0].qty, B.desfazerB3(r.doc, ed).mantidos], [250, 1]);
  eq('desfazer a segunda mantem a primeira', (() => { const a = B.aplicarB3(B.PROV_VAZIO, ler(base), [], [], {}, newId); const b = B.aplicarB3(a.doc, ler([m('+', '2026-06-01', 'Dividendo', EN, 1, 1, 9)]), [], [], {}, newId); const z = B.desfazerB3(b.doc, []); return [z.doc.ops.ENMO3.length, z.doc.prov, z.doc.ate]; })(), [2, {}, '2026-03-10']);
  // vendeu tudo
  const l3 = ler([...base, m('-', '2026-06-01', LIQ, EN, 200, 25, 5000)], { BAMO4: 1 }), d3 = B.juntar(B.PROV_VAZIO, l3).doc;
  const q3 = B.perguntas(B.provar(d3, l3.posicao), [meu], d3, true).find((x) => x.kind === 'zerou');
  eq('zerou: pergunta', [q3.tk, B.sugestaoB3(q3)], ['ENMO3', 'b3']);
  const r3 = B.aplicarB3(B.PROV_VAZIO, l3, [meu], [q3], {}, newId);
  eq('zerou: sai e volta no desfazer', [r3.items, B.desfazerB3(r3.doc, r3.items).items], [[], [meu]]);
  eq('grava sem campo indefinido', JSON.stringify(r.doc) === JSON.stringify(JSON.parse(JSON.stringify(r.doc))), true);

  // ---- tamanho: 7 anos, 20 papeis
  const muito = []; for (let t = 0; t < 20; t++) for (let i = 0; i < 84; i++) muito.push(m('+', `${2020 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}-15`, 'Rendimento', `AB${String.fromCharCode(65 + t)}D11 - X`, 10, 1, 10));
  const g = B.aplicarB3(B.PROV_VAZIO, ler(muito), [], [], {}, newId);
  eq('cabe num documento (1 MB)', JSON.stringify(g.doc).length < 300000, true);
  console.log('extrato B3: ' + ok + ' certos, ' + bad + ' falhas'); process.exit(bad ? 1 : 0);
})();
