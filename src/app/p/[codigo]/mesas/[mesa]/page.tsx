import Link from "next/link";
import { notFound } from "next/navigation";
import { Aviso } from "@/components/Aviso";
import { Modal } from "@/components/Modal";
import { Chip, Seccion } from "@/components/ui";
import { supa } from "@/lib/supabase/server";
import { hoyCaracas, proyectoPorCodigo, rolEnProyecto } from "@/lib/datos";
import { contextoGuardia, revisarGuardia, CONTROLES } from "@/lib/guardia";
import type { EntregableR } from "@/lib/informe-campos";
import { fechaHora } from "@/lib/usuarios";
import { mascaraDe } from "@/lib/nombres";
import { escenariosDe } from "@/lib/escenarios-datos";
import { CLASES_DECISION, ESTADOS_DECISION, ESTADOS_ESCENARIO_RAMA, ESTADOS_MESA, TIPOS_VISTA, VEREDICTOS_MINUTA, fechaMesa, sumarHabiles, tituloVista, type Decision } from "@/lib/mesas";
import { decisionesDe, enlacesHallazgos, hallazgosParaEnlazar, mesaPorId } from "@/lib/mesas-datos";
import { aplicarDecision, eliminarDecision, eliminarMesa, estadoMesa, moverVista, publicarMinuta, quitarVista, retirarMinuta } from "../actions";
import { FormDecision, FormResultado, FormVista } from "../Formularios";
import { FormMesa } from "../FormMesa";

