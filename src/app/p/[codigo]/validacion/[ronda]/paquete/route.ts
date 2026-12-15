import { NextResponse, type NextRequest } from "next/server";
import { supa } from "@/lib/supabase/server";
import { perfilActual } from "@/lib/sesion";
import type { RondaDatos } from "@/lib/validacion-campos";
import { actaWord, fechaHoraCaracas } from "@/lib/word";

/** Acta (o paquete para Presidencia) en Word para el equipo. Cada descarga queda en la bitácora con su id en el pie. */
export async function GET(req: NextRequest, ctx: RouteContext<"/p/[codigo]/validacion/[ronda]/paquete">) {
  const { ronda } = await ctx.params;
  const yo = await perfilActual();
  if (!yo || yo.tipo !== "equipo") return new NextResponse("Sin acceso", { status: 403 });
  const s = await supa();
  const { data, error } = await s.schema("portal").rpc("ronda_datos", { p_ronda: ronda });
  if (error || !data) return new NextResponse("Ronda no encontrada", { status: 404 });
  const d = data as RondaDatos;
  const soloActa = req.nextUrl.searchParams.get("solo") === "acta";
  if (!soloActa && !(d.ronda.estado === "cerrada" && d.ronda.resultado === "validada")) return new NextResponse("El paquete está disponible cuando la ronda cierra validada", { status: 409 });
  const vf = d.version_final ?? d.version;
  const { data: reg, error: e2 } = await s.schema("entregables").from("descarga").insert({ proyecto_id: d.ronda.proyecto_id, version_id: vf.id, perfil_id: yo.id, formato: "docx", origen: "equipo" }).select("id").single();
  if (e2 || !reg) return new NextResponse("No se pudo registrar la descarga", { status: 403 });
  await s.schema("auditoria").rpc("registrar", { p_proyecto: d.ronda.proyecto_id, p_accion: soloActa ? "informe_descargar_acta" : "informe_descargar_paquete", p_objeto: "ronda", p_objeto_id: d.ronda.id, p_detalle: { descarga: reg.id, ronda: d.ronda.id } });
  const buf = await actaWord(d, !soloActa, {
    encabezado: "Consultores UCAB · Uso interno del equipo",
    pie: `Uso interno · ${d.proyecto.cliente ? `Preparado para ${d.proyecto.cliente} por Consultores UCAB` : "Consultores UCAB"} · ${vf.etiqueta} · Descargado por ${yo.nombre} el ${fechaHoraCaracas(new Date())} · ID ${reg.id}`,
  });
  return new NextResponse(new Uint8Array(buf), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(`${d.entregable.codigo}_${vf.etiqueta}_${soloActa ? "acta" : "paquete_Presidencia"}.docx`)}`,
      "Cache-Control": "private, no-store",
    },
  });
}
