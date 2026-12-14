# Acoes perenes, passo 2: filtro de pouca oscilacao com proventos, teste com dados da epoca e arquivo para a tela do dono.
# Uso: python scripts/perenes.py PASTA [SAIDA.json]   (PASTA preparada por perenes_dados.py)
# O arquivo gerado NAO entra no repositorio nem no log (publicos): o agendador envia para /api/perenes e ele fica so no banco do dono.
# Regra: liquidez >= R$ 13 mi/dia (corrigida no passado); saem ano sem provento nos ultimos 4, prejuizo no ultimo trimestre,
# 10% de lucro mais instavel (5 anos), 10% mais endividadas (divida liquida / patrimonio) e quem pagou menos de 30% do lucro;
# ordem da menor para a maior oscilacao em 12 meses; as 10 primeiras, pesos iguais, revisao no 1o pregao de dezembro
import bisect, collections, datetime, json, math, os, pickle, re, statistics as st, sys, time, urllib.parse, urllib.request
sys.stdout.reconfigure(encoding="utf-8")
if len(sys.argv) < 2: sys.exit("informe a pasta preparada por perenes_dados.py")
D = os.path.abspath(sys.argv[1]); P = lambda *n: os.path.join(D, *n)
S = pickle.load(open(P("precos.pkl"), "rb")); C = pickle.load(open(P("contas.pkl"), "rb"))
FIM = int(time.time()) // 86400 * 86400 + 86400; VELHO = os.path.getmtime(P("precos.pkl"))  # cotacoes mais velhas que os precos da B3 sao baixadas de novo
velho = lambda p: not os.path.exists(p) or os.path.getmtime(p) < VELHO
cod = C["cod"]
# codigos que a companhia nunca informou a CVM (antigos) ou digitou errado no cadastro
FIXO = {"AEDU": "04.310.392/0001-46", "ALLL": "02.387.241/0001-60", "AMAR": "61.189.288/0001-89", "BBTG": "30.306.294/0001-45", "BPAC": "30.306.294/0001-45", "BISA": "07.700.557/0001-84",
        "BRPR": "06.977.751/0001-49", "CMIN": "08.902.291/0001-15", "CRUZ": "33.009.911/0001-39", "CSNA": "33.042.730/0001-04", "CTIP": "09.358.105/0001-91", "GETI": "02.998.609/0001-27",
        "IMCH": "08.936.792/0001-12", "KROT": "02.800.026/0001-40", "MBRF": "03.853.896/0001-40", "RUMO": "71.550.388/0001-42", "SMLE": "15.912.764/0001-20",
        **{r: c for r, n in (("TBLE", "ENGIE BRASIL ENERGIA"), ("ARTR", "ARTERIS"), ("DMMO", "DOMMO")) for c, x in C["nome"].items() if n in x.upper()}}
for r_, c_ in FIXO.items():
    if c_ not in C["nome"]: print("sem dados na CVM:", r_, c_)
    cod[r_] = {0: c_}
def por_ano(m):
    """exercicio pelo ano em que termina; quem fecha em marco (safra) fica com o exercicio do ano anterior"""
    out = {}
    for (c, d), v in sorted(m.items(), key=lambda x: x[0][1]):
        y = int(d[:4]); out[(c, y - 1 if d[5:7] <= "06" else y)] = v
    return out
LUC, DIV = por_ano(C["luc"]), por_ano(C["div"])
def cnpj(t, ano):
    m = cod.get(t[:4])
    if not m: return None
    a = [y for y in m if y <= ano] or sorted(m)[:1]
    return m[max(a)]
DIAS = sorted({d for d, _, _ in S["PETR4"]}); POS = {d: i for i, d in enumerate(DIAS)}
porcnpj = collections.defaultdict(set)
for t in S:
    for c in set((cod.get(t[:4]) or {}).values()): porcnpj[c].add(t)
