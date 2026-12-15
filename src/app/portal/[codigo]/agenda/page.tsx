import { notFound } from "next/navigation";
import { Chip } from "@/components/ui";
import { supa } from "@/lib/supabase/server";
import { requerirCliente } from "@/lib/sesion";

type Fila = { fecha: string | null; duracion_min: number | null; area: string; estado: "por_agendar" | "agendada" | "realizada" };
const FECHA = new Intl.DateTimeFormat("es-VE", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "America/Caracas" });
const ESTADO = { por_agendar: { label: "Por agendar", tono: "warn" }, agendada: { label: "Agendada", tono: "info" }, realizada: { label: "Realizada", tono: "ok" } } as const;

/** D11: la enlace ve la agenda de entrevistas (fecha, área y estado) para coordinar con su organización. Sin contenido. */
export default async function AgendaPortal({ params }: PageProps<"/portal/[codigo]/agenda">) {
  await requerirCliente();
  const { codigo } = await params;
  const s = await supa();
  const { data: mios } = await s.schema("portal").rpc("mis_proyectos");
  const pr = ((mios ?? []) as { proyecto_id: string; codigo: string; roles: string[] }[]).find((p) => p.codigo === codigo.toUpperCase());
  if (!pr || !pr.roles.includes("enlace")) notFound();
  const { data, error } = await s.schema("portal").rpc("agenda", { p_proyecto: pr.proyecto_id });
  if (error) notFound();
  const F = (data ?? []) as Fila[];
  const ahora = new Date().toISOString();
  const proximas = F.filter((x) => x.estado === "agendada" && x.fecha && x.fecha >= ahora);
  const grupos: [string, Fila[]][] = [
    ["Próximas", proximas],
    ["Por agendar", F.filter((x) => x.estado === "por_agendar" || (x.estado === "agendada" && !x.fecha))],
    ["Agendadas con fecha pasada (el equipo actualiza su estado)", F.filter((x) => x.estado === "agendada" && x.fecha && x.fecha < ahora)],
    ["Realizadas", F.filter((x) => x.estado === "realizada").reverse()],
  ];
  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="font-display text-xl font-semibold">Agenda de entrevistas</h1>
        <p className="text-sm text-muted">Fecha, área y estado de cada entrevista, para coordinar con tu organización. El contenido de las entrevistas es confidencial y no se muestra aquí.</p>
      </div>
      <div className="grid grid-cols-3 gap-3">
        <div className="card flex flex-col p-3"><span className="font-display text-2xl font-semibold tabular">{F.filter((x) => x.estado === "realizada").length}</span><span className="text-xs text-muted">Realizadas</span></div>
        <div className="card flex flex-col p-3"><span className="font-display text-2xl font-semibold tabular">{proximas.length}</span><span className="text-xs text-muted">Próximas</span></div>
        <div className="card flex flex-col p-3"><span className="font-display text-2xl font-semibold tabular">{F.filter((x) => x.estado === "por_agendar").length}</span><span className="text-xs text-muted">Por agendar</span></div>
      </div>
      {grupos.filter(([, xs]) => xs.length).map(([titulo, xs]) => (
        <section key={titulo} className="flex flex-col gap-2">
          <h2 className="font-mono text-xs uppercase tracking-wide text-muted">{titulo} · {xs.length}</h2>
          <div className="card divide-y divide-line">
            {xs.map((x, i) => (
              <div key={i} className="flex flex-wrap items-center gap-x-3 gap-y-1 p-3 text-sm">
                <span className="min-w-0 flex-1 font-medium">{x.area}</span>
                <span className="text-muted">{x.fecha ? FECHA.format(new Date(x.fecha)) : "Sin fecha"}{x.duracion_min ? ` · ${x.duracion_min} min` : ""}</span>
                <Chip tono={ESTADO[x.estado].tono}>{ESTADO[x.estado].label}</Chip>
              </div>
            ))}
          </div>
        </section>
      ))}
      {!F.length && <div className="card p-5 text-sm text-muted">Todavía no hay entrevistas en la agenda.</div>}
    </>
  );
}
