import Link from "next/link";
import { notFound } from "next/navigation";
import { Chip } from "@/components/ui";
import { supa } from "@/lib/supabase/server";
import { requerirCliente, ROLES_CLIENTE } from "@/lib/sesion";
import { BLOQUES, ESTADOS_REQ, TIPOS_HITO, fechaCorta, hoyCaracas } from "@/lib/datos";

type Inicio = {
  proyecto: { codigo: string; nombre: string; cliente: string; estado: string; inicio: string | null; fin: string | null };
  roles: string[];
  pausas: { desde: string; hasta: string }[];
  semana: { numero: number | null; tipo: string; inicio: string; fin: string } | null;
  semanas_trabajo: number;
  fases: { nombre: string; inicio: string; fin: string }[];
  hitos: { titulo: string; fecha: string; tipo: string; estado: string }[];
  entrevistas: { previstas: number; realizadas: number } | null;
  solicitudes: { total: number; pendientes: number; vencidas: number };
  bloques_estado: Record<string, Record<string, number>>;
  bloques_nombre: Record<string, string>;
  equipo: { nombre: string; rol: string }[];
};
type Sol = { id: string; estado: string; fecha_esperada: string | null; descripcion: string; bloque: string; entregas: { estado: string; motivo: string | null }[]; propuesta_estado: string | null };

const dias = (a: string, b: string) => Math.round((new Date(b).getTime() - new Date(a).getTime()) / 86400000);

