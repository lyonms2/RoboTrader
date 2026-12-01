"use client";
// Texto do PDF com a posicao de cada palavra. Roda so no navegador: o arquivo (e a senha) nao saem do aparelho.
// A biblioteca e grande: este arquivo so e carregado quando alguem escolhe um PDF
import type { Palavra } from "@/lib/faturaTexto";

export class PdfSenha extends Error { constructor(readonly errada: boolean) { super("senha"); } }

export async function lerPdf(buf: ArrayBuffer, senha?: string): Promise<Palavra[]> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs", import.meta.url).toString();
  // copia: o leitor fica com o buffer (precisamos dele de novo se pedir senha)
  const task = pdfjs.getDocument({ data: new Uint8Array(buf.slice(0)), ...(senha ? { password: senha } : {}) });
  let pdf: Awaited<typeof task.promise>;
  try { pdf = await task.promise; } catch (e) {
    if ((e as { name?: string }).name === "PasswordException") throw new PdfSenha((e as { code?: number }).code === 2);
    throw e;
  }
  const out: Palavra[] = [];
  try {
    for (let p = 1; p <= Math.min(pdf.numPages, 40); p++) {
      const page = await pdf.getPage(p);
      const [, , , top] = page.view;
      const tc = await page.getTextContent();
      for (const it of tc.items) {
        if (!("str" in it) || !it.str.trim()) continue;
        const x = it.transform[4], y = top - it.transform[5], h = it.height || Math.abs(it.transform[3]) || 8;
        // um pedaco pode trazer varias palavras: reparte a largura pelas letras
        const porLetra = it.width / Math.max(1, it.str.length);
        for (const m of it.str.matchAll(/\S+/g)) out.push({ p, x: x + m.index * porLetra, y, w: m[0].length * porLetra, h, s: m[0] });
      }
    }
  } finally { void task.destroy(); }
  return out;
}
