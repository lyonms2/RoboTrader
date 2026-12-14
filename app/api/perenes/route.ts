import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import { lerPerenes } from "@/lib/perenes";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const digest = (s: string) => createHash("sha256").update(s).digest();

// Recebe a lista gerada pelo agendador do GitHub (acoes-perenes.yml), com o mesmo CRON_SECRET do /api/cron, e grava no banco do dono.
// So troca a lista boa por outra conferida e mais nova. A resposta nao traz papeis: o log do GitHub e publico
export async function POST(req: Request) {
  const secret = process.env.CRON_SECRET ?? "";
  if (secret.length < 16 || !timingSafeEqual(digest(req.headers.get("authorization") ?? ""), digest(`Bearer ${secret}`))) return NextResponse.json({ error: "nao autorizado" }, { status: 401 });
  try {
    const texto = await req.text();
    const novo = texto.length < 900_000 ? lerPerenes(texto) : null; // limite de 1 MB por documento no banco
    const passam = novo?.lista.filter((x) => !x.cortes.length).length ?? 0;
    if (!novo || novo.lista.length < 60 || passam < 20) return NextResponse.json({ error: "lista incompleta: mantida a anterior", passam }, { status: 422 });
    const ref = adminDb().doc("config/perenes");
    const atual = lerPerenes(String((await ref.get()).data()?.json ?? ""));
    if (atual && novo.precos < atual.precos) return NextResponse.json({ error: `mais antiga que a atual (${atual.precos})` }, { status: 409 });
    await ref.set({ json: JSON.stringify(novo), at: Date.now() });
    return NextResponse.json({ ok: true, precos: novo.precos, empresas: novo.lista.length, passam });
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}