SUC = {"BVMF3": "B3SA3", "CTIP3": None, "VVAR11": None, "BBTG11": "BPAC11", "SMLE3": "SMLS3", "GETI4": "TIET11", "VIVT4": "VIVT3", "ELET6": None, "SUZB5": "SUZB3"}
def sucessor(t):
    """papel que continuou a mesma acao com outro codigo"""
    if t in SUC: return SUC[t]
    fim = S[t][-1]
    if fim[0] >= DIAS[-8]: return None
    best = None
    for u in {x for c in set((cod.get(t[:4]) or {}).values()) for x in porcnpj[c]} - {t}:
        ini = S[u][0]
        if ini[0] >= fim[0] and POS.get(ini[0], 10**9) - POS.get(fim[0], 0) <= 8 and u[4:] == t[4:] and abs(ini[1] / fim[1] - 1) < 0.2: best = u
    return best
def yahoo(t):
    p = P("yahoo", t + ".json"); os.makedirs(P("yahoo"), exist_ok=True)
    if velho(p):
        d = b"{}"
        for k in range(3):
            try:
                d = urllib.request.urlopen(urllib.request.Request(f"https://query1.finance.yahoo.com/v8/finance/chart/{t}.SA?period1=1325376000&period2={FIM}&interval=1d&events=div", headers={"User-Agent": "Mozilla/5.0"}), timeout=40).read(); break
            except Exception as e:
                if "404" in str(e): break
                time.sleep(2)
        open(p, "wb").write(d); time.sleep(0.2)
    try:
        r = json.load(open(p, encoding="utf-8"))["chart"]["result"][0]
        a = {int(time.strftime("%Y%m%d", time.gmtime(x))): y for x, y in zip(r["timestamp"], r["indicators"]["adjclose"][0]["adjclose"]) if y and y > 0}
        dia = lambda x: int(time.strftime("%Y%m%d", time.gmtime(x)))
        dv = sorted((dia(x["date"]), x["amount"]) for x in r.get("events", {}).get("dividends", {}).values() if x["amount"] > 0)
        return a, dv, {dia(x): y for x, y in zip(r["timestamp"], r["indicators"]["quote"][0]["close"]) if y and y > 0}
    except Exception: return {}, [], {}
