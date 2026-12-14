# Acoes perenes, passo 1: baixa e compacta os dados oficiais. Uso: python scripts/perenes_dados.py PASTA [--novo]
# PASTA guarda ~1 GB de arquivos e NAO entra no repositorio. --novo baixa de novo os arquivos do ano corrente.
# Precos e volume: B3 (COTAHIST). Contas: CVM, Dados Abertos (DFP, ITR, FCA), licenca ODbL. Depois: perenes.py
import collections, csv, datetime, io, os, pickle, re, sys, time, unicodedata, urllib.request, zipfile
from concurrent.futures import ThreadPoolExecutor
sys.stdout.reconfigure(encoding="utf-8")
if len(sys.argv) < 2: sys.exit("informe a pasta de cache")
D = os.path.abspath(sys.argv[1]); os.makedirs(D, exist_ok=True)
HOJE = datetime.date.today().year; NOVO = "--novo" in sys.argv
CVM = "https://dados.cvm.gov.br/dados/CIA_ABERTA/DOC"
L = []
for y in range(2013, HOJE + 1): L.append((f"https://bvmf.bmfbovespa.com.br/InstDados/SerHist/COTAHIST_A{y}.ZIP", f"COTAHIST_A{y}.ZIP"))
for y in range(2010, HOJE + 1): L.append((f"{CVM}/DFP/DADOS/dfp_cia_aberta_{y}.zip", f"dfp_cia_aberta_{y}.zip"))
for y in range(2013, HOJE + 1): L.append((f"{CVM}/ITR/DADOS/itr_cia_aberta_{y}.zip", f"itr_cia_aberta_{y}.zip"))
for y in range(2010, HOJE + 1): L.append((f"{CVM}/FCA/DADOS/fca_cia_aberta_{y}.zip", f"fca_cia_aberta_{y}.zip"))
def f(x):
    u, n = x; p = os.path.join(D, n)
    if os.path.exists(p) and not (NOVO and str(HOJE) in n or NOVO and f"dfp_cia_aberta_{HOJE - 1}" in n): return
    for k in range(4):
        try:
            b = urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": "Mozilla/5.0"}), timeout=280).read()
            open(p, "wb").write(b); zipfile.ZipFile(p).namelist(); print(n, len(b) // 1000000, "MB", flush=True); return
        except Exception as e:
            err = e; time.sleep(4)
    if n == f"dfp_cia_aberta_{HOJE}.zip" and "404" in str(err): return  # comeco do ano: ninguem entregou ainda
    if not os.path.exists(p): raise SystemExit(f"FALHOU {n}: {err}")
    print("ficou o arquivo antigo:", n, err, flush=True)
with ThreadPoolExecutor(5) as ex: list(ex.map(f, L))
P = lambda n: os.path.join(D, n)
plain = lambda s: unicodedata.normalize("NFD", s.lower()).encode("ascii", "ignore").decode()
def linhas(zp, nome):
    if not os.path.exists(P(zp)): return
    z = zipfile.ZipFile(P(zp))
    if nome not in z.namelist(): return
    with z.open(nome) as f: yield from csv.DictReader(io.TextIOWrapper(f, "latin-1"), delimiter=";", quoting=csv.QUOTE_NONE)
if NOVO or not os.path.exists(P("precos.pkl")):
    s = {}
    for y in range(2013, HOJE + 1):
        z = zipfile.ZipFile(P(f"COTAHIST_A{y}.ZIP"))
        with z.open(z.namelist()[0]) as f:
            for b in f:
                if b[:2] != b"01" or b[10:12] != b"02" or b[24:27] != b"010": continue
                t = b[12:24].decode().strip()
                if not re.fullmatch(r"[A-Z][A-Z0-9]{3}([3-8]|11)", t): continue
                s.setdefault(t, []).append((int(b[2:10]), int(b[108:121]) / 100 / max(1, int(b[210:217])), int(b[170:188]) / 100))
        print(y, len(s), flush=True)
    # partes dos arquivos da B3 vem com os dias fora de ordem: ordenar sempre, e um registro por dia
    s = {t: [(d, *v) for d, v in sorted({x[0]: x[1:] for x in l}.items())] for t, l in s.items()}
    pickle.dump(s, open(P("precos.pkl"), "wb"))
# codigos por ano
cod = {}
for y in range(2010, HOJE + 1):
    n = 0
    for r in linhas(f"fca_cia_aberta_{y}.zip", f"fca_cia_aberta_valor_mobiliario_{y}.csv"):
        t = (r.get("Codigo_Negociacao") or "").strip().upper()
        if re.fullmatch(r"[A-Z][A-Z0-9]{3}([3-8]|11)", t): cod.setdefault(t[:4], {})[y] = r["CNPJ_Companhia"]; n += 1
    print("fca", y, n)
nomecia = {}
def lucro_ok(cd, d): return re.fullmatch(r"3\.\d\d", cd) and re.match(r"(lucro|prejuizo|resultado)", d) and re.search(r"periodo|exercicio", d) and not re.search(r"antes|por acao|continuad|descontinuad", d)
ehdiv = re.compile(r"dividend|capital proprio|capitais proprios|\bjcp\b|\bjscp\b|pagamentos? de proventos|proventos pagos|remuneracao (paga )?(a|aos|de) ?acionistas")
naodiv = re.compile(r"receb|nao controlador|nao-controlador|minoritari|a pagar|obrigac|obrig\.|debent|arrend|emprest|aumento|aporte|participacoes em|reversao|prescrit")
esc = lambda r: float(r["VL_CONTA"]) * (1e-3 if r["ESCALA_MOEDA"] == "MIL" else 1e-6)
dias = lambda a, b: (time.mktime(time.strptime(b, "%Y-%m-%d")) - time.mktime(time.strptime(a, "%Y-%m-%d"))) / 86400
luc, tri, div, bal = {}, {}, {}, {}
def doc(pref, y):
    z = f"{pref}_cia_aberta_{y}.zip"
    for tipo in ("ind", "con"):
        for r in linhas(z, f"{pref}_cia_aberta_DRE_{tipo}_{y}.csv"):
            if not r["ORDEM_EXERC"].startswith("Ú") or not re.fullmatch(r"3\.\d\d", r["CD_CONTA"]) or not lucro_ok(r["CD_CONTA"], plain(r["DS_CONTA"])): continue
            n = dias(r["DT_INI_EXERC"], r["DT_FIM_EXERC"]); alvo = tri if pref == "itr" and 85 <= n <= 95 else luc if pref == "dfp" and 350 <= n <= 380 else None
            nomecia[r["CNPJ_CIA"]] = r["DENOM_CIA"]
            if alvo is None: continue
            k = (r["CNPJ_CIA"], r["DT_FIM_EXERC"]); pr = (float(r["VL_CONTA"]) != 0, tipo == "con", int(r["VERSAO"]), r["CD_CONTA"])  # quem nao consolida entrega o consolidado zerado
            if k not in alvo or pr > alvo[k][0]: alvo[k] = (pr, esc(r))
        for g, q in (("BPP", r"2\.01\.04|2\.02\.01|2\.03"), ("BPA", r"1\.01\.01|1\.01\.02|1")):
            for r in linhas(z, f"{pref}_cia_aberta_{g}_{tipo}_{y}.csv"):
                if not re.fullmatch(q, r["CD_CONTA"]) or not r["ORDEM_EXERC"].startswith("Ú"): continue
                x = bal.setdefault((r["CNPJ_CIA"], r["DT_FIM_EXERC"]), {}); k = r["CD_CONTA"]; pr = (float(r["VL_CONTA"]) != 0, tipo == "con", int(r["VERSAO"]))
                if k not in x or pr > x[k][0]: x[k] = (pr, esc(r), plain(r["DS_CONTA"]))
        if pref == "dfp":
            for m in ("MI", "MD"):
                t = collections.defaultdict(dict)
                for r in linhas(z, f"dfp_cia_aberta_DFC_{m}_{tipo}_{y}.csv"):
                    if not r["ORDEM_EXERC"].startswith("Ú") or not r["CD_CONTA"].startswith("6.03"): continue
                    if not 350 <= dias(r["DT_INI_EXERC"], r["DT_FIM_EXERC"]) <= 380: continue
                    d = plain(r["DS_CONTA"]); k = (r["CNPJ_CIA"], r["DT_FIM_EXERC"]); t[k].setdefault(int(r["VERSAO"]), {})
                    if r["CD_CONTA"] != "6.03" and ehdiv.search(d) and not naodiv.search(d): t[k][int(r["VERSAO"])][r["CD_CONTA"]] = esc(r)
                for k, vs in t.items():
                    c = vs[max(vs)]; folha = {a: v for a, v in c.items() if not any(o != a and o.startswith(a + ".") for o in c)}
                    # o individual manda (o consolidado pode trazer socios de controladas); sem linha nenhuma = None, nao zero
                    v = max(0, -sum(folha.values())) if folha else None
                    if div.get(k) is None: div[k] = v
for y in range(2010, HOJE + 1): doc("dfp", y); print("dfp", y, flush=True)
for y in range(2013, HOJE + 1): doc("itr", y); print("itr", y, flush=True)
pickle.dump(dict(cod=cod, nome=nomecia, luc={k: v[1] for k, v in luc.items()}, tri={k: v[1] for k, v in tri.items()}, div=div, bal={k: {a: (b[1], b[2]) for a, b in x.items()} for k, x in bal.items()}), open(P("contas.pkl"), "wb"))
print("ok", len(luc), len(tri), len(div), len(bal))