export default async function MesaPagina({ params, searchParams }: PageProps<"/p/[codigo]/mesas/[mesa]">) {
  const { codigo, mesa: mesaId } = await params;
  const sp = await searchParams;
  const p = await proyectoPorCodigo(codigo);
  const rol = await rolEnProyecto(p.id);
  const esPm = rol === "pm" || rol === "socio_admin";
  const puedeEditar = rol !== "coordinacion";
  const mesa = await mesaPorId(mesaId);
  if (!mesa || mesa.proyecto_id !== p.id) notFound();
  const s = await supa();
  const [decisiones, escenarios, hallazgos, hitos, m] = await Promise.all([
    decisionesDe(p.id, mesa.id), escenariosDe(p.id), puedeEditar ? hallazgosParaEnlazar(p.id) : Promise.resolve([]),
    s.schema("core").from("hito").select("id, titulo, fecha").eq("proyecto_id", p.id).in("tipo", ["comite", "reunion"]).order("fecha"),
    mascaraDe(p),
  ]);
  const enlaces = await enlacesHallazgos(decisiones.map((d) => d.id));
  const base = `/p/${p.codigo}`;
  const ruta = `${base}/mesas/${mesa.id}`;
  const st = ESTADOS_MESA[mesa.estado];
  const escDe = new Map(escenarios.map((e) => [e.id, e]));
  const decDe = new Map(decisiones.map((d) => [d.id, d]));
  const escs = escenarios.filter((e) => e.estado !== "descartado" && !e.rama).map((e) => ({ id: e.id, codigo: e.codigo, nombre: e.nombre, estado: e.estado }));
  const halls = hallazgos.map((h) => ({ id: h.id, codigo: h.codigo, titulo: m(h.titulo) }));
  const codigoHall = new Map(hallazgos.map((h) => [h.id, h.codigo]));
  const nombres = {
    escenario: (id?: string) => { const e = id ? escDe.get(id) : null; return e ? `${e.codigo} · ${e.nombre}` : "Escenario borrado"; },
    decision: (id?: string) => { const d = id ? decDe.get(id) : null; return d ? `${d.codigo} · ${d.pregunta}` : "Pregunta borrada"; },
  };
  const minutos = mesa.guion.reduce((a, v) => a + (v.minutos ?? 0), 0);
  const ocultos = { ruta, proyecto_id: p.id, mesa_id: mesa.id };
  const oculto = (n: string, v: string) => <input key={n} type="hidden" name={n} value={v} />;
  const comunes = Object.entries(ocultos).map(([k, v]) => oculto(k, v));
  const botonEstado = (estado: string, texto: string, principal = false) => (
    <form action={estadoMesa}>{comunes}{oculto("estado", estado)}<button className={`${principal ? "btn" : "btn-ghost"} py-1 text-xs`}>{texto}</button></form>
  );
  const cerrada = mesa.estado === "cerrada";
  const publicada = !!mesa.minuta_publicada_en;
  const ramas = escenarios.filter((e) => e.rama && e.mesa_id === mesa.id);

  // Minuta al comité: confirmaciones, integrantes y guardia de publicación (lo mismo que verá el cliente).
  const [{ data: confs }, { data: comiteRoles }] = await Promise.all([
    s.schema("entregables").from("minuta_confirmacion").select("perfil_id, veredicto, comentario, en").eq("mesa_id", mesa.id).order("en"),
    s.schema("core").from("rol_cliente_proyecto").select("usuario_cliente_id").eq("proyecto_id", p.id).eq("activo", true).contains("roles", ["comite"]),
  ]);
  const idsConf = (confs ?? []).map((c) => c.perfil_id as string);
  const { data: perfConf } = idsConf.length ? await s.schema("core").from("perfil").select("id, nombre").in("id", idsConf) : { data: [] };
  const nombreConf = new Map((perfConf ?? []).map((x) => [x.id as string, x.nombre as string]));
  const integrantes = comiteRoles?.length ?? 0;
  const guardia = esPm && cerrada && !publicada && mesa.minuta ? await (async () => {
    const doc: EntregableR = {
      codigo: mesa.codigo, titulo: mesa.titulo, proyecto: p.nombre, cliente: null,
      secciones: [
        { codigo: "1", titulo: "Minuta", proposito: mesa.objetivo, estado: "validado", bloques: [{ tipo: "texto", md: mesa.minuta ?? "", hallazgos: [] }] },
        { codigo: "2", titulo: "Registro de la mesa", proposito: null, estado: "validado", bloques: decisiones.filter((d) => d.estado !== "descartada").map((d) => ({ tipo: "texto" as const, hallazgos: [],
            md: [d.tema, d.pregunta, ...d.opciones.map((o) => o.texto), d.resultado, d.criterio_comite, d.responsable].filter(Boolean).join("\n") })) },
      ],
    };
    const g = revisarGuardia(doc, false, await contextoGuardia(s, p.id));
    return { ...g, fallas: g.fallas.filter((f) => f.control !== "completitud") };
  })() : null;
  const bloquea = guardia?.fallas.filter((f) => f.nivel === "bloquea").length ?? 0;
  const confirmar = guardia?.fallas.filter((f) => f.nivel === "confirmar").length ?? 0;
  const vencido = publicada && mesa.plazo_confirmacion && mesa.plazo_confirmacion < hoyCaracas();

  const tarjeta = (d: Decision) => {
    const ed = ESTADOS_DECISION[d.estado];
    const ap = d.escenario_aplicado ? escDe.get(d.escenario_aplicado) : null;
    const elegida = d.opcion_elegida !== null ? d.opciones[d.opcion_elegida] : null;
    const hs = enlaces.get(d.id) ?? [];
    return (
      <article key={d.id} id={d.codigo} className="card flex scroll-mt-20 flex-col gap-3 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-sm text-accent">{d.codigo}</span>
          <span className="text-xs text-muted">{CLASES_DECISION[d.clase].label}{d.tema ? ` · ${d.tema}` : ""}</span>
          <Chip tono={ed.tono}>{ed.label}</Chip>
          {d.sensible && <Chip tono="warn">Sensible</Chip>}
          {d.registrado_en_mesa && <span className="text-xs text-muted">registrada en la mesa</span>}
          <span className="flex-1" />
          {puedeEditar && (
            <Modal boton="Registrar resultado" titulo={`Resultado de ${d.codigo}`} principal={d.estado === "abierta"} claseBoton="py-1 text-xs" ancho="md">
              <FormResultado ocultos={ocultos} d={d} />
            </Modal>
          )}
          {puedeEditar && (
            <Modal boton="Editar" titulo={`Editar ${d.codigo}`} principal={false} claseBoton="py-1 text-xs" ancho="lg">
              <FormDecision ocultos={ocultos} d={d} escenarios={escs} hallazgos={halls} enlazados={hs} />
            </Modal>
          )}
          {esPm && d.clase === "decision" && d.estado === "acordada" && !ap && (
            <Modal boton="Aplicar" titulo={`Aplicar ${d.codigo} a un escenario`} claseBoton="py-1 text-xs" ancho="sm">
              <form action={aplicarDecision} className="flex flex-col gap-3 text-sm">
                {comunes}{oculto("decision_id", d.id)}{oculto("escenarios", `${base}/escenarios`)}
                <p>Se crea una <b>versión nueva</b> del escenario que elijas, con referencia a {d.codigo}. El escenario de partida no cambia; en la versión nueva haces los cambios acordados, cada uno con su motivo.</p>
                <label className="flex flex-col gap-1 text-xs text-muted">Escenario de partida
                  <select name="base_id" required defaultValue={elegida?.escenario_id ?? ""} className="input">
                    <option value="" disabled>Elige…</option>
                    {escs.map((e) => <option key={e.id} value={e.id}>{e.codigo} · {e.nombre}</option>)}
                  </select>
                </label>
                <button className="btn self-start">Aplicar y abrir la versión nueva</button>
              </form>
            </Modal>
          )}
          {esPm && (
            <Modal boton="Borrar" titulo={`Borrar ${d.codigo}`} principal={false} claseBoton="py-1 text-xs text-bad" ancho="sm">
              <form action={eliminarDecision} className="flex flex-col gap-3 text-sm">
                {comunes}{oculto("decision_id", d.id)}
                <p>Se borra {d.codigo} del registro{mesa.guion.some((v) => v.decision_id === d.id) ? " y su vista del guion" : ""}. Si ya no aplica, mejor márcala como descartada.</p>
                <button className="btn self-start bg-[var(--bad)]">Borrar</button>
              </form>
            </Modal>
          )}
        </div>
        <p className="font-medium">{d.pregunta}</p>
        {d.contexto && <p className="whitespace-pre-line text-sm text-muted">{d.contexto}</p>}
        {d.opciones.length > 0 && (
          <ol className="grid gap-2 md:grid-cols-2">
            {d.opciones.map((o, i) => {
              const e = o.escenario_id ? escDe.get(o.escenario_id) : null;
              return (
                <li key={i} className={`rounded-md border p-3 text-sm ${d.opcion_elegida === i ? "border-[var(--ok)] bg-ok-soft" : "border-line"}`}>
                  <span className="font-semibold">{String.fromCharCode(65 + i)}. {o.texto}</span>{d.opcion_elegida === i && <span className="ml-2 text-xs text-ok">elegida</span>}
                  {o.pros && <span className="block text-xs"><span className="text-ok">A favor:</span> {o.pros}</span>}
                  {o.contras && <span className="block text-xs"><span className="text-bad">En contra:</span> {o.contras}</span>}
                  {e && <Link href={`${base}/escenarios/${e.id}`} className="mt-1 block text-xs text-accent">{e.codigo} · {e.nombre}</Link>}
                </li>
              );
            })}
          </ol>
        )}
        {d.recomendacion && <p className="text-sm"><span className="text-xs font-medium text-muted">Recomendación del equipo: </span>{d.recomendacion}</p>}
        {d.clase === "accion" && <p className="text-sm text-muted">{d.responsable ?? "Sin responsable"}{d.vence ? ` · para el ${d.vence}` : ""}</p>}
        {(d.resultado || d.criterio_comite) && (
          <div className="flex flex-col gap-1 rounded-md bg-surface-2 p-3 text-sm">
            {d.resultado && <span><span className="text-xs font-medium text-muted">Decidido: </span>{d.resultado}</span>}
            {d.criterio_comite && <span><span className="text-xs font-medium text-muted">Criterio del comité: </span>{d.criterio_comite}</span>}
          </div>
        )}
        {ap && <Link href={`${base}/escenarios/${ap.id}`} className="text-sm text-accent">Aplicada en {ap.codigo} · {ap.nombre}</Link>}
        {hs.length > 0 && <p className="text-xs text-muted">Hallazgos: {hs.map((h) => codigoHall.get(h)).filter(Boolean).join(" · ")}</p>}
      </article>
    );
  };

  return (
    <>
      <Aviso ok={sp.ok} error={sp.error} />
      <div className="flex flex-col gap-2">
        <Link href={`${base}/mesas`} className="text-xs text-muted">Mesas /</Link>
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-sm text-accent">{mesa.codigo}</span>
          <Chip tono={st.tono}>{st.label}</Chip>
          <span className="text-xs text-muted">{fechaMesa(mesa.fecha)}{mesa.lugar ? ` · ${mesa.lugar}` : ""}{mesa.cerrada_en ? ` · cerrada el ${fechaMesa(mesa.cerrada_en)}` : ""}</span>
          <span className="flex-1" />
          {mesa.guion.length > 0 && <a href={`/presentar/${p.codigo}/${mesa.id}`} target="_blank" rel="noopener" className="btn py-1 text-xs">Presentar</a>}
          {mesa.guion.length > 0 && <a href={`/presentar/${p.codigo}/${mesa.id}?modo=imprimir`} target="_blank" rel="noopener" className="btn-ghost py-1 text-xs" title="Todo el guion en láminas, para guardarlo como PDF por si falla la red">Respaldo en PDF</a>}
          {puedeEditar && mesa.estado === "preparacion" && botonEstado("lista", "Marcar lista")}
          {puedeEditar && mesa.estado === "lista" && botonEstado("preparacion", "Volver a preparación")}
          {puedeEditar && ["preparacion", "lista"].includes(mesa.estado) && botonEstado("en_curso", "Iniciar la mesa")}
          {puedeEditar && mesa.estado === "en_curso" && (
            <Modal boton="Cerrar la mesa" titulo={`Cerrar ${mesa.codigo}`} claseBoton="py-1 text-xs" ancho="md">
              <form action={estadoMesa} className="flex flex-col gap-3 text-sm">
                {comunes}{oculto("estado", "cerrada")}
                <p className="text-muted">{decisiones.filter((d) => d.estado === "abierta").length} registro(s) siguen abiertos; quedan en el registro para la próxima mesa.</p>
                <label className="flex flex-col gap-1 text-xs text-muted">Minuta<textarea name="minuta" rows={10} maxLength={20000} defaultValue={mesa.minuta ?? ""} className="input" placeholder="Asistentes por rol, puntos tratados, acuerdos…" /></label>
                <button className="btn self-start">Cerrar con esta minuta</button>
              </form>
            </Modal>
          )}
          {esPm && cerrada && !publicada && botonEstado("en_curso", "Reabrir")}
          {puedeEditar && (
            <Modal boton="Editar datos" titulo={`Datos de ${mesa.codigo}`} principal={false} claseBoton="py-1 text-xs" ancho="md">
              <FormMesa ruta={ruta} proyecto={p.id} hitos={(hitos.data ?? []) as { id: string; titulo: string; fecha: string }[]} m={mesa} />
            </Modal>
          )}
          {esPm && (
            <Modal boton="Borrar" titulo={`Borrar ${mesa.codigo}`} principal={false} claseBoton="py-1 text-xs text-bad" ancho="sm">
              <form action={eliminarMesa} className="flex flex-col gap-3 text-sm">
                {comunes}{oculto("lista", `${base}/mesas`)}
                <p>Se borran la mesa y su guion. Sus {decisiones.length} registro(s) se conservan en el registro de decisiones, sin mesa.</p>
                <button className="btn self-start bg-[var(--bad)]">Borrar la mesa</button>
              </form>
            </Modal>
          )}
        </div>
        <h2 className="font-display text-xl font-semibold">{mesa.titulo}</h2>
        {mesa.objetivo && <p className="max-w-3xl whitespace-pre-line text-sm text-muted">{mesa.objetivo}</p>}
      </div>

      <Seccion titulo={`Guion de vistas (${mesa.guion.length}${minutos ? ` · ${minutos} min` : ""})`} accion={puedeEditar && !cerrada && (
        <Modal boton="Agregar vista" titulo="Agregar una vista al guion" ancho="md">
          <FormVista ocultos={ocultos} escenarios={escs} decisiones={decisiones.filter((d) => d.clase === "decision").map((d) => ({ id: d.id, codigo: d.codigo, pregunta: d.pregunta }))} />
        </Modal>
      )}>
        {mesa.guion.length ? (
          <ol className="card divide-y divide-line">
            {mesa.guion.map((v, i) => (
              <li key={v.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5 text-sm">
                <span className="w-6 text-right font-mono text-xs text-muted">{i + 1}</span>
                <span className="w-40 shrink-0 text-xs text-muted">{TIPOS_VISTA[v.tipo].label}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{tituloVista(v, nombres)}</span>
                  {v.nota && <span className="block text-xs text-muted">Nota: {v.nota}</span>}
                </span>
                {v.minutos && <span className="text-xs text-muted tabular">{v.minutos} min</span>}
                {puedeEditar && !cerrada && (
                  <span className="flex gap-1">
                    {i > 0 && <form action={moverVista}>{comunes}{oculto("vista_id", v.id)}{oculto("dir", "arriba")}<button className="btn-ghost px-2 py-0.5 text-xs" aria-label="Subir">↑</button></form>}
                    {i < mesa.guion.length - 1 && <form action={moverVista}>{comunes}{oculto("vista_id", v.id)}{oculto("dir", "abajo")}<button className="btn-ghost px-2 py-0.5 text-xs" aria-label="Bajar">↓</button></form>}
                    <form action={quitarVista}>{comunes}{oculto("vista_id", v.id)}<button className="btn-ghost px-2 py-0.5 text-xs text-bad" aria-label="Quitar">✕</button></form>
                  </span>
                )}
              </li>
            ))}
          </ol>
        ) : <div className="card p-5 text-sm text-muted">El guion está vacío. Agrega vistas en el orden en que se presentarán: una portada, el organigrama de cada escenario, sus diferencias, el tablero y las preguntas de decisión.</div>}
      </Seccion>

      <Seccion titulo={`Decisiones, acuerdos, acciones y pendientes (${decisiones.length})`} accion={puedeEditar && (
        <Modal boton="Nueva pregunta o registro" titulo={`Registrar en ${mesa.codigo}`} ancho="lg" abierto={sp.nueva === "1"}>
          <FormDecision ocultos={ocultos} escenarios={escs} hallazgos={halls} mesa={mesa.id} conGuion />
        </Modal>
      )}>
        {decisiones.length ? <div className="flex flex-col gap-3">{decisiones.map(tarjeta)}</div>
          : <div className="card p-5 text-sm text-muted">Prepara aquí las preguntas de decisión con sus opciones y la recomendación del equipo; durante la mesa se registran los acuerdos, acciones y pendientes.</div>}
      </Seccion>

      {ramas.length > 0 && (
        <Seccion titulo={`Hipótesis de sesión (${ramas.length})`}>
          <div className="card divide-y divide-line">
            {ramas.map((e) => (
              <Link key={e.id} href={`${base}/escenarios/${e.id}`} className="flex flex-wrap items-center gap-2 px-4 py-2.5 text-sm hover:bg-surface-2">
                <span className="font-mono text-xs text-accent">{e.codigo}</span><span className="font-medium">{e.nombre}</span>
                <span className="text-xs text-muted">desde {escDe.get(e.base_id ?? "")?.codigo ?? "—"}</span>
                <Chip tono={ESTADOS_ESCENARIO_RAMA[e.estado]?.tono ?? "muted"}>{ESTADOS_ESCENARIO_RAMA[e.estado]?.label ?? e.estado}</Chip>
              </Link>
            ))}
          </div>
          <p className="text-xs text-muted">Las hipótesis no entran al tablero. Si la mesa adopta una, el PM la convierte en escenario desde su página.</p>
        </Seccion>
      )}

      {mesa.minuta && (
        <Seccion titulo="Minuta" accion={
          esPm && cerrada && !publicada ? (
            <Modal boton="Publicar al comité" titulo={`Publicar la minuta de ${mesa.codigo}`} ancho="md">
              <form action={publicarMinuta} className="flex flex-col gap-3 text-sm">
                {comunes}{oculto("guardia_ok", bloquea ? "0" : "1")}{oculto("requiere_confirmar", confirmar ? "1" : "0")}
                <p>El comité verá la minuta y lo registrado en la mesa (sin hallazgos ni recomendaciones internas; lo sensible, solo el comité) y la confirmará: valida, valida con ajustes o no valida. Publicada, la minuta ya no se edita.</p>
                {guardia && guardia.fallas.length > 0 ? (
                  <ul className="flex flex-col gap-1.5 rounded-md border border-line p-3 text-xs">
                    {guardia.fallas.map((f, i) => <li key={i}><Chip tono={f.nivel === "bloquea" ? "bad" : f.nivel === "confirmar" ? "warn" : "muted"}>{f.nivel === "bloquea" ? "Bloquea" : f.nivel === "confirmar" ? "Confirmar" : "Aviso"}</Chip> <b>{CONTROLES[f.control] ?? f.control}</b> · {f.seccion ?? ""} {f.donde}: <span className="text-muted">{f.fragmento}</span></li>)}
                  </ul>
                ) : <p className="rounded-md bg-ok-soft p-2 text-xs text-ok">La guardia de publicación no encontró nada que impida publicarla.</p>}
                {bloquea > 0 && <p className="text-xs text-bad">Corrige la minuta o el registro antes de publicar (reabre la mesa para editar la minuta).</p>}
                {confirmar > 0 && <label className="flex items-start gap-2 text-xs"><input type="checkbox" name="confirmo" className="mt-0.5" /> Confirmo que los nombres señalados pueden ir en la minuta.</label>}
                <label className="flex flex-col gap-1 text-xs text-muted">Plazo para confirmar<input type="date" name="plazo" required min={hoyCaracas()} defaultValue={sumarHabiles(hoyCaracas(), 3)} className="input" /></label>
                <button className="btn self-start" disabled={bloquea > 0}>Publicar en el portal</button>
              </form>
            </Modal>
          ) : esPm && publicada && !idsConf.length ? (
            <form action={retirarMinuta}>{comunes}<button className="btn-ghost py-1 text-xs">Retirar del portal</button></form>
          ) : undefined
        }>
          <div className="card whitespace-pre-line p-5 text-sm">{m(mesa.minuta)}</div>
          {publicada ? (
            <div className="card flex flex-col gap-2 p-4 text-sm">
              <p><b>Publicada al comité</b> el {fechaHora(mesa.minuta_publicada_en)} · plazo {mesa.plazo_confirmacion} · {idsConf.length} de {integrantes} integrante(s) respondieron.</p>
              {(confs ?? []).map((c) => (
                <p key={c.perfil_id as string} className="flex flex-wrap items-center gap-2"><Chip tono={VEREDICTOS_MINUTA[c.veredicto as string].tono}>{VEREDICTOS_MINUTA[c.veredicto as string].label}</Chip><span>{nombreConf.get(c.perfil_id as string) ?? "Integrante del comité"}</span><span className="text-xs text-muted">{fechaHora(c.en as string)}</span>{c.comentario && <span className="w-full text-xs">«{c.comentario as string}»</span>}</p>
              ))}
              {vencido && idsConf.length < integrantes && <p className="text-xs text-muted">Venció el plazo: para quien no respondió vale lo registrado, y el acta lo dice así («registrado en sesión del {fechaMesa(mesa.fecha)}»).</p>}
            </div>
          ) : cerrada && <p className="text-xs text-muted">{esPm ? "Revísala y publícala al comité para que la confirme en el portal." : "El PM la revisa y la publica al comité."}</p>}
        </Seccion>
      )}
    </>
  );
}