MEM = {}
def total(t):
    """serie de retorno total: {dia: indice}, e se tem proventos"""
    if t in MEM: return MEM[t]
    cad = [t]
    while (u := sucessor(cad[-1])) and u not in cad: cad.append(u)
    raw = []
    for k, x in enumerate(cad):
        for d, p, _ in S[x]:
            if not raw or d > raw[-1][0]: raw.append((d, p, k))
    y, dv, cl = yahoo(cad[-1])
    # retornos: do Yahoo quando ele cobre o dia e nao briga com o preco oficial; senao preco oficial, sem proventos
    idx, v, com, n = {}, 100.0, 0, 0; ant = None
    for d, p, k in raw:
        if ant:
            ro = p / ant[1] - 1; ry = y[d] / y[ant[0]] - 1 if d in y and ant[0] in y else None
            if ry is not None and (abs(ry - ro) < 0.25 or abs(ro) > 0.15 and abs(ry) < abs(ro)): r = ry; com += 1
            elif abs(ro) > 0.35:  # desdobramento ou grupamento sem registro: nao conta como ganho ou perda
                f = p / ant[1]; m = min((abs(f * q - 1), f * q) for q in (2, 3, 4, 5, 6, 8, 10, 15, 20, 25, 30, 40, 50, 60, 100, .5, 1/3, .25, .2, .125, .1, .05, .02, .01)); r = m[1] - 1 if m[0] < 0.12 else ro
            else: r = ro
            v *= 1 + r; n += 1
        idx[d] = v; ant = (d, p)
    MEM[t] = (idx, com / max(1, n), {d // 10000 for d, _ in dv}, dv, cl)
    return MEM[t]
iso = lambda d: f"{d // 10000}-{d // 100 % 100:02d}-{d % 100:02d}"
def carteira(hoje, liqmin=13e6, n=10, divida="dlpl", tudo=False):
    """o que se sabia em 'hoje' (dia do pregao). Trimestre disponivel 45 dias depois; anual ate 31/3"""
    i = POS[hoje]; j = i - 250; ini = DIAS[j]; ano = hoje // 10000; md = hoje % 10000
    qfim = (f"{ano}-09-30" if md >= 1115 else f"{ano}-06-30" if md >= 815 else f"{ano}-03-31" if md >= 516 else f"{ano-1}-12-31")
    ua = ano - 1 if md >= 401 else ano - 2  # ultimo exercicio publicado
    lim = liqmin * 1.055 ** (ano - 2026)
    cand = {}
    for t, s in S.items():
        if not cod.get(t[:4]) or s[-1][0] < hoje or s[0][0] > ini: continue
        a = bisect.bisect_left(s, (ini,)); b = bisect.bisect_right(s, (hoje, 1e18))
        w = s[a:b]
        if len(w) < 225: continue
        lq = sum(x[2] for x in w) / 250
        if lq < lim: continue
        c = cnpj(t, ano)
        if not c: continue
        if c in cand and cand[c][1] >= lq: continue
        cand[c] = (t, lq, c)
    out = []
    for t, lq, c in cand.values():
        idx = total(t)[0]
        w = [idx[d] for d in DIAS[j:i + 1] if d in idx]
        rd = [math.log(b / a) for a, b in zip(w, w[1:])]; vol, v60 = (st.pstdev(q) * math.sqrt(252) for q in (rd, rd[-60:]))
        dq = C["tri"].get((c, qfim)) if not qfim.endswith("12-31") else None
        ds = [DIV.get((c, y)) for y in range(ua - 3, ua + 1)]
        ls = [LUC.get((c, y)) for y in range(ua - 4, ua + 1)]; l2 = [x for x in ls if x is not None]
        inst = st.pstdev(l2) / abs(st.mean(l2)) if len(l2) >= 4 and st.mean(l2) else None
        b = C["bal"].get((c, qfim)) or C["bal"].get((c, f"{ua}-12-31")) or {}
        g = "2.01.04" in b and "emprest" in b["2.01.04"][1]; alav = None
        if g:
            bruta = b["2.01.04"][0] + b.get("2.02.01", (0,))[0]; pl = b.get("2.03", (0,))[0]; at = b.get("1", (0,))[0]
            alav = ((bruta - b.get("1.01.01", (0,))[0] - b.get("1.01.02", (0,))[0]) / pl if pl > 0 else 99) if divida == "dlpl" else (bruta / at if at > 0 else 99)
        pay = ds[-1] / ls[-1] if ds[-1] is not None and ls[-1] and ls[-1] > 0 else None
        # pagou no ano: saiu do caixa (CVM) ou teve data ex (Yahoo); None = nenhuma das fontes diz
        pg = total(t)[2]; pagou = [True if (v or 0) > 0 or y in pg else None if v is None else False for v, y in zip(ds, range(ua - 3, ua + 1))]
        out.append(dict(pagou=pagou, t=t, c=c, vol=vol, v60=v60, tri=dq, ds=ds, inst=inst, alav=alav, pay=pay, ls=ls, liq=lq))
    corte = lambda k: sorted(x[k] for x in out if x[k] is not None)
    ci, ca = (q[int(len(q) * .9)] if q else 9e9 for q in (corte("inst"), corte("alav")))
    for x in out:
        m = x["cortes"] = []
        if None in x["pagou"] and False not in x["pagou"] or x["inst"] is None or x["ls"][-1] is None or x["ds"][-1] is None: m.append("semdado")
        if False in x["pagou"]: m.append("provento")
        if x["tri"] is not None and x["tri"] <= 0: m.append("prejuizo")
        if x["inst"] is not None and x["inst"] >= ci: m.append("instavel")
        if x["alav"] is not None and x["alav"] >= ca: m.append("divida")
        if x["ls"][-1] is not None and x["ds"][-1] is not None and (x["pay"] is None or x["pay"] < .3): m.append("payout")
    out.sort(key=lambda x: x["vol"])
    if tudo: return out, ci, ca, qfim, ua
    return [x for x in out if not x["cortes"]][:n]
def pago(t, a, z):
    """proventos brutos por acao com data ex em (a, z] e o preco em a e em z, tudo ja ajustado a desdobramentos"""
    _, _, _, dv, cl = total(t); px = lambda d: next((cl[q] for q in range(POS[d], max(0, POS[d] - 10), -1) for q in [DIAS[q]] if q in cl), None)
    return [v for d, v in dv if a < d <= z], px(a), px(z)
def renda(x, hoje):
    """proventos dos ultimos 12 meses e dos 2 periodos de 12 meses anteriores, sobre o preco de hoje"""
    ate = lambda k: next(d for d in reversed(DIAS) if d <= hoje - 10000 * k)
    p = [pago(x["t"], ate(k + 1), ate(k)) for k in range(3)]; px = p[0][2]
    return dict(dpa=r(sum(p[0][0])), dys=[r(sum(q[0]) / px) if px else 0 for q in p])
def rodar(datas, escolha, custo=0.002):
    """curva diaria. Pesos iguais na revisao, sem mexer no meio do caminho. custo por lado sobre o que troca"""
    v, curva, ant, giro = 1.0, {}, {}, []
    for k, d0 in enumerate(datas):
        d1 = datas[k + 1] if k + 1 < len(datas) else DIAS[-1]
        ts = [x["t"] for x in escolha(d0)]
        if not ts: ts = []
        novo = {t: 1 / len(ts) for t in ts}
        g = sum(abs(novo.get(t, 0) - ant.get(t, 0)) for t in set(novo) | set(ant)); giro.append(g / 2); v *= 1 - g * custo
        base = {t: next(total(t)[0][d] for d in reversed(DIAS[:POS[d0] + 1]) if d in total(t)[0]) for t in ts}; ult = dict.fromkeys(ts, 1.0)
        for d in DIAS[POS[d0]:POS[d1] + 1]:
            for t in ts:
                x = total(t)[0].get(d)
                if x: ult[t] = x / base[t]
            curva[d] = v * sum(novo[t] * ult[t] for t in ts)
        tot = sum(novo[t] * ult[t] for t in ts); ant = {t: novo[t] * ult[t] / tot for t in ts}; v *= tot
    return curva, sum(giro[1:]) / max(1, len(giro) - 1)
def medir(c, a=None, b=None):
    ds = [d for d in sorted(c) if (not a or d >= a) and (not b or d <= b)]; x = [c[d] for d in ds]
    anos = (time.mktime(time.strptime(str(ds[-1]), "%Y%m%d")) - time.mktime(time.strptime(str(ds[0]), "%Y%m%d"))) / 86400 / 365.25
    def q(v):
        p = m = 0
        for y in v: p = max(p, y); m = min(m, y / p - 1)
        return m
    mes = {}
    for d in ds: mes[d // 100] = c[d]
    r = [math.log(b / a) for a, b in zip(x, x[1:])]
    return dict(aa=(x[-1] / x[0]) ** (1 / anos) - 1, qd=q(x), qm=q([x[0]] + list(mes.values())), vol=st.pstdev(r) * math.sqrt(252))
def ano_a_ano(c):
    u = {}
    for d in sorted(c): u[d // 10000] = c[d]
    k = sorted(u); pri = c[min(c)]; return {y: u[y] / (u[y - 1] if y - 1 in u else pri) - 1 for y in k}
def primeiro(y, m): return next(d for d in DIAS if d >= y * 10000 + m * 100 + 1)
def indice(sym):
    p = P("yahoo", sym.strip("^") + "_i.json")
    if velho(p): open(p, "wb").write(urllib.request.urlopen(urllib.request.Request(f"https://query1.finance.yahoo.com/v8/finance/chart/{urllib.parse.quote(sym)}?period1=1072915200&period2={FIM}&interval=1d", headers={"User-Agent": "Mozilla/5.0"}), timeout=40).read())
    r = json.load(open(p, encoding="utf-8"))["chart"]["result"][0]; a = r["indicators"]["adjclose"][0]["adjclose"]
    return {int(time.strftime("%Y%m%d", time.gmtime(x))): y for x, y in zip(r["timestamp"], a) if y}
def cdi_mensal():
    """CDI de cada mes fechado (SGS 4391). O BCB sai do ar as vezes: vale o ultimo download e, sem ele, cdi_mensal.json, do repositorio"""
    p = P("cdi.json")
    if velho(p):
        u = f"https://api.bcb.gov.br/dados/serie/bcdata.sgs.4391/dados?formato=json&dataInicial=01/12/2014&dataFinal={time.strftime('%d/%m/%Y')}"
        for k in range(4):
            try: d = urllib.request.urlopen(u, timeout=60).read(); json.loads(d)[-1]["valor"]; open(p, "wb").write(d); break
            except Exception as e: print("BCB:", e, flush=True); time.sleep(5 * 3 ** k)
    M = {int(k): v for k, v in json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "cdi_mensal.json"))).items()}
    if os.path.exists(p):  # o mes em que o arquivo foi baixado ainda estava aberto: fica de fora
        aberto = int(time.strftime("%Y%m", time.gmtime(os.path.getmtime(p))))
        M.update({m: float(x["valor"]) / 100 for x in json.load(open(p)) for m in [int(x["data"][6:] + x["data"][3:5])] if m < aberto})
    print("CDI ate", max(M)); return M
r = lambda v, d=4: None if v is None else round(v, d)
if __name__ == "__main__":
    hoje = DIAS[-1]; dez = [primeiro(y, 12) for y in range(2014, hoje // 10000 + 1) if any(d // 100 == y * 100 + 12 for d in DIAS)]
    A, giro = rodar(dez, carteira); ini = min(A)
    ib = {d: v for d, v in indice("^BVSP").items() if d >= ini}
    M = cdi_mensal(); cont = collections.Counter(d // 100 for d in DIAS); ult = max(M); cdi = {}; v = 1.0
    for d in DIAS:  # taxa do mes repartida pelos pregoes; mes em andamento usa a do mes fechado
        if d < ini: continue
        cdi[d] = v; m = d // 100; k = m if m < hoje // 100 and m in M else max(x for x in M if x < hoje // 100)
        v *= (1 + M[k]) ** (1 / (cont[m] if m < hoje // 100 else 21))
    cs = {"perenes": A, "ibovespa": ib, "cdi": cdi}; meio = primeiro(hoje // 10000 - 6, 12)
    fecho = lambda c: {d // 100: c[d] for d in sorted(c)}
    def pior_mes(c): f = list(fecho(c).values()); return min(b / a - 1 for a, b in zip(f, f[1:]))
    res = {k: dict(aa=r(medir(c)["aa"]), seis=r(medir(c, meio)["aa"]), mes=r(pior_mes(c)), queda=r(medir(c)["qd"])) for k, c in cs.items()}
    an = {k: ano_a_ano(c) for k, c in cs.items()}; anos = [y for y in an["perenes"] if y > ini // 10000]
    meses = sorted(set.intersection(*(set(fecho(c)) for c in cs.values()))); f = {k: fecho(c) for k, c in cs.items()}; b0 = {k: c[min(c)] for k, c in cs.items()}
    # quanto as 10 pagaram em cada ano da carteira, sobre o preco do dia da revisao (so papeis com proventos conhecidos)
    prov = []
    for a, z in zip(dez, dez[1:]):
        l = [sum(q[0]) / q[1] for q in (pago(x["t"], a, z) for x in carteira(a)) if q[1]]
        if l: prov.append(dict(a=z // 10000, v=r(sum(l) / len(l)), n=len(l)))
    out, ci, ca, qfim, ua = carteira(hoje, tudo=True)
    doc = dict(gerado=datetime.date.today().isoformat(), precos=iso(hoje), trimestre=qfim, exercicio=ua, corteInst=r(ci, 3), corteDiv=r(ca, 3), liqMin=13,
        revisao=dict(data=iso(dez[-1]), papeis=[x["t"] for x in carteira(dez[-1])]),
        lista=[dict(t=x["t"], vol=r(x["vol"]), v60=r(x["v60"]), liq=r(x["liq"] / 1e6, 1), pay=r(x["pay"]), inst=r(x["inst"], 3), div=None if x["alav"] is None else r(x["alav"], 3), tri=r(x["tri"], 1), pagou=x["pagou"].count(True), cortes=x["cortes"], **renda(x, hoje)) for x in out],
        teste=dict(de=iso(ini), ate=iso(hoje), seisDe=iso(meio), giro=r(giro, 2), resumo=res, prov=prov, anos=[dict(a=y, **{k: r(an[k][y]) for k in cs}) for y in anos],
            meses=[dict(m=f"{m // 100}-{m % 100:02d}", **{k: r(f[k][m] / b0[k]) for k in cs}) for m in meses]))
    saida = sys.argv[2] if len(sys.argv) > 2 else P("perenes.json")
    json.dump(doc, open(saida, "w", encoding="utf-8"), ensure_ascii=False)
    print("precos", doc["precos"], "| liquidas", len(doc["lista"]), "| passam", sum(not x["cortes"] for x in doc["lista"])); print(json.dumps(res))
