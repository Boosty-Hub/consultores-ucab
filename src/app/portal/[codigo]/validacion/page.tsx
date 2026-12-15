import Link from "next/link";
import { notFound } from "next/navigation";
import { Chip } from "@/components/ui";
import { supa } from "@/lib/supabase/server";
import { diaCaracas, fechaCorta, hoyCaracas } from "@/lib/datos";
import { requerirCliente } from "@/lib/sesion";
import { ESTADOS_RONDA, ESTADOS_VALIDACION, diasHabiles, type EstadoRonda } from "@/lib/validacion-campos";

export type RondaLista = { id: string; numero: number; titulo: string; etiqueta: string; estado: EstadoRonda; resultado: string | null; plazo: string; secciones: number; integrantes: number; enviadas: number; mi_estado: keyof typeof ESTADOS_VALIDACION | null; cerrada_en: string | null };

/** Tablero de validación del comité: cada ronda con su avance y lo que te falta. */
export default async function ValidacionPortal({ params }: PageProps<"/portal/[codigo]/validacion">) {
  await requerirCliente();
  const { codigo } = await params;
  const s = await supa();
  const { data: mios } = await s.schema("portal").rpc("mis_proyectos");
  const pr = ((mios ?? []) as { proyecto_id: string; codigo: string; roles: string[] }[]).find((p) => p.codigo === codigo.toUpperCase());
  if (!pr) notFound();
  const { data } = await s.schema("portal").rpc("mis_rondas", { p_proyecto: pr.proyecto_id });
  const R = (data ?? []) as RondaLista[];
  const hoy = hoyCaracas();
  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="font-display text-xl font-semibold">Validación</h1>
        <p className="text-sm text-muted">{pr.roles.includes("comite") ? "En cada ronda emites un veredicto por sección (valida, valida con ajustes o no valida) y anotas lo que haga falta. Tus notas son privadas hasta que envías." : "Las rondas de validación del comité y sus actas."}</p>
      </div>
      {R.map((x) => {
        const quedan = diasHabiles(hoy, x.plazo);
        return (
          <Link key={x.id} href={`/portal/${pr.codigo}/validacion/${x.id}${x.estado === "cerrada" && !x.mi_estado ? "/acta" : ""}`} className="card flex flex-col gap-1.5 p-4 hover:border-accent">
            <span className="flex flex-wrap items-center gap-2"><b>{x.titulo}</b><Chip>{x.etiqueta}</Chip><Chip tono={ESTADOS_RONDA[x.estado].tono}>{x.estado === "cerrada" ? (x.resultado === "validada" ? "Validada" : "No validada") : ESTADOS_RONDA[x.estado].label}</Chip></span>
            <span className="text-sm text-muted">
              Ronda {x.numero} · {x.secciones} secciones · {x.enviadas} de {x.integrantes} integrantes enviaron
              {x.mi_estado ? ` · tú: ${ESTADOS_VALIDACION[x.mi_estado].label.toLowerCase()}` : ""}
              {x.estado === "abierta" ? ` · plazo ${fechaCorta(x.plazo)} (${quedan >= 0 ? `${quedan} día(s) hábil(es)` : "vencido"})` : ""}
              {x.cerrada_en ? ` · cerrada el ${fechaCorta(diaCaracas(x.cerrada_en))}` : ""}
            </span>
          </Link>
        );
      })}
      {!R.length && <div className="card p-5 text-sm text-muted">No hay entregables en validación. Te avisaremos cuando enviemos uno.</div>}
    </>
  );
}
