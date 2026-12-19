import { walletAddresses, walletKey } from "./addresses";
import { dayBR, financeSummary, type FinGroup } from "./financeMath";
import { accountBalance, debts, investFlows, type GastosSetup, type MonthDoc } from "./gastos";
import type { AppConfig, FinanceDoc, WalletDoc } from "./types";

// Patrimonio liquido = bens (cripto + investimentos, em R$) - dividas (emprestimos + faturas a vencer)
export type NetWorthDoc = {
  t: number;
  day: string; // AAAA-MM-DD (Brasilia)
  bens: number;
  dividas: number;
  net: number;
  byGroup: Record<FinGroup, number>;
  // acoes, FIIs e Tesouro: quantidade, preco do dia e preco medio (0 = nao informado), para separar compra de valorizacao
  itens?: Record<string, { g: FinGroup; q: number; p: number; c: number }>;
  partial?: string[]; // o que ficou de fora (ex.: cripto sem dolar)
};

// Foto do dia sem a carteira de cripto (membro que escolheu esconder cripto): o grafico bate com o liquido da tela
export function withoutCrypto(h: NetWorthDoc): NetWorthDoc {
  const c = (h.byGroup?.cripto ?? 0) + (h.byGroup?.dolar ?? 0);
  return c ? { ...h, bens: h.bens - c, net: h.net - c, byGroup: { ...h.byGroup, cripto: 0, dolar: 0 } } : h;
}

export function netWorth(cfg: AppConfig, fin: FinanceDoc | null, wallet: WalletDoc | null, months: Record<string, MonthDoc>, setup: GastosSetup): NetWorthDoc {
  const okWallet = wallet && wallet.address === walletKey(walletAddresses(cfg)) ? wallet : null;
  const s = financeSummary(cfg.finance ?? [], fin, okWallet, cfg.monthlyCost, accountBalance(months, setup)?.value, investFlows(months));
  const d = debts(months, setup);
  const partial = s.cryptoMissingFx ? ["cripto sem cotacao do dolar"] : [];
  const itens = Object.fromEntries(s.rows.filter((r) => !r.item.ignore && r.value !== null && r.price !== null && (r.item.qty ?? 0) > 0)
    .map((r) => [r.item.id, { g: r.group, q: r.item.qty!, p: r.price!, c: r.item.avg ?? 0 }]));
  // a receber (o que te devem) conta como bem
  return { t: Date.now(), day: dayBR(Date.now()), bens: s.total + d.recv, dividas: d.total, net: s.total + d.recv - d.total, byGroup: s.byGroup, itens, ...(partial.length ? { partial } : {}) };
}
