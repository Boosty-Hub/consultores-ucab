import Link from "next/link";
import { notFound } from "next/navigation";
import { Chip } from "@/components/ui";
import { supa } from "@/lib/supabase/server";
import { fechaCorta, hoyCaracas } from "@/lib/datos";
import { requerirCliente } from "@/lib/sesion";
import { VEREDICTOS_MINUTA, fechaMesa } from "@/lib/mesas";

type MesaLista = { id: string; codigo: string; titulo: string; fecha: string | null; publicada_en: string; plazo: string | null; confirmaciones: number; mi_veredicto: string | null };

/** Minutas de las mesas de trabajo que el comité confirma (R-ME-03). */
export default async function MesasPortal({ params }: PageProps<"/portal/[codigo]/mesas">) {
  await requerirCliente();
  const { codigo } = await params;
  const s = await supa();
  const { data: mios } = await s.schema("portal").rpc("mis_proyectos");
  const pr = ((mios ?? []) as { proyecto_id: string; codigo: string; roles: string[] }[]).find((p) => p.codigo === codigo.toUpperCase());
  if (!pr || !pr.roles.some((r) => r === "comite" || r === "enlace")) notFound();
  const { data } = await s.schema("portal").rpc("mis_mesas", { p_proyecto: pr.proyecto_id });
  const M = (data ?? []) as MesaLista[];
  const comite = pr.roles.includes("comite");
  const hoy = hoyCaracas();
  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="font-display text-xl font-semibold">Mesas de trabajo</h1>
        <p className="text-sm text-muted">{comite ? "La minuta de cada mesa y lo que se registró en ella. Confírmala: valida, valida con ajustes o no valida. Si no respondes en el plazo, vale lo registrado en la sesión." : "Las minutas de las mesas de trabajo con el comité."}</p>
      </div>
      {M.map((x) => (
        <Link key={x.id} href={`/portal/${pr.codigo}/mesas/${x.id}`} className="card flex flex-col gap-1.5 p-4 hover:border-accent">
          <span className="flex flex-wrap items-center gap-2"><b>{x.titulo}</b><Chip>{x.codigo}</Chip>
            {comite && (x.mi_veredicto ? <Chip tono={VEREDICTOS_MINUTA[x.mi_veredicto].tono}>Tú: {VEREDICTOS_MINUTA[x.mi_veredicto].label.toLowerCase()}</Chip> : <Chip tono="warn">Por confirmar</Chip>)}
          </span>
          <span className="text-sm text-muted">{fechaMesa(x.fecha)} · {x.confirmaciones} respuesta(s){x.plazo ? ` · plazo ${fechaCorta(x.plazo)}${x.plazo < hoy ? " (vencido)" : ""}` : ""}</span>
        </Link>
      ))}
      {!M.length && <div className="card p-5 text-sm text-muted">Todavía no hay minutas publicadas.</div>}
    </>
  );
}
