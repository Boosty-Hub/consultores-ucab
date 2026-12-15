import Link from "next/link";
import { notFound } from "next/navigation";
import { Chip } from "@/components/ui";
import { supa } from "@/lib/supabase/server";
import { diaCaracas, fechaCorta } from "@/lib/datos";
import { requerirCliente } from "@/lib/sesion";

type Pub = { publicacion_id: string; codigo: string; titulo: string; etiqueta: string; publicada_en: string; recibe_observaciones: boolean; secciones: number; validadas: number; observaciones: number; atendidas: number };

export default async function InformesPortal({ params }: PageProps<"/portal/[codigo]/informe">) {
  await requerirCliente();
  const { codigo } = await params;
  const s = await supa();
  const { data: mios } = await s.schema("portal").rpc("mis_proyectos");
  const pr = ((mios ?? []) as { proyecto_id: string; codigo: string; roles: string[] }[]).find((p) => p.codigo === codigo.toUpperCase());
  if (!pr) notFound();
  const { data } = await s.schema("portal").rpc("mis_entregables", { p_proyecto: pr.proyecto_id });
  const P = (data ?? []) as Pub[];
  const comite = pr.roles.includes("comite");
  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="font-display text-xl font-semibold">Informe</h1>
        <p className="text-sm text-muted">{comite ? "Como comité validador, revisas cada sección: la validas o dejas una observación. El equipo responde cada observación aquí mismo." : "Los entregables que el equipo publicó para revisión. El comité validador los valida por sección."}</p>
      </div>
      {P.map((x) => (
        <Link key={x.publicacion_id} href={`/portal/${pr.codigo}/informe/${x.publicacion_id}`} className="card flex flex-col gap-1.5 p-4 hover:border-accent">
          <span className="flex flex-wrap items-center gap-2"><b>{x.titulo}</b><Chip>{x.etiqueta}</Chip>{!x.recibe_observaciones && <Chip tono="muted">Revisión cerrada</Chip>}</span>
          <span className="text-sm text-muted">Publicado el {fechaCorta(diaCaracas(x.publicada_en))} · {x.validadas} de {x.secciones} secciones validadas · {x.observaciones} observación(es), {x.atendidas} respondida(s)</span>
        </Link>
      ))}
      {!P.length && <div className="card p-5 text-sm text-muted">Todavía no hay entregables publicados para revisión. Cuando el equipo publique uno, aparece aquí.</div>}
    </>
  );
}
