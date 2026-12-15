import Link from "next/link";
import { Aviso } from "@/components/Aviso";
import { Modal } from "@/components/Modal";
import { Chip, Kpi, Seccion } from "@/components/ui";
import { supa } from "@/lib/supabase/server";
import { proyectoPorCodigo, rolEnProyecto } from "@/lib/datos";
import { mascaraDe } from "@/lib/nombres";
import { escenariosDe } from "@/lib/escenarios-datos";
import { CLASES_DECISION, ESTADOS_DECISION, ESTADOS_MESA, fechaMesa } from "@/lib/mesas";
import { decisionesDe, hallazgosParaEnlazar, mesasDe } from "@/lib/mesas-datos";
import { FormDecision } from "./Formularios";
import { FormMesa } from "./FormMesa";

export default async function Mesas({ params, searchParams }: PageProps<"/p/[codigo]/mesas">) {
  const { codigo } = await params;
  const sp = await searchParams;
  const p = await proyectoPorCodigo(codigo);
  const rol = await rolEnProyecto(p.id);
  const puedeEditar = rol !== "coordinacion";
  const s = await supa();
  const [mesas, decisiones, escenarios, hallazgos, hitos, m] = await Promise.all([
    mesasDe(p.id), decisionesDe(p.id), escenariosDe(p.id), puedeEditar ? hallazgosParaEnlazar(p.id) : Promise.resolve([]),
    s.schema("core").from("hito").select("id, titulo, fecha").eq("proyecto_id", p.id).in("tipo", ["comite", "reunion"]).order("fecha"),
    mascaraDe(p),
  ]);
  const base = `/p/${p.codigo}`;
  const ruta = `${base}/mesas`;
  const filtroEstado = typeof sp.estado === "string" && sp.estado in ESTADOS_DECISION ? sp.estado : "";
  const filtroClase = typeof sp.clase === "string" && sp.clase in CLASES_DECISION ? sp.clase : "";
  const filtroMesa = typeof sp.mesa === "string" ? sp.mesa : "";
  const lista = decisiones.filter((d) => (!filtroEstado || d.estado === filtroEstado) && (!filtroClase || d.clase === filtroClase) && (!filtroMesa || (filtroMesa === "sin" ? !d.mesa_id : d.mesa_id === filtroMesa)));
  const mesaDe = new Map(mesas.map((x) => [x.id, x]));
  const escDe = new Map(escenarios.map((x) => [x.id, x]));
  const cuenta = (f: (d: (typeof decisiones)[number]) => boolean) => decisiones.filter(f).length;
  const porAplicar = cuenta((d) => d.clase === "decision" && d.estado === "acordada" && !d.escenario_aplicado);
  const escala = decisiones.filter((d) => d.estado === "escala");
  const escs = escenarios.filter((e) => e.estado !== "descartado" && !e.rama).map((e) => ({ id: e.id, codigo: e.codigo, nombre: e.nombre, estado: e.estado }));
  const halls = hallazgos.map((h) => ({ id: h.id, codigo: h.codigo, titulo: m(h.titulo) }));

  return (
    <>
      <Aviso ok={sp.ok} error={sp.error} />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex max-w-3xl flex-col gap-1">
          <h2 className="font-display text-lg font-semibold">Mesas de trabajo y decisiones</h2>
          <p className="text-sm text-muted">
            Cada mesa tiene su guion de vistas vivas (escenarios, comparaciones, tablero y preguntas de decisión) y se conduce en modo presentación.
            Lo que resuelve queda en el registro; una decisión acordada solo cambia un escenario cuando el PM la aplica, como versión nueva.
          </p>
        </div>
        {puedeEditar && (
          <div className="flex flex-wrap gap-2">
            <Modal boton="Registrar fuera de mesa" titulo="Registrar decisión, acuerdo, acción o pendiente" principal={false} ancho="lg">
              <FormDecision ocultos={{ ruta, proyecto_id: p.id }} escenarios={escs} hallazgos={halls} />
            </Modal>
            <Modal boton="Nueva mesa" titulo="Nueva mesa de trabajo" ancho="md" abierto={sp.nueva === "1"}>
              <FormMesa ruta={ruta} proyecto={p.id} hitos={(hitos.data ?? []) as { id: string; titulo: string; fecha: string }[]} />
            </Modal>
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Kpi valor={mesas.length} etiqueta="Mesas" nota={`${mesas.filter((x) => x.estado === "cerrada").length} cerradas`} />
        <Kpi valor={cuenta((d) => d.estado === "abierta")} etiqueta="Abiertas" nota="decisiones, acciones y pendientes" />
        <Kpi valor={cuenta((d) => d.estado === "acordada")} etiqueta="Acordadas" />
        <Kpi valor={porAplicar} etiqueta="Por aplicar a un escenario" nota="acordadas sin versión nueva" />
        <Kpi valor={escala.length} etiqueta="Escalan a Presidencia" />
      </div>

      <Seccion titulo="Mesas">
        {mesas.length ? (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {mesas.map((x) => {
              const dm = decisiones.filter((d) => d.mesa_id === x.id);
              const st = ESTADOS_MESA[x.estado];
              return (
                <Link key={x.id} href={`${ruta}/${x.id}`} className="card flex flex-col gap-2 p-4 hover:border-accent">
                  <div className="flex items-center gap-2"><span className="font-mono text-sm text-accent">{x.codigo}</span><Chip tono={st.tono}>{st.label}</Chip><span className="flex-1" /><span className="text-xs text-muted">{fechaMesa(x.fecha)}</span></div>
                  <span className="font-display font-semibold">{x.titulo}</span>
                  {x.objetivo && <span className="line-clamp-2 text-sm text-muted">{x.objetivo}</span>}
                  <span className="text-xs text-muted">{x.guion.length} vista(s) en el guion · {dm.filter((d) => d.clase === "decision").length} pregunta(s) de decisión · {dm.filter((d) => d.estado === "abierta").length} abierta(s)</span>
                </Link>
              );
            })}
          </div>
        ) : <div className="card p-5 text-sm text-muted">Todavía no hay mesas. Crea la primera con «Nueva mesa»: título, fecha y objetivo; después armas su guion y sus preguntas de decisión.</div>}
      </Seccion>

      <Seccion titulo={`Registro de decisiones (${lista.length}${lista.length !== decisiones.length ? ` de ${decisiones.length}` : ""})`}>
        <form method="get" className="flex flex-wrap items-center gap-2 text-sm">
          <select name="clase" defaultValue={filtroClase} className="input w-auto"><option value="">Todo</option>{Object.entries(CLASES_DECISION).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select>
          <select name="estado" defaultValue={filtroEstado} className="input w-auto"><option value="">Cualquier estado</option>{Object.entries(ESTADOS_DECISION).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select>
          <select name="mesa" defaultValue={filtroMesa} className="input w-auto"><option value="">Todas las mesas</option>{mesas.map((x) => <option key={x.id} value={x.id}>{x.codigo} · {x.titulo}</option>)}<option value="sin">Fuera de mesa</option></select>
          <button className="btn-ghost py-1">Filtrar</button>
        </form>
        {lista.length ? (
          <div className="card overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead><tr className="border-b border-line text-left text-xs text-muted"><th className="px-4 py-2 font-medium">Código</th><th className="font-medium">Qué</th><th className="font-medium">Pregunta o texto</th><th className="font-medium">Mesa</th><th className="font-medium">Estado</th><th className="pr-4 font-medium">Resultado</th></tr></thead>
              <tbody className="divide-y divide-line">
                {lista.map((d) => {
                  const mm = d.mesa_id ? mesaDe.get(d.mesa_id) : null;
                  const ap = d.escenario_aplicado ? escDe.get(d.escenario_aplicado) : null;
                  return (
                    <tr key={d.id} className="align-top">
                      <td className="whitespace-nowrap px-4 py-2 font-mono text-xs text-accent">{mm ? <Link href={`${ruta}/${mm.id}#${d.codigo}`}>{d.codigo}</Link> : d.codigo}</td>
                      <td className="py-2 pr-3 text-xs">{CLASES_DECISION[d.clase].label}{d.sensible && <span className="ml-1 text-warn">· sensible</span>}</td>
                      <td className="py-2 pr-3">{d.tema && <span className="block text-xs text-muted">{d.tema}</span>}{d.pregunta}{d.clase === "accion" && (d.responsable || d.vence) && <span className="block text-xs text-muted">{d.responsable ?? "sin responsable"}{d.vence ? ` · para el ${d.vence}` : ""}</span>}</td>
                      <td className="py-2 pr-3 text-xs text-muted">{mm ? mm.codigo : "—"}</td>
                      <td className="py-2 pr-3"><Chip tono={ESTADOS_DECISION[d.estado].tono}>{ESTADOS_DECISION[d.estado].label}</Chip></td>
                      <td className="py-2 pr-4 text-xs">
                        {d.opcion_elegida !== null && d.opciones[d.opcion_elegida] && <span className="block font-medium">{String.fromCharCode(65 + d.opcion_elegida)}. {d.opciones[d.opcion_elegida].texto}</span>}
                        {d.resultado && <span className="block">{d.resultado}</span>}
                        {ap && <Link href={`${base}/escenarios/${ap.id}`} className="block text-accent">Aplicada en {ap.codigo}</Link>}
                        {!d.resultado && d.opcion_elegida === null && !ap && <span className="text-muted">—</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : <div className="card p-5 text-sm text-muted">{decisiones.length ? "Nada con esos filtros." : "El registro está vacío. Las decisiones nacen en una mesa (o con «Registrar fuera de mesa»)."}</div>}
      </Seccion>

      {escala.length > 0 && (
        <Seccion titulo={`Decisiones que eleva el comité (${escala.length})`}>
          <div className="card divide-y divide-line">
            {escala.map((d) => (
              <div key={d.id} className="flex flex-col gap-1 p-4 text-sm">
                <span><span className="font-mono text-xs text-accent">{d.codigo}</span> {d.pregunta}</span>
                {d.recomendacion && <span className="text-xs text-muted">Recomendación del equipo: {d.recomendacion}</span>}
                {d.criterio_comite && <span className="text-xs text-muted">Criterio del comité: {d.criterio_comite}</span>}
              </div>
            ))}
          </div>
        </Seccion>
      )}
    </>
  );
}
