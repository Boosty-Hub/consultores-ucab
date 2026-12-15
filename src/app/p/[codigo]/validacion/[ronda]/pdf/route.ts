import { NextResponse, type NextRequest } from "next/server";
import { supa } from "@/lib/supabase/server";
import { perfilActual } from "@/lib/sesion";
import { actaPdf, piePdf, respuestaPdf } from "@/lib/pdf";
import type { RondaDatos } from "@/lib/validacion-campos";

/** Acta (o paquete para Presidencia con ?paquete=1) en PDF para el equipo. Queda en la bitácora con su id en el pie. */
export async function GET(req: NextRequest, ctx: RouteContext<"/p/[codigo]/validacion/[ronda]/pdf">) {
  const { ronda } = await ctx.params;
  const yo = await perfilActual();
  if (!yo || yo.tipo !== "equipo") return new NextResponse("Sin acceso", { status: 403 });
  const s = await supa();
  const { data, error } = await s.schema("portal").rpc("ronda_datos", { p_ronda: ronda });
  if (error || !data) return new NextResponse("Ronda no encontrada", { status: 404 });
  const d = data as RondaDatos;
  const paquete = req.nextUrl.searchParams.get("paquete") === "1";
  const cerradaValidada = d.ronda.estado === "cerrada" && d.ronda.resultado === "validada";
  if (paquete && !cerradaValidada) return new NextResponse("El paquete está disponible cuando la ronda cierra validada", { status: 409 });
  const vf = d.version_final ?? d.version;
  const { data: reg, error: e2 } = await s.schema("entregables").from("descarga").insert({ proyecto_id: d.ronda.proyecto_id, version_id: vf.id, perfil_id: yo.id, formato: "pdf", origen: "equipo" }).select("id").single();
  if (e2 || !reg) return new NextResponse("No se pudo registrar la descarga", { status: 403 });
  await s.schema("auditoria").rpc("registrar", { p_proyecto: d.ronda.proyecto_id, p_accion: paquete ? "informe_descargar_paquete" : "informe_descargar_acta", p_objeto: "ronda", p_objeto_id: d.ronda.id, p_detalle: { descarga: reg.id, ronda: d.ronda.id, formato: "pdf" } });
  const bytes = await actaPdf(d, paquete, {
    marca: d.ronda.estado === "cerrada" ? undefined : "BORRADOR", encabezado: "Consultores UCAB · Uso interno del equipo",
    pie: piePdf({ interno: true, cliente: d.proyecto.cliente, etiqueta: vf.etiqueta, validadaEn: cerradaValidada ? d.ronda.cerrada_en : null, quien: yo.nombre, id: reg.id }),
  });
  return respuestaPdf(bytes, `${d.entregable.codigo} ${vf.etiqueta} ${paquete ? "paquete Presidencia" : "acta"}`);
}
