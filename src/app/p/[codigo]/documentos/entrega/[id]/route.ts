import { NextResponse, type NextRequest } from "next/server";
import { supa } from "@/lib/supabase/server";

/** El equipo revisa un archivo en cuarentena: URL firmada de 60 s, solo si la RLS deja leer la entrega. */
export async function GET(_request: NextRequest, ctx: RouteContext<"/p/[codigo]/documentos/entrega/[id]">) {
  const { id } = await ctx.params;
  const s = await supa();
  const { data: e } = await s.schema("portal").from("entrega").select("id, proyecto_id, archivo_path, nombre_archivo, estado").eq("id", id).maybeSingle();
  if (!e || e.estado !== "recibida") return new NextResponse("No encontrado o ya revisado", { status: 404 });
  const { data: url } = await s.storage.from("cuarentena").createSignedUrl(e.archivo_path, 60, { download: e.nombre_archivo });
  if (!url) return new NextResponse("No se pudo generar la descarga", { status: 403 });
  await s.schema("auditoria").rpc("registrar", { p_proyecto: e.proyecto_id, p_accion: "revisar_entrega", p_objeto: "entrega", p_objeto_id: e.id, p_detalle: {} });
  return NextResponse.redirect(url.signedUrl, { status: 303 });
}
