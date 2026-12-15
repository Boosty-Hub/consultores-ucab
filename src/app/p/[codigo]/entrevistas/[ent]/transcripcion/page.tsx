import Link from "next/link";
import { notFound } from "next/navigation";
import { Aviso } from "@/components/Aviso";
import { supa } from "@/lib/supabase/server";
import { mascaraDe } from "@/lib/nombres";
import { mmss } from "@/lib/ingesta";
import { IMPACTOS, TIPOS_HALLAZGO, dimensionesDe, etiquetaDimension, proyectoPorCodigo, rolEnProyecto } from "@/lib/datos";
import { catalogosEvidencia } from "@/lib/evidencia";
import { LectorTranscripcion, type SegmentoL } from "./Lector";

const ROLES: Record<string, string> = { E: "Persona entrevistada", C: "Consultor", O: "Otro" };

/**
 * Lector de la transcripción (con la máscara de nombres): buscar, ubicar el minuto y crear un hallazgo con la cita ya
 * anclada al segmento. Es el camino para armar el banco de hallazgos desde la fuente, con o sin IA.
 */
export default async function Transcripcion({ params, searchParams }: PageProps<"/p/[codigo]/entrevistas/[ent]/transcripcion">) {
  const { codigo, ent } = await params;
  const sp = await searchParams;
  const p = await proyectoPorCodigo(codigo);
  const rol = await rolEnProyecto(p.id);
  if (rol === "coordinacion") return <div className="card p-6 text-sm text-muted">La transcripción es evidencia de entrevistas: tu rol (coordinación) no tiene acceso.</div>;
  const s = await supa();
  const ev = s.schema("evidencia");
  const { data: e } = await ev.from("entrevista").select("id, codigo, area_id, nivel").eq("codigo", ent.toUpperCase()).eq("proyecto_id", p.id).maybeSingle();
  if (!e) notFound();
  const volverA = `/p/${p.codigo}/entrevistas/${e.codigo}`;
  const { data: ing } = await ev.from("ingesta").select("id, hablantes").eq("entrevista_id", e.id).eq("estado", "mapeada").order("creado_en", { ascending: false }).limit(1).maybeSingle();
  if (!ing) {
    return <div className="card flex flex-col gap-2 p-6 text-sm text-muted"><p>Esta entrevista todavía no tiene una transcripción con los roles asignados.</p><Link href={volverA} className="text-accent">Volver a la entrevista</Link></div>;
  }
  // PostgREST entrega como mucho 1000 filas por consulta: la transcripción se lee por páginas.
  const leerSegmentos = async () => {
    const out: { id: number; idx: number; inicio_s: number; hablante: string; texto: string }[] = [];
    for (let desde = 0; desde < 50000; desde += 1000) {
      const { data } = await ev.from("segmento").select("id, idx, inicio_s, hablante, texto").eq("ingesta_id", ing.id).order("idx").range(desde, desde + 999);
      out.push(...(data ?? []));
      if ((data ?? []).length < 1000) break;
    }
    return { data: out };
  };
  const [{ data: segs }, { data: fuentes }, cat, mascara] = await Promise.all([
    leerSegmentos(),
    ev.from("hallazgo_fuente").select("segmento_id, t_inicio_s, hallazgo:hallazgo_id(id, codigo, estado)").eq("entrevista_id", e.id),
    catalogosEvidencia(p.id),
    mascaraDe(p),
  ]);
  const rolDe = new Map(((ing.hablantes ?? []) as { etiqueta: string; rol?: string }[]).map((h) => [h.etiqueta, h.rol ?? "O"]));
  const lista = (segs ?? []) as { id: number; idx: number; inicio_s: number; hablante: string; texto: string }[];
  // Hallazgos que ya citan esta entrevista: por segmento, o por minuto (el segmento que empieza justo antes).
  const citados = new Map<number, { id: string; codigo: string }[]>();
  type F = { segmento_id: number | null; t_inicio_s: number | null; hallazgo: { id: string; codigo: string; estado: string } | null };
  for (const f of (fuentes ?? []) as unknown as F[]) {
    if (!f.hallazgo || ["descartado", "fusionado"].includes(f.hallazgo.estado)) continue;
    let seg = f.segmento_id ? lista.find((x) => x.id === f.segmento_id) : undefined;
    if (!seg && f.t_inicio_s !== null) seg = [...lista].reverse().find((x) => x.inicio_s <= f.t_inicio_s!);
    if (!seg) continue;
    if (!citados.has(seg.id)) citados.set(seg.id, []);
    citados.get(seg.id)!.push({ id: f.hallazgo.id, codigo: f.hallazgo.codigo });
  }
  const segmentos: SegmentoL[] = lista.map((x) => ({
    id: x.id, idx: x.idx, t: mmss(x.inicio_s), hablante: x.hablante, rol: rolDe.get(x.hablante) ?? "O", texto: mascara(x.texto), hallazgos: citados.get(x.id) ?? [],
  }));
  const esPm = rol === "socio_admin" || rol === "pm";

  return (
    <>
      <Aviso ok={sp.ok} error={sp.error} />
      <div className="flex flex-col gap-1">
        <Link href={volverA} className="text-sm text-accent">← {e.codigo}</Link>
        <h2 className="font-display text-lg font-semibold">Transcripción de {e.codigo}</h2>
        <p className="max-w-3xl text-sm text-muted">
          Busca, toca una o varias frases seguidas y crea el hallazgo con esa cita: la entrevista, el minuto y el segmento se llenan solos y la base
          comprueba la cita. Los nombres se muestran ocultos; la cita se guarda tal como la ves.
        </p>
      </div>
      <LectorTranscripcion
        segmentos={segmentos}
        roles={ROLES}
        entrevista={{ id: e.id, codigo: e.codigo, area_id: e.area_id }}
        proyecto={{ id: p.id, codigo: p.codigo }}
        ruta={`${volverA}/transcripcion`}
        dimensiones={dimensionesDe(p).map((d) => ({ value: d, label: etiquetaDimension(d, p) }))}
        tipos={Object.entries(TIPOS_HALLAZGO).map(([k, v]) => ({ value: k, label: v.label }))}
        impactos={Object.entries(IMPACTOS).map(([k, v]) => ({ value: k, label: v.label }))}
        areas={cat.areas.map((a) => ({ value: a.id, label: `${a.codigo} · ${a.nombre}` }))}
        preguntas={cat.preguntas.map((q) => ({ value: q.id, label: `${q.codigo} ${q.texto}` }))}
        esPm={esPm}
      />
    </>
  );
}
