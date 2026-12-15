import { NextResponse, type NextRequest } from "next/server";
import { supa } from "@/lib/supabase/server";
import type { RondaDatos } from "@/lib/validacion-campos";
import { actaWord, fechaHoraCaracas } from "@/lib/word";

/** Paquete para Presidencia en Word (acta + resumen + entregable validado). La base decide quién y cuándo, y lo registra. */
export async function GET(_req: NextRequest, ctx: RouteContext<"/portal/[codigo]/validacion/[ronda]/paquete">) {
  const { ronda } = await ctx.params;
  const s = await supa();
  const { data: reg, error } = await s.schema("portal").rpc("descargar_paquete", { p_ronda: ronda });
  if (error || !reg) return new NextResponse(error?.message ?? "Sin acceso", { status: 403 });
  const { data } = await s.schema("portal").rpc("ronda_datos", { p_ronda: ronda });
  const d = data as RondaDatos;
  const r = reg as { descarga_id: number; descargado_por: string | null };
  const vf = d.version_final ?? d.version;
  const buf = await actaWord(d, true, {
    pie: `Confidencial · Versión validada por el comité · ${d.proyecto.cliente ? `Preparado para ${d.proyecto.cliente} por Consultores UCAB` : "Consultores UCAB"} · ${vf.etiqueta} · Descargado por ${r.descargado_por ?? "—"} el ${fechaHoraCaracas(new Date())} · ID ${r.descarga_id}`,
  });
  return new NextResponse(new Uint8Array(buf), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(`${d.entregable.codigo}_${vf.etiqueta}_paquete_Presidencia.docx`)}`,
      "Cache-Control": "private, no-store",
    },
  });
}
