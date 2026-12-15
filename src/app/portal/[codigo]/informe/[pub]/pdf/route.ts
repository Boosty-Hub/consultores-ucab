import { NextResponse, type NextRequest } from "next/server";
import { supa } from "@/lib/supabase/server";
import { informePdf, piePdf, respuestaPdf } from "@/lib/pdf";
import type { DocVersion } from "@/lib/word";

/** PDF del entregable para el cliente, con marca según el estado y el id de la descarga en el pie. La base decide el acceso. */
export async function GET(_req: NextRequest, ctx: RouteContext<"/portal/[codigo]/informe/[pub]/pdf">) {
  const { pub } = await ctx.params;
  const s = await supa();
  const { data, error } = await s.schema("portal").rpc("descargar_pdf", { p_publicacion: pub });
  if (error || !data) return new NextResponse(error?.message ?? "Sin acceso", { status: 403 });
  const r = data as { descarga_id: number; descargado_por: string | null; validada: boolean; validada_en: string | null; documento: DocVersion };
  const doc = r.documento;
  const bytes = await informePdf(doc, {
    marca: r.validada ? undefined : "BORRADOR PARA VALIDACIÓN",
    pie: piePdf({ cliente: doc.cliente, etiqueta: doc.etiqueta ?? "", validadaEn: r.validada_en, quien: r.descargado_por, id: r.descarga_id }),
  });
  return respuestaPdf(bytes, `${doc.codigo} ${doc.etiqueta ?? ""} ${doc.titulo}`);
}
