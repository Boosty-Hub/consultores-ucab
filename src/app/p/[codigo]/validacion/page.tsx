import Link from "next/link";
import { notFound } from "next/navigation";
import { Chip, Seccion } from "@/components/ui";
import { supa } from "@/lib/supabase/server";
import { diaCaracas, fechaCorta, hoyCaracas, proyectoPorCodigo, rolEnProyecto } from "@/lib/datos";
import { ESTADOS_RONDA, diasHabiles, type EstadoRonda } from "@/lib/validacion-campos";

/** Rondas de validación del comité del proyecto: estado, avance y notas por responder. */
export default async function Validaciones({ params }: PageProps<"/p/[codigo]/validacion">) {
  const { codigo } = await params;
  const p = await proyectoPorCodigo(codigo);
  if ((await rolEnProyecto(p.id)) === "coordinacion") notFound();
  const s = await supa();
  const e = s.schema("entregables");
  const [{ data: rs }, { data: vals }, { data: notas }] = await Promise.all([
    e.from("ronda").select("id, numero, estado, resultado, plazo, secciones, integrantes, abierta_en, cerrada_en, entregable:entregable_id(codigo, titulo), version:version_id(etiqueta)").eq("proyecto_id", p.id).order("abierta_en", { ascending: false }),
    e.from("validacion").select("ronda_id, estado").eq("proyecto_id", p.id),
    e.from("nota").select("ronda_id, estado").eq("proyecto_id", p.id),
  ]);
  const R = (rs ?? []) as unknown as { id: string; numero: number; estado: EstadoRonda; resultado: string | null; plazo: string; secciones: string[]; integrantes: string[]; abierta_en: string; cerrada_en: string | null; entregable: { codigo: string; titulo: string }; version: { etiqueta: string } }[];
  const hoy = hoyCaracas();
  const pausas = ((p.config as { pausas?: { desde: string; hasta: string }[] }).pausas) ?? [];
  return (
    <Seccion titulo="Validación del comité">
      <p className="text-sm text-muted">Cada ronda lleva un entregable publicado por el comité del cliente: veredicto por sección, notas ancladas, respuesta de UCAB, versión con ajustes, confirmación y acta. Se abre desde la versión publicada del informe.</p>
      {R.map((r) => {
        const env = (vals ?? []).filter((x) => x.ronda_id === r.id && (x.estado === "enviada" || x.estado === "confirmada")).length;
        const porResp = (notas ?? []).filter((x) => x.ronda_id === r.id && x.estado === "por_revisar").length;
        const q = diasHabiles(hoy, r.plazo, pausas);
        return (
          <Link key={r.id} href={`/p/${p.codigo}/validacion/${r.id}`} className="card flex flex-col gap-1.5 p-4 hover:border-accent">
            <span className="flex flex-wrap items-center gap-2"><b>{r.entregable.titulo}</b><Chip>{r.version.etiqueta}</Chip><Chip tono={ESTADOS_RONDA[r.estado].tono}>{r.estado === "cerrada" ? (r.resultado === "validada" ? "Validada" : "No validada") : ESTADOS_RONDA[r.estado].label}</Chip>{porResp > 0 && <Chip tono="warn">{porResp} nota(s) por responder</Chip>}</span>
            <span className="text-sm text-muted">Ronda {r.numero} · {r.secciones.length} secciones · {env} de {r.integrantes.length} enviaron · abierta el {fechaCorta(diaCaracas(r.abierta_en))}{r.estado === "abierta" ? ` · plazo ${fechaCorta(r.plazo)} (${q >= 0 ? `${q} día(s) hábil(es)` : "vencido"})` : ""}{r.cerrada_en ? ` · terminó el ${fechaCorta(diaCaracas(r.cerrada_en))}` : ""}</span>
          </Link>
        );
      })}
      {!R.length && <div className="card p-5 text-sm text-muted">No hay rondas. Publica una versión del informe en el portal y ábrela desde ahí.</div>}
    </Seccion>
  );
}
