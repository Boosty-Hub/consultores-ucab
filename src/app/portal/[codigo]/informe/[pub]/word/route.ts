import { NextResponse, type NextRequest } from "next/server";
import { supa } from "@/lib/supabase/server";
import type { DocVersion } from "@/lib/word";
import { documentoWord, fechaHoraCaracas, nombreArchivo } from "@/lib/word";

/**
 * D9: Word de una versión publicada para la enlace y el comité. La base decide (portal.descargar_docx): solo si el PM
 * lo activó y el comité validó todas las secciones. Cada descarga queda en la bitácora y su id va en el pie.
 */
export async function GET(_req: NextRequest, ctx: RouteContext<"/portal/[codigo]/informe/[pub]/word">) {
  const { pub } = await ctx.params;
  const s = await supa();
  const { data, error } = await s.schema("portal").rpc("descargar_docx", { p_publicacion: pub });
  if (error || !data) return new NextResponse(error?.message ?? "Sin acceso", { status: 403 });
  const r = data as { descarga_id: number; descargado_por: string | null; validada_en: string | null; documento: DocVersion };
  const doc = r.documento;
  const validada = r.validada_en ? new Intl.DateTimeFormat("es-VE", { timeZone: "America/Caracas", day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date(r.validada_en)) : null;
  const buf = await documentoWord(doc, {
    pie: `Confidencial · ${validada ? `Versión validada por el comité el ${validada} · ` : ""}${doc.cliente ? `Preparado para ${doc.cliente} por Consultores UCAB` : "Consultores UCAB"} · ${doc.etiqueta ?? ""} · Descargado por ${r.descargado_por ?? "—"} el ${fechaHoraCaracas(new Date())} · ID ${r.descarga_id}`,
  });
  return new NextResponse(new Uint8Array(buf), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(nombreArchivo(doc))}`,
      "Cache-Control": "private, no-store",
    },
  });
}