export default async function InicioPortal({ params }: PageProps<"/portal/[codigo]">) {
  await requerirCliente();
  const { codigo } = await params;
  const s = await supa();
  const { data: mios } = await s.schema("portal").rpc("mis_proyectos");
  const pid = ((mios ?? []) as { proyecto_id: string; codigo: string }[]).find((p) => p.codigo === codigo.toUpperCase())?.proyecto_id;
  if (!pid) notFound();
  const [{ data: ini }, { data: sols }, { data: infs }, { data: rondas }] = await Promise.all([
    s.schema("portal").rpc("inicio", { p_proyecto: pid }),
    s.schema("portal").rpc("mis_solicitudes", { p_proyecto: pid }),
    s.schema("portal").rpc("mis_entregables", { p_proyecto: pid }),
    s.schema("portal").rpc("mis_rondas", { p_proyecto: pid }),
  ]);
  const d = ini as Inicio;
  const S = (sols ?? []) as Sol[];
  const hoy = hoyCaracas();
  const base = `/portal/${d.proyecto.codigo}`;
  const entrega = d.roles.some((r) => r === "enlace" || r === "colaborador");
  const prox = d.hitos.filter((h) => h.fecha >= hoy && h.estado !== "cumplido");
  const proxEntrega = prox.find((h) => h.tipo === "entrega");
  const faseActual = d.fases.find((f) => f.inicio <= hoy && hoy <= f.fin);
  const bloques = { ...BLOQUES, ...d.bloques_nombre };

  // Lo que te toca
  const toca: { tono: string; titulo: string; detalle: string; href: string; accion: string }[] = [];
  if (entrega) {
    const rech = S.filter((x) => x.entregas.some((e) => e.estado === "rechazada") && x.estado === "solicitado");
    for (const x of rech) toca.push({ tono: "bad", titulo: `Volver a enviar: ${x.descripcion}`, detalle: x.entregas.find((e) => e.estado === "rechazada")?.motivo ?? "UCAB pidió una nueva versión", href: `${base}/solicitudes#r-${x.id}`, accion: "Subir" });
    const venc = S.filter((x) => x.estado === "solicitado" && x.fecha_esperada && x.fecha_esperada < hoy && !x.entregas.some((e) => e.estado === "recibida"));
    if (venc.length) toca.push({ tono: "bad", titulo: `${venc.length} documento(s) con la fecha esperada vencida`, detalle: venc.slice(0, 3).map((x) => x.descripcion).join(" · "), href: `${base}/solicitudes`, accion: "Entregar" });
    const pend = S.filter((x) => x.estado === "solicitado" && !venc.includes(x) && !x.entregas.some((e) => e.estado === "recibida"));
    if (pend.length) toca.push({ tono: "warn", titulo: `${pend.length} documento(s) por entregar`, detalle: pend.slice(0, 3).map((x) => x.descripcion).join(" · "), href: `${base}/solicitudes`, accion: "Ver" });
    const prop = S.filter((x) => x.propuesta_estado);
    if (d.roles.includes("enlace") && prop.length) toca.push({ tono: "info", titulo: `${prop.length} propuesta(s) de tu equipo por confirmar`, detalle: "Marcadas como «no existe» o «entrega física» por un colaborador", href: `${base}/solicitudes`, accion: "Revisar" });
  }

  // Validación: lo que le toca a cada integrante del comité; al resto, lo publicado y validado.
  for (const r of (rondas ?? []) as { id: string; numero: number; titulo: string; etiqueta: string; estado: string; plazo: string; secciones: number; mi_estado: string | null }[]) {
    if (r.estado === "abierta" && (r.mi_estado === "pendiente" || r.mi_estado === "borrador")) toca.push({ tono: r.plazo < hoy ? "bad" : "warn", titulo: `Validar «${r.titulo}» (${r.etiqueta})`, detalle: `Ronda ${r.numero} · ${r.secciones} secciones · plazo ${fechaCorta(r.plazo)}${r.mi_estado === "borrador" ? " · tienes un borrador sin enviar" : ""}`, href: `${base}/validacion/${r.id}`, accion: "Validar" });
    if (r.estado === "en_confirmacion" && r.mi_estado === "enviada") toca.push({ tono: "warn", titulo: `Confirmar los ajustes de «${r.titulo}» (${r.etiqueta})`, detalle: `Ronda ${r.numero}: UCAB incorporó los ajustes en la versión nueva`, href: `${base}/validacion/${r.id}`, accion: "Confirmar" });
  }
  if (!d.roles.includes("comite")) {
    for (const x of (infs ?? []) as { publicacion_id: string; titulo: string; etiqueta: string; secciones: number; validadas: number }[]) {
      toca.push({ tono: "info", titulo: `Disponible: «${x.titulo}» (${x.etiqueta})`, detalle: x.validadas === x.secciones && x.secciones > 0 ? "Validado por el comité" : "Publicado para revisión del comité", href: `${base}/informe/${x.publicacion_id}`, accion: "Leer" });
    }
  }

  // Barra de fases
  const ini0 = [d.proyecto.inicio, ...d.fases.map((f) => f.inicio)].filter(Boolean).sort()[0] as string | undefined;
  const fin0 = [d.proyecto.fin, ...d.fases.map((f) => f.fin)].filter(Boolean).sort().reverse()[0] as string | undefined;
  const span = ini0 && fin0 ? Math.max(dias(ini0, fin0), 1) : 0;
  const pos = (x: string) => `${Math.min(Math.max((dias(ini0!, x) / span) * 100, 0), 100)}%`;
  const COLOR = ["var(--accent)", "var(--info)", "var(--ok)"];
  const hitosCumplidos = d.hitos.filter((h) => h.estado === "cumplido").length;
  const totBloques = Object.values(d.bloques_estado).reduce((a, x) => a + Object.values(x).reduce((b, n) => b + n, 0), 0);
  const recibidos = Object.values(d.bloques_estado).reduce((a, x) => a + (x.recibido ?? 0) + (x.parcial ?? 0) + (x.no_existe ?? 0) + (x.fisico ?? 0), 0);

  return (
    <>
      <section className="flex flex-col gap-2 rounded-xl bg-accent-soft p-4">
        <span className="text-xs text-muted">{d.proyecto.nombre}</span>
        <h1 className="font-display text-xl font-semibold leading-snug">
          {d.semana ? (d.semana.tipo === "pausa" ? "Semana de pausa" : `Semana ${d.semana.numero} de ${d.semanas_trabajo}`) : hoy < (ini0 ?? hoy) ? "El proyecto aún no inicia" : "Proyecto en curso"}
          {faseActual && <span className="font-normal text-muted"> · {faseActual.nombre}</span>}
        </h1>
        {proxEntrega && <p className="text-sm">Próxima entrega: <b>{proxEntrega.titulo}</b>, {fechaCorta(proxEntrega.fecha)} · faltan {dias(hoy, proxEntrega.fecha)} días</p>}
        <div className="flex flex-wrap gap-1.5">{d.roles.map((r) => <Chip key={r} tono="acc">{ROLES_CLIENTE[r]?.label ?? r}</Chip>)}</div>
      </section>

      {(entrega || toca.length > 0) && (
        <section className="flex flex-col gap-2">
          <h2 className="font-mono text-xs uppercase tracking-wide text-muted">{entrega || d.roles.includes("comite") ? "Te toca a ti" : "Para leer"} · {toca.length}</h2>
          {toca.map((x, i) => (
            <Link key={i} href={x.href} className={`alerta-fila ${x.tono}`}>
              <span className="min-w-0"><b className="font-semibold">{x.titulo}</b><span className="block truncate text-xs text-muted">{x.detalle}</span></span>
              <span className="text-xs font-semibold text-accent">{x.accion} →</span>
            </Link>
          ))}
          {!toca.length && <div className="card p-4 text-sm text-muted">No tienes acciones pendientes.</div>}
        </section>
      )}

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="kpi-link"><span className="font-display text-2xl font-semibold tabular">{hitosCumplidos}/{d.hitos.length}</span><span className="text-xs text-muted">Hitos cumplidos</span></div>
        {(d.roles.includes("enlace") || d.roles.includes("comite") || entrega) && <div className="kpi-link"><span className="font-display text-2xl font-semibold tabular">{totBloques ? `${recibidos}/${totBloques}` : "—"}</span><span className="text-xs text-muted">Documentos resueltos</span></div>}
        {d.entrevistas && (d.roles.includes("enlace")
          ? <Link href={`${base}/agenda`} className="kpi-link"><span className="font-display text-2xl font-semibold tabular">{d.entrevistas.realizadas}/{d.entrevistas.previstas}</span><span className="text-xs text-muted">Entrevistas realizadas · ver agenda →</span></Link>
          : <div className="kpi-link"><span className="font-display text-2xl font-semibold tabular">{d.entrevistas.realizadas}/{d.entrevistas.previstas}</span><span className="text-xs text-muted">Entrevistas realizadas</span></div>)}
        <div className="kpi-link"><span className="font-display text-2xl font-semibold tabular">{proxEntrega ? dias(hoy, proxEntrega.fecha) : "—"}</span><span className="text-xs text-muted">Días a la próxima entrega</span></div>
      </section>

      {span > 0 && (
        <section className="card flex flex-col gap-2 p-4">
          <h2 className="font-display text-sm font-semibold">Cronograma</h2>
          <div className="overflow-x-auto">
            <div className="relative h-[78px] min-w-[520px]">
              {d.fases.map((f, i) => <div key={i} className="absolute top-1 h-5 truncate rounded px-2 text-[11px] font-semibold leading-5 text-white" style={{ left: pos(f.inicio), width: `calc(${pos(f.fin)} - ${pos(f.inicio)})`, background: COLOR[i % COLOR.length] }} title={f.nombre}>{f.nombre}</div>)}
              {d.pausas.map((pa, i) => <div key={i} className="absolute top-1 h-5 rounded" title={`Pausa ${fechaCorta(pa.desde)} – ${fechaCorta(pa.hasta)}`} style={{ left: pos(pa.desde), width: `calc(${pos(pa.hasta)} - ${pos(pa.desde)})`, background: "repeating-linear-gradient(45deg, var(--surface) 0 4px, transparent 4px 8px)" }} />)}
              {d.hitos.map((h, i) => <span key={i} className="absolute top-9 block h-2.5 w-2.5 rotate-45" title={`${fechaCorta(h.fecha)} · ${h.titulo}`} style={{ left: `calc(${pos(h.fecha)} - 5px)`, background: h.tipo === "entrega" ? "var(--bad)" : h.estado === "cumplido" ? "var(--ok)" : "var(--warn)" }} />)}
              {hoy >= ini0! && hoy <= fin0! && <div className="absolute bottom-5 top-0 w-0.5 bg-fg" style={{ left: pos(hoy) }} title="Hoy" />}
              <span className="absolute bottom-0 text-[10px] text-muted" style={{ left: pos(hoy) }}>hoy</span>
            </div>
          </div>
          {d.pausas.length > 0 && <p className="text-xs text-muted">Franja rayada: pausa {d.pausas.map((pa) => `${fechaCorta(pa.desde)} – ${fechaCorta(pa.hasta)}`).join(", ")}. Las semanas de pausa no cuentan.</p>}
        </section>
      )}

      <section className="flex flex-col gap-2">
        <h2 className="font-mono text-xs uppercase tracking-wide text-muted">Próximos pasos</h2>
        <div className="card divide-y divide-line">
          {prox.slice(0, 3).map((h, i) => (
            <div key={i} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
              <span><span className="font-mono text-xs text-muted">{fechaCorta(h.fecha)}</span> <span className={h.tipo === "entrega" ? "font-semibold" : ""}>{h.titulo}</span></span>
              <Chip tono={h.tipo === "entrega" ? "bad" : "muted"}>{TIPOS_HITO[h.tipo]}</Chip>
            </div>
          ))}
          {!prox.length && <p className="px-4 py-3 text-sm text-muted">El cronograma se publicará al cierre de la semana de arranque.</p>}
        </div>
      </section>

      {totBloques > 0 && (d.roles.includes("enlace") || d.roles.includes("comite")) && (
        <section className="card flex flex-col gap-2.5 p-4">
          <div className="flex items-baseline justify-between"><h2 className="font-display text-sm font-semibold">Documentos por bloque</h2>{entrega && <Link href={`${base}/solicitudes`} className="text-xs font-semibold text-accent">Ver solicitudes →</Link>}</div>
          {Object.entries(d.bloques_estado).sort().map(([b, est]) => {
            const tot = Object.values(est).reduce((a, n) => a + n, 0);
            return (
              <div key={b} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_40px] items-center gap-3 text-sm">
                <span className="truncate">{b} · {bloques[b]}</span>
                <span className="flex h-2.5 overflow-hidden rounded-full bg-surface-2">
                  {["recibido", "parcial", "fisico", "no_existe"].map((e) => est[e] ? <span key={e} style={{ width: `${(est[e] / tot) * 100}%`, background: ESTADOS_REQ[e].color }} title={`${ESTADOS_REQ[e].label}: ${est[e]}`} /> : null)}
                </span>
                <span className="text-right font-mono text-xs text-muted tabular">{tot - (est.solicitado ?? 0)}/{tot}</span>
              </div>
            );
          })}
        </section>
      )}

      {d.equipo.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="font-mono text-xs uppercase tracking-wide text-muted">Tu equipo en Consultores UCAB</h2>
          <div className="card flex flex-wrap gap-x-6 gap-y-2 p-4 text-sm">
            {d.equipo.map((m, i) => <span key={i}>{m.nombre} <span className="text-xs text-muted">{m.rol === "pm" ? "Gerencia del proyecto" : "Consultor"}</span></span>)}
          </div>
        </section>
      )}
    </>
  );
}
