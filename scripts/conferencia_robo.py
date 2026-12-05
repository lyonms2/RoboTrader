# Conferencia independente do backtest do robo (Python, sem usar o codigo do site). Resultado em docs/backtest-robo.md
# Rodar: python scripts/conferencia_robo.py  (baixa os candles diarios publicos da Binance na pasta do script)
import json, math, os, sys, time, urllib.request, random
sys.stdout.reconfigure(encoding="utf-8")
D = os.path.join(os.path.dirname(os.path.abspath(__file__)), ".cache-robo"); os.makedirs(D, exist_ok=True)
DAY = 86_400_000

def baixa(sym):
    arq = os.path.join(D, f"{sym}.json")
    if os.path.exists(arq): return json.load(open(arq))
    out, ini = [], 1483228800000
    while True:
        u = f"https://data-api.binance.vision/api/v3/klines?symbol={sym}&interval=1d&limit=1000&startTime={ini}"
        rows = json.load(urllib.request.urlopen(u, timeout=60))
        if not rows: break
        out += [[int(r[0]), float(r[1]), float(r[2]), float(r[3]), float(r[4])] for r in rows]
        ini = rows[-1][0] + DAY
        if len(rows) < 1000: break
    agora = time.time() * 1000
    out = [r for r in out if r[0] + DAY <= agora]
    json.dump(out, open(arq, "w")); return out

def sma(x, n):
    o = [None] * len(x); s = 0
    for i, v in enumerate(x):
        s += v
        if i >= n: s -= x[i - n]
        if i >= n - 1: o[i] = s / n
    return o
def wma(x, n):
    o = [None] * len(x); w = n * (n + 1) / 2
    for i in range(n - 1, len(x)):
        win = x[i - n + 1:i + 1]
        if any(v is None for v in win): continue
        o[i] = sum(v * (j + 1) for j, v in enumerate(win)) / w
    return o
