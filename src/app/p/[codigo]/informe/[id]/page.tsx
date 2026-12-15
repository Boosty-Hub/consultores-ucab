import Link from "next/link";
import { Modal } from "@/components/Modal";
import { notFound } from "next/navigation";
import { Aviso } from "@/components/Aviso";
import { TablaInforme } from "@/components/Informe";
import { Chip, Seccion } from "@/components/ui";
import { supa } from "@/lib/supabase/server";
import { diaCaracas, dimensionesDe, etiquetaDimension, fechaCorta, proyectoPorCodigo, rolEnProyecto } from "@/lib/datos";
import { resolverVista } from "@/lib/informe";
import { ESTADOS_ENTREGABLE, ESTADOS_SECCION, VISTAS, type EstadoEntregable, type EstadoSeccion, type TablaDato } from "@/lib/informe-campos";
import { mascaraDe } from "@/lib/nombres";
import { agregarBloque, agregarSeccion, congelarVersion, eliminarBloque, eliminarEntregable, eliminarSeccion, estadoEntregable, guardarBloque, guardarSeccion, moverBloque, moverSeccion } from "../actions";

type Sec = { id: string; codigo: string; titulo: string; proposito: string | null; estado: EstadoSeccion; responsable_id: string | null; dimensiones: string[] };
type Blo = { id: string; seccion_id: string; tipo: string; contenido: Record<string, unknown>; hallazgo_ids: string[] };
type Hal = { id: string; codigo: string; titulo: string; dimension: string };

