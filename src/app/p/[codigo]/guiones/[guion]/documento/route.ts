import { NextResponse, type NextRequest } from "next/server";
import { supa } from "@/lib/supabase/server";

/**
 * Muestra el documento adjunto a un guion (HTML, PDF o imagen) a quien tenga sesión y acceso al proyecto (RLS).
 * Un HTML se sirve aislado: origen opaco (CSP sandbox) para que sus scripts no vean la sesión ni la plataforma.
 */
export async function GET(_req: NextRequest, ctx: RouteContext<"/p/[codigo]/guiones/[guion]/documento">) {
  const { guion } = await ctx.params;
  const s = await supa();
  const { data: g } = await s.schema("evidencia").from("guion").select("id, proyecto_id, documento_id").eq("id", guion).maybeSingle();
  if (!g?.documento_id) return new NextResponse("Este guion no tiene documento adjunto", { status: 404 });
  const { data: d } = await s.schema("evidencia").from("documento").select("id, archivo_path, nombre_archivo, mime").eq("id", g.documento_id).maybeSingle();
  if (!d) return new NextResponse("Documento no encontrado", { status: 404 });
  const { data: blob, error } = await s.storage.from("documentos").download(d.archivo_path);
  if (error || !blob) return new NextResponse("No se pudo leer el documento", { status: 500 });
  await s.schema("auditoria").rpc("registrar", { p_proyecto: g.proyecto_id, p_accion: "ver_documento_guion", p_objeto: "documento", p_objeto_id: d.id, p_detalle: { guion: g.id } });
  const mime = d.mime || (d.nombre_archivo.toLowerCase().endsWith(".html") ? "text/html" : "application/octet-stream");
  const esHtml = mime.startsWith("text/html");
  return new NextResponse(blob.stream(), {
    headers: {
      "Content-Type": esHtml ? "text/html; charset=utf-8" : mime,
      "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(d.nombre_archivo)}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      ...(esHtml ? { "Content-Security-Policy": "sandbox allow-scripts allow-popups; default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com data:; img-src data: blob:" } : {}),
    },
  });
}
