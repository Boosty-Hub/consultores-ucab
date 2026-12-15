import { NextResponse, type NextRequest } from "next/server";
import { supa } from "@/lib/supabase/server";
import { perfilActual } from "@/lib/sesion";
import { paraCliente } from "@/lib/guardia";
import type { EntregableR } from "@/lib/informe-campos";
import { documentoWord, fechaHoraCaracas, nombreArchivo } from "@/lib/word";

/**
 * Word de una versión congelada para el equipo, en la forma que vería el cliente (sin notas internas; citas como se
 * publicaron). Queda en la bitácora de descargas y su id va en el pie.
 */
export async function GET(_req: NextRequest, ctx: RouteContext<"/p/[codigo]/informe/[id]/v/[n]/word">) {
  const { codigo, id, n } = await ctx.params;
  const yo = await perfilActual();
  if (!yo || yo.tipo !== "equipo") return new NextResponse("Sin acceso", { status: 403 });
  const s = await supa();
  const { data: p } = await s.schema("core").from("proyecto").select("id").eq("codigo", codigo.toUpperCase()).maybeSingle();
  if (!p) return new NextResponse("Proyecto no encontrado", { status: 404 });
  const e = s.schema("entregables");
  const { data: v } = await e.from("version").select("id, etiqueta, contenido, hash, congelado_en").eq("entregable_id", id).eq("proyecto_id", p.id).eq("numero", Number(n) || 0).maybeSingle();
  if (!v) return new NextResponse("Versión no encontrada", { status: 404 });
  const { data: pub } = await e.from("publicacion").select("id, con_citas, retirada_en").eq("version_id", v.id).maybeSingle();
  const { data: validada } = pub ? await e.rpc("publicacion_validada", { p_publicacion: pub.id }) : { data: false };
  const { data: d, error } = await e.from("descarga").insert({ proyecto_id: p.id, version_id: v.id, publicacion_id: pub?.id ?? null, perfil_id: yo.id, formato: "docx", origen: "equipo" }).select("id").single();
  if (error || !d) return new NextResponse("No se pudo registrar la descarga", { status: 403 });
  await s.schema("auditoria").rpc("registrar", { p_proyecto: p.id, p_accion: "informe_descargar_docx", p_objeto: "version", p_objeto_id: v.id, p_detalle: { descarga: d.id, etiqueta: v.etiqueta } });
  const doc = { ...paraCliente(v.contenido as EntregableR, pub?.con_citas ?? false), etiqueta: v.etiqueta, hash: v.hash, congelado_en: v.congelado_en };
  const buf = await documentoWord(doc, {
    encabezado: "Consultores UCAB · Uso interno del equipo",
    aviso: validada ? undefined : "Borrador para validación",
    pie: `Uso interno · ${doc.cliente ? `Preparado para ${doc.cliente} por Consultores UCAB` : "Consultores UCAB"} · ${v.etiqueta} · Descargado por ${yo.nombre} el ${fechaHoraCaracas(new Date())} · ID ${d.id}`,
  });
  return new NextResponse(new Uint8Array(buf), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(nombreArchivo(doc))}`,
      "Cache-Control": "private, no-store",
    },
  });
}