def hma(x, n):
    a, b = wma(x, n // 2), wma(x, n)
    d = [2 * u - v if u is not None and v is not None else None for u, v in zip(a, b)]
    f = next(i for i, v in enumerate(d) if v is not None)
    return [None] * f + wma(d[f:], int(math.sqrt(n)))
def vol(x, n):
    r = [0] + [math.log(x[i] / x[i - 1]) for i in range(1, len(x))]
    o = [None] * len(x)
    for i in range(n, len(x)):
        w = r[i - n + 1:i + 1]; m = sum(w) / n
        o[i] = math.sqrt(sum((v - m) ** 2 for v in w) / n) * math.sqrt(365)
    return o

CACHE = {}
def expo(k, s_n, buf, h_n, reentry=False, band=2, vt=80, vw=30):
    key = (id(k), s_n, buf, h_n, reentry, band, vt, vw)
    if key in CACHE: return CACHE[key]
    c = [r[4] for r in k]; lo = [r[3] for r in k]
    m, h, v = sma(c, s_n), hma(c, h_n), vol(c, vw)
    st, mult, stop, prevdown = 0, 1, None, False
    out = []
    for i in range(len(c)):
        mi = m[i]
        if mi is not None:
            if c[i] > mi * (1 + buf / 100): st = 1
            elif c[i] < mi * (1 - buf / 100): st = 0
        hi, hp = h[i], (h[i - 1] if i else None)
        down = hi is not None and hp is not None and hi < hp
        turn = down and not prevdown
        bounce = mi is not None and c[i] > mi and lo[i] <= mi * (1 + band / 100)
        if st > 0 and not down: mult, stop = 1, None
        elif st == 0: mult, stop = 0, None
        else:
            if turn: mult, stop = 0, None
            if stop is not None and c[i] < stop: mult, stop = 0, None
            if reentry and mult == 0 and bounce: mult, stop = 0.5, lo[i]
        vi = v[i]
        ready = vi is not None and mi is not None and hi is not None
        out.append(st * min(1, vt / 100 / vi) * mult if ready and vi else 0)
        prevdown = down
    CACHE[key] = out
    return out

def stats(k, e, de=0, ate=10**15, fee=0.001, slip=0.0):
    """exposicao do fechamento anterior x retorno do dia; taxa (e deslizamento) sobre a mudanca de exposicao"""
    eq, prev, peak, mdd, trocas, rets = 1.0, 0.0, 1.0, 0.0, 0, []
    idx = [i for i in range(1, len(k)) if de <= k[i][0] < ate]
    for i in idx:
        x = e[i - 1]
        r = x * (k[i][4] / k[i - 1][4] - 1) - abs(x - prev) * (fee + slip)
        eq *= 1 + r; rets.append(r)
        if prev == 0 and x > 0: trocas += 1
        prev = x; peak = max(peak, eq); mdd = min(mdd, eq / peak - 1)
    anos = len(idx) / 365.25
    return {"cagr": eq ** (1 / anos) - 1 if anos > 0 else 0, "mdd": mdd, "total": eq - 1, "trocas": trocas, "rets": rets, "anos": anos}

def bh(k, de=0, ate=10**15):
    idx = [i for i in range(len(k)) if de <= k[i][0] < ate]
    c = [k[i][4] for i in idx]; peak, mdd = c[0], 0
    for v in c: peak = max(peak, v); mdd = min(mdd, v / peak - 1)
    anos = len(idx) / 365.25
    return {"cagr": (c[-1] / c[0]) ** (1 / anos) - 1, "mdd": mdd}

def nota(s): return -9 if s["trocas"] < 8 else s["cagr"] / max(0.1, -s["mdd"])
def sharpe(r): m = sum(r) / len(r); sd = math.sqrt(sum((x - m) ** 2 for x in r) / len(r)); return m / sd * math.sqrt(365) if sd else 0

GRADE = [(s, b, h) for s in (100, 120, 150, 180, 200, 250) for b in (0.5, 1, 2, 3, 4) for h in (50, 70, 100, 130, 160)]
ATUAL, NOVA = {"BTCUSDT": (150, 2, 100), "ETHUSDT": (150, 2, 100), "SOLUSDT": (150, 2, 100)}, {"BTCUSDT": (150, 2, 100), "ETHUSDT": (200, 1, 100), "SOLUSDT": (180, 1, 70)}
CORTE = 1719792000000  # 01/07/2024
pct = lambda v: f"{v * 100:+.0f}%"
R = {}
for sym in ("BTCUSDT", "ETHUSDT", "SOLUSDT"):
    k = baixa(sym)
    fim = k[-1][0] + DAY
    print(f"\n===== {sym}: {len(k)} dias, de {time.strftime('%d/%m/%Y', time.gmtime(k[0][0] / 1000))} a {time.strftime('%d/%m/%Y', time.gmtime(k[-1][0] / 1000))}")
    a, n = ATUAL[sym], NOVA[sym]
    linhas = {}
    for p in GRADE:
        e = expo(k, *p)
        linhas[p] = {"dentro": stats(k, e, 0, CORTE), "fora": stats(k, e, CORTE, fim), "tudo": stats(k, e)}
    def mostra(nome, p):
        L = linhas[p]
        print(f"  {nome:<22} tudo {pct(L['tudo']['cagr'])}/ano queda {pct(L['tudo']['mdd'])} sharpe {sharpe(L['tudo']['rets']):.2f} trocas {L['tudo']['trocas']:>3} | dentro {pct(L['dentro']['cagr'])} q {pct(L['dentro']['mdd'])} | fora {pct(L['fora']['cagr'])} q {pct(L['fora']['mdd'])} ({L['fora']['trocas']} trocas)")
    print(f"  segurar: tudo {pct(bh(k)['cagr'])}/ano queda {pct(bh(k)['mdd'])} | fora {pct(bh(k, CORTE, fim)['cagr'])} q {pct(bh(k, CORTE, fim)['mdd'])}")
    mostra(f"antiga {a}", a); mostra(f"nova {n}", n)
    ordem = sorted(GRADE, key=lambda p: -nota(linhas[p]["dentro"]))
    print(f"  posicao da nova na grade (nota dentro): {ordem.index(n) + 1}º de {len(GRADE)}; antiga {ordem.index(a) + 1}º")
    fora_ord = sorted(GRADE, key=lambda p: -nota(linhas[p]["fora"]))
    print(f"  posicao no periodo de fora: nova {fora_ord.index(n) + 1}º, antiga {fora_ord.index(a) + 1}º (fora, nota com >=8 trocas so p/ 'dentro')")
    # vizinhanca: quantas combinacoes vizinhas da nova tambem batem a antiga (estabilidade)
    def viz(p):
        S, B, H = (100, 120, 150, 180, 200, 250), (0.5, 1, 2, 3, 4), (50, 70, 100, 130, 160)
        out = []
        for ds in (-1, 0, 1):
            for db in (-1, 0, 1):
                for dh in (-1, 0, 1):
                    i, j, l = S.index(p[0]) + ds, B.index(p[1]) + db, H.index(p[2]) + dh
                    if (ds, db, dh) != (0, 0, 0) and 0 <= i < 6 and 0 <= j < 5 and 0 <= l < 5: out.append((S[i], B[j], H[l]))
        return out
    vz = viz(n)
    melhor = sum(1 for p in vz if linhas[p]["tudo"]["cagr"] / max(0.1, -linhas[p]["tudo"]["mdd"]) > linhas[a]["tudo"]["cagr"] / max(0.1, -linhas[a]["tudo"]["mdd"]))
    print(f"  vizinhos da nova ({len(vz)}): {melhor} tem retorno/queda melhor que a antiga no periodo todo")
    # walk-forward: a cada 1/jan escolhe pela nota dos anos anteriores (desde o inicio) e opera o ano seguinte
    anos = sorted({time.gmtime(r[0] / 1000).tm_year for r in k})
    wf_eq, wf_old, wf_nova, log = 1.0, 1.0, 1.0, []
    for y in anos[3:]:
        ini, fy = int(time.mktime((y, 1, 1, 0, 0, 0, 0, 0, 0)) * 1000) - time.timezone * 1000, int(time.mktime((y + 1, 1, 1, 0, 0, 0, 0, 0, 0)) * 1000) - time.timezone * 1000
        esc = max(GRADE, key=lambda p: nota(stats(k, expo(k, *p), 0, ini)))
        r = stats(k, expo(k, *esc), ini, fy)["total"]; ro = stats(k, expo(k, *a), ini, fy)["total"]; rn = stats(k, expo(k, *n), ini, fy)["total"]
        wf_eq *= 1 + r; wf_old *= 1 + ro; wf_nova *= 1 + rn
        log.append(f"{y}: escolheu {esc} {pct(r)} | antiga {pct(ro)} | nova {pct(rn)}")
    print("  walk-forward (escolhe com o passado, opera o ano seguinte):")
    for x in log: print("    " + x)
    print(f"    acumulado: walk-forward {pct(wf_eq - 1)} | antiga {pct(wf_old - 1)} | nova {pct(wf_nova - 1)}")
    # custos maiores
    for fee, slip in ((0.001, 0.0), (0.001, 0.002), (0.002, 0.003)):
        so, sn = stats(k, expo(k, *a), fee=fee, slip=slip), stats(k, expo(k, *n), fee=fee, slip=slip)
        print(f"  custo {fee * 100:.1f}%+{slip * 100:.1f}%: antiga {pct(so['cagr'])} q {pct(so['mdd'])} | nova {pct(sn['cagr'])} q {pct(sn['mdd'])}")
    # bootstrap em blocos de 30 dias no periodo de fora: chance de a nova render mais que a antiga
    if n != a:
        ro, rn = linhas[a]["fora"]["rets"], linhas[n]["fora"]["rets"]
        diff = [x - y for x, y in zip(rn, ro)]
        random.seed(1); B, N = 30, len(diff); ganhou = 0
        for _ in range(4000):
            s = 0
            for _ in range(N // B):
                j = random.randrange(0, N - B); s += sum(diff[j:j + B])
            ganhou += s > 0
        print(f"  bootstrap (blocos de 30 dias, fora da amostra): a nova rende mais em {ganhou / 40:.0f}% das simulacoes")
        dd = [x - y for x, y in zip(linhas[n]["tudo"]["rets"], linhas[a]["tudo"]["rets"])]
        ganhou = 0; N = len(dd)
        for _ in range(4000):
            s = 0
            for _ in range(N // B):
                j = random.randrange(0, N - B); s += sum(dd[j:j + B])
            ganhou += s > 0
        print(f"  bootstrap (blocos de 30 dias, periodo todo): a nova rende mais em {ganhou / 40:.0f}% das simulacoes")
    # retorno ano a ano
    ano_a, ano_n = [], []
    for y in anos:
        ini = int(time.mktime((y, 1, 1, 0, 0, 0, 0, 0, 0)) * 1000) - time.timezone * 1000; fy = int(time.mktime((y + 1, 1, 1, 0, 0, 0, 0, 0, 0)) * 1000) - time.timezone * 1000
        ano_a.append(stats(k, expo(k, *a), ini, fy)["total"]); ano_n.append(stats(k, expo(k, *n), ini, fy)["total"])
    print("  ano a ano (antiga / nova): " + " · ".join(f"{y} {pct(x)}/{pct(z)}" for y, x, z in zip(anos, ano_a, ano_n)))
    # janela de 1000 candles (o job de producao so baixa os ultimos 1000): sinal de hoje igual?
    e_full = expo(k, *n); e_1000 = expo(k[-1000:], *n)
    print(f"  producao (ultimos 1000 candles) x historico inteiro: exposicao de hoje {e_1000[-1]:.3f} x {e_full[-1]:.3f}; dias diferentes nos ultimos 300: {sum(1 for x, y in zip(e_1000[-300:], e_full[-300:]) if abs(x - y) > 1e-9)}")
    R[sym] = {"antiga": {kk: v for kk, v in linhas[a]["tudo"].items() if kk != "rets"}, "nova": {kk: v for kk, v in linhas[n]["tudo"].items() if kk != "rets"}}
json.dump(R, open(os.path.join(D, "resumo.json"), "w"), indent=1)
