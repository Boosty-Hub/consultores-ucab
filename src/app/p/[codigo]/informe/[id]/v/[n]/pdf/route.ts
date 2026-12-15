import { NextResponse, type NextRequest } from "next/server";
import { supa } from "@/lib/supabase/server";
import { perfilActual } from "@/lib/sesion";
import { paraCliente } from "@/lib/guardia";
import type { EntregableR } from "@/lib/informe-campos";
import { informePdf, piePdf, respuestaPdf } from "@/lib/pdf";

/**
 * PDF de una versión congelada para el equipo, tal como la vería el cliente. Marca: sin publicar «BORRADOR · USO INTERNO»;
 * publicada sin validar «BORRADOR PARA VALIDACIÓN»; retirada «VERSIÓN NO VIGENTE»; validada, sin diagonal.
 */
export async function GET(_req: NextRequest, ctx: RouteContext<"/p/[codigo]/informe/[id]/v/[n]/pdf">) {
  const { codigo, id, n } = await ctx.params;
  const yo = await perfilActual();
  if (!yo || yo.tipo !== "equipo") return new NextResponse("Sin acceso", { status: 403 });
  const s = await supa();
  const { data: p } = await s.schema("core").from("proyecto").select("id").eq("codigo", codigo.toUpperCase()).maybeSingle();
  if (!p) return new NextResponse("Proyecto no encontrado", { status: 404 });
  const e = s.schema("entregables");
  const { data: v } = await e.from("version").select("id, etiqueta, contenido, hash, congelado_en").eq("entregable_id", id).eq("proyecto_id", p.id).eq("numero", Number(n) || 0).maybeSingle();
  if (!v) return new NextResponse("Versión no encontrada", { status: 404 });
  const [{ data: pub }, { data: validadaEn }] = await Promise.all([
    e.from("publicacion").select("id, con_citas, retirada_en").eq("version_id", v.id).maybeSingle(),
    e.rpc("validada_en", { p_version: v.id }),
  ]);
  const { data: d, error } = await e.from("descarga").insert({ proyecto_id: p.id, version_id: v.id, publicacion_id: pub?.id ?? null, perfil_id: yo.id, formato: "pdf", origen: "equipo" }).select("id").single();
  if (error || !d) return new NextResponse("No se pudo registrar la descarga", { status: 403 });
  await s.schema("auditoria").rpc("registrar", { p_proyecto: p.id, p_accion: "informe_descargar_pdf", p_objeto: "version", p_objeto_id: v.id, p_detalle: { descarga: d.id, etiqueta: v.etiqueta } });
  const doc = { ...paraCliente(v.contenido as EntregableR, pub?.con_citas ?? false), etiqueta: v.etiqueta, hash: v.hash, congelado_en: v.congelado_en };
  const marca = validadaEn ? undefined : !pub ? "BORRADOR · USO INTERNO" : pub.retirada_en ? "VERSIÓN NO VIGENTE" : "BORRADOR PARA VALIDACIÓN";
  const bytes = await informePdf(doc, {
    marca, encabezado: "Consultores UCAB · Uso interno del equipo",
    pie: piePdf({ interno: true, cliente: doc.cliente, etiqueta: v.etiqueta, validadaEn: validadaEn as string | null, quien: yo.nombre, id: d.id }),
  });
  return respuestaPdf(bytes, `${doc.codigo} ${v.etiqueta} ${doc.titulo}`);
}
