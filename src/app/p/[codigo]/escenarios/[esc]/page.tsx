import Link from "next/link";
import { notFound } from "next/navigation";
import { Aviso } from "@/components/Aviso";
import { Modal } from "@/components/Modal";
import { Chip, Kpi, Seccion } from "@/components/ui";
import { supa } from "@/lib/supabase/server";
import { proyectoPorCodigo, rolEnProyecto } from "@/lib/datos";
import { catalogosDe } from "@/lib/catalogos";
import { apilarSugerido, configEstructura } from "@/lib/organigrama";
import { ACCIONES_CAMBIO, ESTADOS_ESCENARIO, MARCAS, MARCAS_ANTES, comparar, marcasAntes, marcasDe, type Diferencia } from "@/lib/escenarios";
import { cadena, cambiosDe, cargosPorUnidad, escenariosDe, estructuraActual, filasEscenario, fusionesDe, nodosDe, refsDe } from "@/lib/escenarios-datos";
import { fechaHora } from "@/lib/usuarios";
import { editarEscenario, eliminarEscenario, estadoEscenario, promoverEscenario } from "../actions";
import { AvisoProyeccion } from "./AvisoProyeccion";
import { LadoALado } from "./LadoALado";
import { Editor } from "./Editor";

export default async function EscenarioPagina({ params, searchParams }: PageProps<"/p/[codigo]/escenarios/[esc]">) {
  const { codigo, esc } = await params;
  const sp = await searchParams;
  const p = await proyectoPorCodigo(codigo);
  const rol = await rolEnProyecto(p.id);
  const esPm = rol === "pm" || rol === "socio_admin";
  const puedeEditar = rol !== "coordinacion";
  const todos = await escenariosDe(p.id);
  const e = todos.find((x) => x.id === esc);
  if (!e) notFound();
  // Una hipótesis de sesión se compara, por omisión, con el escenario del que nace.
  const con = typeof sp.con === "string" && (sp.con === "actual" || todos.some((x) => x.id === sp.con && x.id !== e.id)) ? sp.con : e.rama && e.base_id ? e.base_id : "actual";
  const lado = sp.vista === "lado";
  const s = await supa();
  const [filas, actual, cats, cargos, cambios] = await Promise.all([
    filasEscenario(e.id), estructuraActual(p.id), catalogosDe(p.id, ["tipo_unidad"]), cargosPorUnidad(p.id),
    cambiosDe([...new Set([...cadena(e.id, todos), ...(con !== "actual" ? cadena(con, todos) : [])])]),
  ]);
  const filasCon = con === "actual" ? null : await filasEscenario(con);
  const B = refsDe(filas);
  const A = filasCon ? refsDe(filasCon) : actual.refs;
  const difs = comparar(A, B, fusionesDe(cambios));
  const marcas = marcasDe(difs, B);
  const nodosA = !lado ? [] : filasCon ? nodosDe(filasCon, cargos) : actual.unidades.map((u) => ({ id: u.id, nombre: u.nombre, codigo: u.codigo, tipo: u.tipo, padre_id: u.padre_id, activa: u.activa, cargos: cargos.get(u.id) ?? 0 }));
  const { data: mesaRama } = e.rama && e.mesa_id ? await s.schema("entregables").from("mesa").select("id, codigo").eq("id", e.mesa_id).maybeSingle() : { data: null };
  const nodos = nodosDe(filas, cargos);
  const tipos = (cats.tipo_unidad ?? []).filter((t) => t.activo).map((t) => ({ clave: t.clave, nombre: t.nombre }));
  const cfg = configEstructura(p.config as Record<string, unknown>);
  const abierto = e.estado === "borrador" || e.estado === "en_revision";
  const base = `/p/${p.codigo}`;
  const ruta = `${base}/escenarios/${e.id}?con=${con}${lado ? "&vista=lado" : ""}`;
  const nombreCon = con === "actual" ? "la estructura actual" : todos.find((x) => x.id === con)!.codigo;
  const st = ESTADOS_ESCENARIO[e.estado];
  const baseNombre = e.base_id ? todos.find((x) => x.id === e.base_id) : null;
  const delEsc = cambios.filter((c) => c.escenario_id === e.id);
  const ids = [...new Set(delEsc.map((c) => c.por).filter(Boolean))] as string[];
  const { data: perfiles } = ids.length ? await s.schema("core").from("perfil").select("id, nombre").in("id", ids) : { data: [] };
  const quien = new Map((perfiles ?? []).map((x) => [x.id, x.nombre as string]));
  const motivoDe = new Map<string, string>();
  for (const c of [...delEsc].reverse()) if (c.nota) motivoDe.set(c.ref, c.nota);
  const cuenta = (t: Diferencia["tipo"]) => difs.filter((d) => d.tipo === t).length;
  const oculto = (n: string, v: string) => <input type="hidden" name={n} value={v} />;
  const comunes = <>{oculto("ruta", ruta)}{oculto("proyecto_id", p.id)}{oculto("escenario_id", e.id)}</>;
  const botonEstado = (estado: string, texto: string, principal = false) => (
    <form action={estadoEscenario}>{comunes}{oculto("estado", estado)}<button className={`${principal ? "btn" : "btn-ghost"} py-1 text-xs`}>{texto}</button></form>
  );
  const cliente = (p.cliente as unknown as { nombre: string } | null)?.nombre ?? p.nombre;
  const hoy = new Intl.DateTimeFormat("es-VE", { timeZone: "America/Caracas", day: "numeric", month: "long", year: "numeric" }).format(new Date());

  const grupos: { tipo: Diferencia["tipo"]; titulo: string }[] = [
    { tipo: "nueva", titulo: "Unidades nuevas" }, { tipo: "fusionada", titulo: "Fusionadas" }, { tipo: "eliminada", titulo: "Eliminadas" },
    { tipo: "movida", titulo: "Movidas" }, { tipo: "renombrada", titulo: "Renombradas" }, { tipo: "cambia_tipo", titulo: "Cambian de tipo" },
  ];
  const nombreRef = (refs: typeof A, ref: string | null) => (ref ? refs.find((u) => u.ref === ref)?.nombre ?? "—" : "la cima");
  const detalle = (d: Diferencia) => {
    switch (d.tipo) {
      case "nueva": return <>bajo {nombreRef(B, d.b.padre_ref)}</>;
      case "eliminada": return <>dependía de {nombreRef(A, d.a.padre_ref)}</>;
      case "fusionada": return <>en <b>{d.destino?.nombre ?? "—"}</b></>;
      case "movida": return <>de {nombreRef(A, d.a.padre_ref)} → <b>{nombreRef(B, d.b.padre_ref)}</b></>;
      case "renombrada": return <>«{d.a.nombre}» → <b>«{d.b.nombre}»</b>{(d.a.codigo ?? "") !== (d.b.codigo ?? "") ? ` (código ${d.a.codigo ?? "—"} → ${d.b.codigo ?? "—"})` : ""}</>;
      case "cambia_tipo": return <>{tipos.find((t) => t.clave === d.a.tipo)?.nombre ?? d.a.tipo ?? "sin tipo"} → <b>{tipos.find((t) => t.clave === d.b.tipo)?.nombre ?? d.b.tipo ?? "sin tipo"}</b></>;
    }
  };
  const unidadDe = (d: Diferencia) => ("b" in d ? d.b : d.a);

  return (
    <>
      <Aviso ok={sp.ok} error={sp.error} />
      <div className="flex flex-col gap-2">
        <Link href={`${base}/escenarios`} className="text-xs text-muted">Escenarios /</Link>
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-sm text-accent">{e.codigo}</span>
          <Chip tono={st.tono}>{st.label}</Chip>
          <span className="text-xs text-muted">copia de {baseNombre ? `${baseNombre.codigo} · ${baseNombre.nombre}` : "la estructura actual"}{e.congelado_en ? ` · congelado el ${fechaHora(e.congelado_en)}` : ""}</span>
          <span className="flex-1" />
          {e.rama && esPm && e.estado !== "descartado" && <form action={promoverEscenario}>{comunes}<button className="btn py-1 text-xs">Convertir en escenario</button></form>}
          {!e.rama && puedeEditar && e.estado === "borrador" && botonEstado("en_revision", "Pasar a revisión")}
          {!e.rama && puedeEditar && e.estado === "en_revision" && botonEstado("borrador", "Volver a borrador")}
          {!e.rama && esPm && abierto && botonEstado("congelado", "Congelar", true)}
          {esPm && !abierto && botonEstado("borrador", "Reabrir")}
          {esPm && e.estado !== "descartado" && botonEstado("descartado", "Descartar")}
          {puedeEditar && abierto && (
            <Modal boton="Editar datos" titulo="Datos del escenario" principal={false} claseBoton="py-1 text-xs" ancho="sm">
              <form action={editarEscenario} className="flex flex-col gap-3 text-sm">
                {comunes}
                <label className="flex flex-col gap-1 text-xs text-muted">Nombre<input name="nombre" required minLength={2} maxLength={120} defaultValue={e.nombre} className="input" /></label>
                <label className="flex flex-col gap-1 text-xs text-muted">Descripción<textarea name="descripcion" rows={4} maxLength={2000} defaultValue={e.descripcion ?? ""} className="input" /></label>
                <button className="btn self-start">Guardar</button>
              </form>
            </Modal>
          )}
          {esPm && (
            <Modal boton="Borrar" titulo={`Borrar ${e.codigo}`} principal={false} claseBoton="py-1 text-xs text-bad" ancho="sm">
              <form action={eliminarEscenario} className="flex flex-col gap-3 text-sm">
                {comunes}{oculto("lista", `${base}/escenarios`)}
                <p>Se borran el escenario, sus {filas.length} unidades y su registro de {delEsc.length} cambio(s). La estructura actual no se toca. Si es para conservarlo sin cambios, mejor «Descartar».</p>
                <button className="btn self-start bg-[var(--bad)]">Borrar definitivamente</button>
              </form>
            </Modal>
          )}
        </div>
        <h2 className="font-display text-xl font-semibold">{e.nombre}</h2>
        {e.rama && (
          <p className="rounded-md bg-warn-soft px-3 py-2 text-sm text-warn">
            Borrador de sesión{mesaRama ? <> de la mesa <Link href={`${base}/mesas/${mesaRama.id}`} className="font-semibold underline">{mesaRama.codigo}</Link></> : ""}: no es un escenario oficial ni entra al tablero.
            {" "}Lo que cambies aquí se ve en la proyección de la mesa si está abierta en este navegador.{esPm ? " Si la mesa lo adopta, «Convertir en escenario»." : ""}
          </p>
        )}
        {e.rama && e.mesa_id && <AvisoProyeccion mesa={e.mesa_id} marca={`${sp.ok ?? ""}${sp.error ?? ""}`} />}
        {e.descripcion && <p className="max-w-3xl whitespace-pre-line text-sm text-muted">{e.descripcion}</p>}
      </div>

      <form className="flex flex-wrap items-center gap-2 text-sm" method="get">
        <span className="text-muted">Comparar con</span>
        <select name="con" defaultValue={con} className="input w-auto">
          <option value="actual">La estructura actual</option>
          {todos.filter((x) => x.id !== e.id).map((x) => <option key={x.id} value={x.id}>{x.codigo} · {x.nombre}</option>)}
        </select>
        <select name="vista" defaultValue={lado ? "lado" : ""} className="input w-auto" aria-label="Cómo verlo">
          <option value="">Un organigrama con marcas</option>
          <option value="lado">Lado a lado</option>
        </select>
        <button className="btn-ghost py-1">Ver</button>
      </form>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Kpi valor={nodos.filter((n) => n.activa).length} etiqueta="Unidades en el escenario" nota={`${A.filter((u) => u.activa).length} en ${nombreCon}`} />
        <Kpi valor={cuenta("nueva")} etiqueta="Nuevas" />
        <Kpi valor={cuenta("fusionada") + cuenta("eliminada")} etiqueta="Fusionadas o eliminadas" nota={`${cuenta("fusionada")} fusionadas · ${cuenta("eliminada")} eliminadas`} />
        <Kpi valor={cuenta("movida")} etiqueta="Movidas" />
        <Kpi valor={cuenta("renombrada") + cuenta("cambia_tipo")} etiqueta="Renombradas o de otro tipo" />
      </div>

      {lado ? (
        <LadoALado tipos={tipos} cfg={cfg} base={base} pie={`${e.codigo} frente a ${nombreCon} · Consultores UCAB · ${hoy} · Uso interno`}
          antes={{ nodos: nodosA, titulo: con === "actual" ? "Estructura actual" : `${nombreCon} · ${todos.find((x) => x.id === con)?.nombre ?? ""}`, marcas: marcasAntes(difs), leyenda: Object.values(MARCAS_ANTES), apilar: apilarSugerido(nodosA.filter((n) => n.activa)), archivo: `lado-${p.codigo}-antes` }}
          despues={{ nodos, titulo: `${e.codigo} · ${e.nombre}`, marcas, leyenda: Object.values(MARCAS), apilar: apilarSugerido(nodos.filter((n) => n.activa)), archivo: `lado-${p.codigo}-${e.codigo}`, marcaAgua: e.rama ? "Borrador de sesión" : undefined }} />
      ) : <Editor nodos={nodos} tipos={tipos} cfg={cfg} apilar={apilarSugerido(nodos.filter((n) => n.activa))} base={base}
        titulo={`${e.codigo} · ${e.nombre} · ${cliente}`} pie={`Escenario propuesto ${e.codigo} (${st.label.toLowerCase()}) frente a ${nombreCon} · Consultores UCAB · ${hoy} · Uso interno`} archivo={`escenario-${p.codigo}-${e.codigo}`}
        marcas={marcas} leyenda={Object.values(MARCAS)} editable={puedeEditar && abierto} escenarioId={e.id} proyectoId={p.id} ruta={ruta}
        refsActual={actual.refs.map((u) => u.ref)} sel={typeof sp.sel === "string" ? sp.sel : null} marcaAgua={e.rama ? "Borrador de sesión" : undefined} />}

      <Seccion titulo={`Diferencias con ${nombreCon} (${difs.length})`}>
        {difs.length ? (
          <div className="grid gap-4 lg:grid-cols-2">
            {grupos.filter((g) => cuenta(g.tipo)).map((g) => (
              <div key={g.tipo} className="card flex flex-col p-4">
                <h3 className="mb-2 font-display font-semibold">{g.titulo} <span className="text-sm font-normal text-muted">({cuenta(g.tipo)})</span></h3>
                <ul className="flex flex-col divide-y divide-line text-sm">
                  {difs.filter((d) => d.tipo === g.tipo).map((d, i) => {
                    const u = unidadDe(d);
                    const enB = "b" in d;
                    return (
                      <li key={i} className="flex flex-col gap-0.5 py-1.5">
                        <span>{enB ? <Link href={`${ruta}${ruta.includes("?") ? "&" : "?"}sel=${d.b.id}`} className="font-medium hover:text-accent">{u.nombre}</Link> : <span className="font-medium">{u.nombre}</span>} <span className="text-muted">· {detalle(d)}</span></span>
                        {motivoDe.get(u.ref) && <span className="text-xs text-muted">Motivo: {motivoDe.get(u.ref)}</span>}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        ) : <div className="card p-5 text-sm text-muted">Sin diferencias: el escenario es igual a {nombreCon}. Toca una caja del organigrama para cambiarla.</div>}
      </Seccion>

      <Seccion titulo={`Registro de cambios (${delEsc.length})`}>
        {delEsc.length ? (
          <div className="card overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead><tr className="border-b border-line text-left text-xs text-muted"><th className="px-4 py-2 font-medium">Cuándo</th><th className="font-medium">Cambio</th><th className="font-medium">Unidad</th><th className="font-medium">Detalle</th><th className="font-medium">Motivo</th><th className="pr-4 font-medium">Quién</th></tr></thead>
              <tbody className="divide-y divide-line">
                {delEsc.map((c) => (
                  <tr key={c.id} className="align-top">
                    <td className="whitespace-nowrap px-4 py-2 text-xs text-muted">{fechaHora(c.en)}</td>
                    <td className="py-2 pr-3">{ACCIONES_CAMBIO[c.accion] ?? c.accion}</td>
                    <td className="py-2 pr-3 font-medium">{c.nombre}</td>
                    <td className="py-2 pr-3 text-xs text-muted">{
                      c.accion === "fusiona" ? `en ${c.detalle.destino}` :
                      c.accion === "crea" ? `bajo ${c.detalle.superior ?? "la cima"}` :
                      c.accion === "elimina" ? `dependientes a ${c.detalle.superior ?? "la cima"}` :
                      c.accion === "cambia_tipo" ? `${tipos.find((t) => t.clave === c.detalle.antes)?.nombre ?? c.detalle.antes ?? "sin tipo"} → ${tipos.find((t) => t.clave === c.detalle.despues)?.nombre ?? c.detalle.despues ?? "sin tipo"}` :
                      `${c.detalle.antes ?? "la cima"} → ${c.detalle.despues ?? "la cima"}`
                    }</td>
                    <td className="py-2 pr-3 text-xs">{c.nota ?? <span className="text-warn">sin motivo</span>}</td>
                    <td className="py-2 pr-4 text-xs text-muted">{(c.por && quien.get(c.por)) || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <div className="card p-5 text-sm text-muted">Todavía no hay cambios en este escenario.</div>}
      </Seccion>
    </>
  );
}
