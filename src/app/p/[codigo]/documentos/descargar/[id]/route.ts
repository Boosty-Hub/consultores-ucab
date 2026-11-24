import { NextResponse, type NextRequest } from "next/server";
import { supa } from "@/lib/supabase/server";

/** Descarga con URL firmada de 60 s, previa verificación por RLS, y registro en la bitácora. */
export async function GET(request: NextRequest, ctx: RouteContext<"/p/[codigo]/documentos/descargar/[id]">) {
  const { id } = await ctx.params;
  const s = await supa();
  const { data: d } = await s.schema("evidencia").from("documento").select("id, proyecto_id, archivo_path, nombre_archivo").eq("id", id).maybeSingle();
  if (!d) return new NextResponse("No encontrado", { status: 404 });
  const { data: url } = await s.storage.from("documentos").createSignedUrl(d.archivo_path, 60, { download: d.nombre_archivo });
  if (!url) return new NextResponse("No se pudo generar la descarga", { status: 500 });
  await s.schema("auditoria").rpc("registrar", { p_proyecto: d.proyecto_id, p_accion: "descargar_documento", p_objeto: "documento", p_objeto_id: d.id, p_detalle: {} });
  return NextResponse.redirect(url.signedUrl, { status: 303 });
}
