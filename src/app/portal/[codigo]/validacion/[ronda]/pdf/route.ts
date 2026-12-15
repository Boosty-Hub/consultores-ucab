import { NextResponse, type NextRequest } from "next/server";
import { supa } from "@/lib/supabase/server";
import { actaPdf, piePdf, respuestaPdf } from "@/lib/pdf";
import type { RondaDatos } from "@/lib/validacion-campos";

/** Acta de validación en PDF (o, con ?paquete=1, el paquete para Presidencia). La base decide el acceso y registra la descarga. */
export async function GET(req: NextRequest, ctx: RouteContext<"/portal/[codigo]/validacion/[ronda]/pdf">) {
  const { ronda } = await ctx.params;
  const paquete = req.nextUrl.searchParams.get("paquete") === "1";
  const s = await supa();
  const { data: reg, error } = await s.schema("portal").rpc("descargar_acta_pdf", { p_ronda: ronda, p_paquete: paquete });
  if (error || !reg) return new NextResponse(error?.message ?? "Sin acceso", { status: 403 });
  const { data } = await s.schema("portal").rpc("ronda_datos", { p_ronda: ronda });
  const d = data as RondaDatos;
  const r = reg as { descarga_id: number; descargado_por: string | null };
  const vf = d.version_final ?? d.version;
  const cerrada = d.ronda.estado === "cerrada";
  const bytes = await actaPdf(d, paquete, {
    marca: cerrada ? undefined : "BORRADOR",
    pie: piePdf({ cliente: d.proyecto.cliente, etiqueta: vf.etiqueta, validadaEn: cerrada && d.ronda.resultado === "validada" ? d.ronda.cerrada_en : null, quien: r.descargado_por, id: r.descarga_id }),
  });
  return respuestaPdf(bytes, `${d.entregable.codigo} ${vf.etiqueta} ${paquete ? "paquete Presidencia" : "acta"}`);
}