export default async function EditorInforme({ params, searchParams }: PageProps<"/p/[codigo]/informe/[id]">) {
  const { codigo, id } = await params;
  const sp = await searchParams;
  const p = await proyectoPorCodigo(codigo);
  const rol = await rolEnProyecto(p.id);
  if (rol === "coordinacion") notFound();
  const esPm = rol === "socio_admin" || rol === "pm";
  const s = await supa();
  const e = s.schema("entregables");
  const { data: ent } = await e.from("entregable").select("id, codigo, titulo, estado, responsable_id").eq("id", id).eq("proyecto_id", p.id).maybeSingle();
  if (!ent) notFound();
  const [{ data: secs }, { data: bls }, { data: vers }, { data: hs }, { data: als }, { data: fs }, { data: perfiles }, { data: escs }, { count: dudas }, mascara] = await Promise.all([
    e.from("seccion").select("id, codigo, titulo, proposito, estado, responsable_id, dimensiones").eq("entregable_id", id).order("orden").order("codigo"),
    e.from("bloque").select("id, seccion_id, tipo, contenido, hallazgo_ids").eq("proyecto_id", p.id).order("orden").order("creado_en").limit(5000),
    e.from("version").select("id, numero, etiqueta, motivo, congelado_en, hash").eq("entregable_id", id).order("numero", { ascending: false }),
    s.schema("evidencia").from("hallazgo").select("id, codigo, titulo, dimension").eq("proyecto_id", p.id).eq("estado", "validado").order("codigo"),
    s.schema("evidencia").from("alerta").select("id, titulo, modulo").eq("proyecto_id", p.id).eq("estado", "abierta").order("detectada_en", { ascending: false }).limit(60),
    s.schema("gestion").from("fuente").select("id, nombre, entidad").eq("proyecto_id", p.id).in("entidad", ["demanda", "carga"]).order("nombre"),
    s.schema("core").from("perfil").select("id, nombre").eq("tipo", "equipo").eq("activo", true).order("nombre"),
    s.schema("org").from("escenario").select("id, codigo, nombre").eq("proyecto_id", p.id).eq("rama", false).neq("estado", "descartado").order("numero"),
    s.schema("org").from("decision_pendiente").select("id", { count: "exact", head: true }).eq("proyecto_id", p.id).eq("estado", "abierta"),
    mascaraDe(p),
  ]);
  const idsVer = (vers ?? []).map((v) => v.id);
  const [{ data: pubs }, { data: obsA }] = idsVer.length ? await Promise.all([
    e.from("publicacion").select("id, version_id, retirada_en").in("version_id", idsVer),
    e.from("observacion").select("publicacion_id").eq("proyecto_id", p.id).eq("estado", "abierta"),
  ]) : [{ data: [] }, { data: [] }];
  const pubDe = new Map((pubs ?? []).map((x) => [x.version_id as string, x]));
  const abiertasDe = (pubId: string) => (obsA ?? []).filter((o) => o.publicacion_id === pubId).length;
  const S = (secs ?? []) as Sec[];
  const idsSec = new Set(S.map((x) => x.id));
  const B = ((bls ?? []) as Blo[]).filter((b) => idsSec.has(b.seccion_id));
  const H = ((hs ?? []) as Hal[]).map((h) => ({ ...h, titulo: mascara(h.titulo) }));
  const hDe = new Map(H.map((h) => [h.id, h]));
  const usados = new Set(B.flatMap((b) => b.hallazgo_ids));
  const libres = H.filter((h) => !usados.has(h.id));
  const dims = dimensionesDe(p);
  const nombre = new Map((perfiles ?? []).map((x) => [x.id, x.nombre]));
  const ruta = `/p/${p.codigo}/informe/${id}`;
  const comun = (extra: Record<string, string>) => <>{Object.entries({ ruta, proyecto_id: p.id, ...extra }).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}</>;

  // Datos vivos de los bloques «dato» (cada vista se resuelve una vez)
  const tablas = new Map<string, TablaDato>();
  for (const b of B.filter((x) => x.tipo === "dato")) {
    const k = JSON.stringify(b.contenido);
    if (!tablas.has(k)) tablas.set(k, await resolverVista(s, p.id, p.config, String(b.contenido.vista ?? ""), (b.contenido.parametros ?? {}) as Record<string, string>));
  }
  const opcionesDato = VISTAS.flatMap((v) => v.parametro === "ninguno" ? [{ valor: v.clave, label: `${v.modulo} · ${v.nombre}` }]
    : v.parametro === "escenario" ? [{ valor: `${v.clave}|actual`, label: `${v.modulo} · Estructura actual` }, ...(escs ?? []).map((x) => ({ valor: `${v.clave}|${x.id}`, label: `${v.modulo} · ${x.codigo} · ${x.nombre}`.slice(0, 140) }))]
    : v.parametro === "alerta" ? (als ?? []).map((a) => ({ valor: `${v.clave}|${a.id}`, label: `Alerta · ${a.titulo}`.slice(0, 140) }))
    : (fs ?? []).filter((f) => f.entidad === (v.parametro === "fuente_demanda" ? "demanda" : v.parametro === "fuente_carga" ? "carga" : "cartera")).map((f) => ({ valor: `${v.clave}|${f.id}`, label: `${v.modulo} · ${v.nombre} · ${f.nombre}` })));
  const textos = B.filter((b) => b.tipo === "texto");
  const sinSustento = textos.filter((b) => !b.hallazgo_ids.some((x) => hDe.has(x))).length;
  const st = ESTADOS_ENTREGABLE[ent.estado as EstadoEntregable];

  const CheckHallazgos = ({ marcados, sugeridos }: { marcados: string[]; sugeridos: Hal[] }) => {
    const lista = [...H.filter((h) => marcados.includes(h.id)), ...sugeridos.filter((h) => !marcados.includes(h.id)), ...H.filter((h) => !marcados.includes(h.id) && !sugeridos.includes(h))];
    return H.length ? (
      <details className="text-xs">
        <summary className="cursor-pointer text-muted">Hallazgos que lo sostienen ({marcados.filter((x) => hDe.has(x)).length})</summary>
        <div className="mt-1 flex max-h-52 flex-col gap-1 overflow-y-auto">
          {lista.map((h) => <label key={h.id} className="flex items-start gap-2"><input type="checkbox" name="hallazgo_ids" value={h.id} defaultChecked={marcados.includes(h.id)} className="mt-0.5" /><span><span className="font-mono text-muted">{h.codigo}</span> {h.titulo} <span className="text-muted">· {etiquetaDimension(h.dimension, p)}</span></span></label>)}
        </div>
      </details>
    ) : <p className="text-xs text-muted">Aún no hay hallazgos validados para respaldar el texto.</p>;
  };

  return (
    <>
      <Aviso ok={sp.ok} error={sp.error} />
      <div className="flex flex-col gap-2">
        <Link href={`/p/${p.codigo}/informe`} className="text-xs text-muted">Informe /</Link>
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-sm text-accent">{ent.codigo}</span>
          <Chip tono={st.tono}>{st.label}</Chip>
          <Link href={`${ruta}/vista`} className="btn-ghost py-1 text-xs">Vista previa e impresión</Link>
          <Modal boton="Nueva sección" titulo="Nueva sección del entregable" principal={false} claseBoton="py-1 text-xs" ancho="sm">
              <form action={agregarSeccion} className="flex flex-col gap-3">
                {comun({ entregable_id: id })}
                <input name="titulo" required className="input" placeholder="Título de la sección" aria-label="Título de la nueva sección" />
                <button className="btn self-start">Agregar sección</button>
              </form>
          </Modal>
        </div>
        <h2 className="font-display text-xl font-semibold">{ent.titulo}</h2>
        <p className="text-xs text-muted">{S.length} secciones · {textos.length} párrafo(s), {sinSustento ? <b className="text-warn">{sinSustento} sin hallazgo que lo sostenga</b> : "todos con sustento"} · {H.length} hallazgo(s) validado(s) en el proyecto, {libres.length} sin usar</p>
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="flex flex-col gap-6">
          {S.map((sec, i) => {
            const bs = B.filter((b) => b.seccion_id === sec.id);
            const sugeridos = libres.filter((h) => !sec.dimensiones.length || sec.dimensiones.includes(h.dimension));
            const est = ESTADOS_SECCION[sec.estado];
            return (
              <section key={sec.id} id={`s-${sec.id}`} className="card flex flex-col gap-3 p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-display min-w-0 flex-1 text-lg font-semibold">{sec.codigo}. {sec.titulo}</h3>
                  <Chip tono={est.tono}>{est.label}</Chip>
                  {sec.responsable_id && <span className="text-xs text-muted">{nombre.get(sec.responsable_id)}</span>}
                  <form action={moverSeccion} className="flex gap-1">{comun({ entregable_id: id, id: sec.id })}
                    <button name="dir" value="arriba" disabled={i === 0} className="btn-ghost px-2 py-0.5 text-xs" aria-label="Subir sección">↑</button>
                    <button name="dir" value="abajo" disabled={i === S.length - 1} className="btn-ghost px-2 py-0.5 text-xs" aria-label="Bajar sección">↓</button>
                  </form>
                </div>
                {sec.proposito && <p className="text-sm text-muted">{sec.proposito}</p>}
                <details className="text-sm">
                  <summary className="cursor-pointer text-xs text-muted">Editar sección (título, propósito, estado, responsable, dimensiones)</summary>
                  <form action={guardarSeccion} className="mt-2 flex flex-col gap-2" key={`${sec.id}-${sec.estado}-${sec.titulo}`}>
                    {comun({ id: sec.id })}
                    <input name="titulo" defaultValue={sec.titulo} className="input" aria-label="Título de la sección" />
                    <textarea name="proposito" defaultValue={sec.proposito ?? ""} className="input min-h-14" placeholder="Propósito: qué responde esta sección" aria-label="Propósito" />
                    <div className="flex flex-wrap gap-3 text-xs text-muted">
                      <label className="flex flex-col gap-1">Estado<select name="estado" defaultValue={sec.estado} className="input py-1">{Object.entries(ESTADOS_SECCION).map(([k, v]) => <option key={k} value={k} disabled={k === "validado" && !esPm}>{v.label}</option>)}</select></label>
                      <label className="flex flex-col gap-1">Responsable<select name="responsable_id" defaultValue={sec.responsable_id ?? ""} className="input py-1"><option value="">—</option>{(perfiles ?? []).map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}</select></label>
                    </div>
                    <fieldset className="flex flex-wrap gap-3 text-xs"><legend className="text-muted">Se nutre de las dimensiones (sugiere hallazgos)</legend>{dims.map((d) => <label key={d} className="flex items-center gap-1"><input type="checkbox" name="dimensiones" value={d} defaultChecked={sec.dimensiones.includes(d)} />{etiquetaDimension(d, p)}</label>)}</fieldset>
                    <div className="flex gap-2"><button className="btn py-1 text-xs">Guardar</button></div>
                  </form>
                  {esPm && <form action={eliminarSeccion} className="mt-2">{comun({ entregable_id: id, id: sec.id })}<button className="text-xs text-muted hover:text-bad">Eliminar la sección y su contenido</button></form>}
                </details>

                <div className="flex flex-col gap-3">
                  {bs.map((b, j) => {
                    const sost = b.hallazgo_ids.filter((x) => hDe.has(x));
                    return (
                      <div key={b.id} id={`b-${b.id}`} className={`flex flex-col gap-2 rounded-md border p-3 ${b.tipo === "nota_interna" ? "border-dashed border-warn" : "border-line"}`}>
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          {b.tipo === "texto" && (sost.length ? <Chip tono="ok">Sostenido por {sost.map((x) => hDe.get(x)!.codigo).join(", ")}</Chip> : <Chip tono="warn">Sin hallazgo que lo sostenga</Chip>)}
                          {b.tipo === "nota_interna" && <Chip tono="warn">Nota interna · no sale al cliente</Chip>}
                          {b.tipo === "hallazgo" && <Chip tono="info">Hallazgo con su cita</Chip>}
                          {b.tipo === "dato" && <Chip tono="info">Dato vivo · se fija al congelar</Chip>}
                          <span className="flex-1" />
                          <form action={moverBloque} className="flex gap-1">{comun({ seccion_id: sec.id, id: b.id })}
                            <button name="dir" value="arriba" disabled={j === 0} className="btn-ghost px-2 py-0.5 text-xs" aria-label="Subir bloque">↑</button>
                            <button name="dir" value="abajo" disabled={j === bs.length - 1} className="btn-ghost px-2 py-0.5 text-xs" aria-label="Bajar bloque">↓</button>
                          </form>
                          <form action={eliminarBloque}>{comun({ id: b.id })}<button className="btn-ghost px-2 py-0.5 text-xs" aria-label="Eliminar bloque">✕</button></form>
                        </div>
                        {(b.tipo === "texto" || b.tipo === "nota_interna") && (
                          <form action={guardarBloque} className="flex flex-col gap-2" key={`${b.id}-${String(b.contenido.md).length}-${b.hallazgo_ids.join()}`}>
                            {comun({ id: b.id })}
                            <textarea name="md" defaultValue={String(b.contenido.md ?? "")} className="input min-h-28 text-sm" aria-label="Texto del bloque" />
                            {b.tipo === "texto" && <CheckHallazgos marcados={b.hallazgo_ids} sugeridos={sugeridos} />}
                            <button className="btn self-start py-1 text-xs">Guardar texto</button>
                          </form>
                        )}
                        {b.tipo === "hallazgo" && (() => { const h = hDe.get(String(b.contenido.hallazgo_id)); return h ? <p className="text-sm"><span className="font-mono text-xs text-muted">{h.codigo}</span> <b>{h.titulo}</b> <Link className="text-xs text-accent" href={`/p/${p.codigo}/hallazgos/${h.id}`}>ver citas →</Link></p> : <p className="text-sm text-warn">El hallazgo ya no está validado: no saldrá en el informe.</p>; })()}
                        {b.tipo === "dato" && <TablaInforme t={tablas.get(JSON.stringify(b.contenido))!} />}
                      </div>
                    );
                  })}
                  {!bs.length && <p className="text-sm text-muted">Sección vacía.</p>}
                </div>

                <details className="rounded-md bg-surface-2 p-3 text-sm">
                  <summary className="cursor-pointer text-xs font-semibold">Agregar contenido</summary>
                  <div className="mt-2 flex flex-col gap-3">
                    <form action={agregarBloque} className="flex flex-col gap-2">
                      {comun({ seccion_id: sec.id })}
                      <textarea name="md" className="input min-h-24" placeholder={"Párrafo del informe. Formato: línea en blanco entre párrafos, «- » para listas, **negrita**."} aria-label="Nuevo texto" />
                      <CheckHallazgos marcados={[]} sugeridos={sugeridos} />
                      <div className="flex flex-wrap gap-2"><button name="tipo" value="texto" className="btn py-1 text-xs">Agregar texto</button><button name="tipo" value="nota_interna" className="btn-ghost py-1 text-xs">Agregar como nota interna</button></div>
                    </form>
                    {H.length > 0 && (
                      <form action={agregarBloque} className="flex flex-wrap items-center gap-2">
                        {comun({ seccion_id: sec.id, tipo: "hallazgo" })}
                        <select name="hallazgo_id" className="input min-w-0 flex-1 py-1 text-xs" aria-label="Hallazgo a insertar"><option value="">Hallazgo validado con su cita…</option>{[...sugeridos, ...H.filter((h) => !sugeridos.includes(h))].map((h) => <option key={h.id} value={h.id}>{h.codigo} · {h.titulo.slice(0, 110)}</option>)}</select>
                        <button className="btn-ghost py-1 text-xs">Insertar</button>
                      </form>
                    )}
                    <form action={agregarBloque} className="flex flex-wrap items-center gap-2">
                      {comun({ seccion_id: sec.id, tipo: "dato" })}
                      <select name="vista" className="input min-w-0 flex-1 py-1 text-xs" aria-label="Dato a insertar"><option value="">Dato de un módulo…</option>{opcionesDato.map((o) => <option key={o.valor} value={o.valor}>{o.label}</option>)}</select>
                      <button className="btn-ghost py-1 text-xs">Insertar</button>
                    </form>
                  </div>
                </details>
              </section>
            );
          })}
        </div>

        <aside className="panel-lateral flex flex-col gap-4">
          <Seccion titulo="Entregable">
            <form action={estadoEntregable} className="card flex flex-col gap-2 p-3 text-sm" key={`${ent.estado}-${ent.titulo}`}>
              {comun({ id })}
              <input name="titulo" defaultValue={ent.titulo} className="input" aria-label="Título del entregable" />
              <select name="estado" defaultValue={ent.estado} className="input" aria-label="Estado del entregable">{Object.entries(ESTADOS_ENTREGABLE).map(([k, v]) => <option key={k} value={k} disabled={["validado", "publicado"].includes(k) && !esPm}>{v.label}</option>)}</select>
              <select name="responsable_id" defaultValue={ent.responsable_id ?? ""} className="input" aria-label="Responsable"><option value="">Responsable…</option>{(perfiles ?? []).map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}</select>
              <button className="btn self-start py-1 text-xs">Guardar</button>
            </form>
          </Seccion>
          <Seccion titulo={`Versiones (${vers?.length ?? 0})`}>
            <div className="card flex flex-col gap-2 p-3 text-sm">
              {(vers ?? []).map((v) => { const pu = pubDe.get(v.id); const ab = pu ? abiertasDe(pu.id) : 0; return <Link key={v.numero} href={`${ruta}/v/${v.numero}`} className="flex flex-col hover:text-accent"><span><b>{v.etiqueta}</b> · {fechaCorta(diaCaracas(v.congelado_en))} {pu && !pu.retirada_en && <Chip tono="info">en el portal</Chip>} {ab > 0 && <Chip tono="warn">{ab} observación(es)</Chip>}</span><span className="truncate text-xs text-muted">{v.motivo}</span></Link>; })}
              {!vers?.length && <p className="text-xs text-muted">Aún no hay versiones congeladas.</p>}
              {esPm && (
                <form action={congelarVersion} className="flex flex-col gap-2 border-t border-line pt-2">
                  {comun({ id })}
                  <input name="motivo" className="input" placeholder="Motivo (p. ej., para el comité)" aria-label="Motivo de la versión" />
                  <button className="btn-ghost self-start py-1 text-xs">Congelar versión</button>
                  <p className="text-xs text-muted">Fija los datos vivos y deja fuera las notas internas. Una versión no se cambia ni se borra.</p>
                </form>
              )}
            </div>
          </Seccion>
          <Seccion titulo="Para revisar">
            <div className="card flex flex-col gap-1.5 p-3 text-sm">
              <Link href={`/p/${p.codigo}/hallazgos?estado=validado`} className="hover:text-accent">{libres.length} hallazgo(s) validado(s) sin usar →</Link>
              <Link href={`/p/${p.codigo}/alertas`} className="hover:text-accent">{als?.length ?? 0}{(als?.length ?? 0) >= 60 ? "+" : ""} alerta(s) de cruce abiertas →</Link>
              <Link href={`/p/${p.codigo}/dudas`} className="hover:text-accent">{dudas ?? 0} duda(s) por responder →</Link>
            </div>
          </Seccion>
          {esPm && (
            <details className="text-xs text-muted">
              <summary className="cursor-pointer">Eliminar el entregable</summary>
              <form action={eliminarEntregable} className="mt-2 flex gap-2">{comun({ id })}<input name="confirmar" className="input py-1 text-xs" placeholder="Escribe ELIMINAR" aria-label="Confirmar" /><button className="btn-ghost py-1 text-xs">Eliminar</button></form>
            </details>
          )}
        </aside>
      </div>
    </>
  );
}
