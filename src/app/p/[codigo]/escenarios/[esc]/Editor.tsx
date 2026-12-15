"use client";
import { useMemo } from "react";
import { Modal } from "@/components/Modal";
import { Organigrama } from "@/components/Organigrama";
import type { ConfigEstructura, MarcaCaja, NodoOrg } from "@/lib/organigrama";
import { crearUnidadEscenario, editarUnidadEscenario, eliminarUnidadEscenario, fusionarUnidadEscenario, moverUnidadEscenario } from "../actions";

type Nodo = NodoOrg & { ref: string; nota: string | null };

/** Organigrama del escenario con las marcas de la comparación y, si está abierto, las acciones de edición en la ficha. */
export function Editor(o: {
  nodos: Nodo[]; tipos: { clave: string; nombre: string }[]; cfg: ConfigEstructura; apilar: number; base: string; titulo: string; pie: string; archivo: string;
  marcas: Record<string, MarcaCaja>; leyenda: MarcaCaja[]; editable: boolean; escenarioId: string; proyectoId: string; ruta: string; refsActual: string[]; sel: string | null; marcaAgua?: string;
}) {
  const porId = useMemo(() => new Map(o.nodos.map((n) => [n.id, n])), [o.nodos]);
  const hijos = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const n of o.nodos) if (n.padre_id) m.set(n.padre_id, [...(m.get(n.padre_id) ?? []), n.id]);
    return m;
  }, [o.nodos]);
  const enActual = useMemo(() => new Set(o.refsActual), [o.refsActual]);
  const ordenados = useMemo(() => [...o.nodos].sort((a, b) => a.nombre.localeCompare(b.nombre, "es")), [o.nodos]);
  const debajo = (id: string) => {
    const s = new Set<string>([id]);
    const rec = (x: string, g = 0) => { if (g > 60) return; for (const h of hijos.get(x) ?? []) { s.add(h); rec(h, g + 1); } };
    rec(id);
    return s;
  };
  const ocultos = (u: Nodo) => (
    <>
      <input type="hidden" name="ruta" value={o.ruta} />
      <input type="hidden" name="proyecto_id" value={o.proyectoId} />
      <input type="hidden" name="escenario_id" value={o.escenarioId} />
      <input type="hidden" name="unidad_id" value={u.id} />
    </>
  );
  const motivo = (requerido = false) => (
    <label className="flex flex-col gap-1 text-xs text-muted">Motivo del cambio{requerido ? "" : " (recomendado)"}
      <textarea name="nota" rows={2} maxLength={1000} required={requerido} className="input text-sm" placeholder="Por qué: hallazgo, criterio de diseño o decisión de la mesa" />
    </label>
  );
  const selectTipo = (actual: string | null) => (
    <label className="flex flex-col gap-1 text-xs text-muted">Tipo
      <select name="tipo" defaultValue={actual ?? ""} className="input">
        <option value="">Sin tipo</option>
        {o.tipos.map((t) => <option key={t.clave} value={t.clave}>{t.nombre}</option>)}
        {actual && !o.tipos.some((t) => t.clave === actual) && <option value={actual}>{actual} (fuera del catálogo)</option>}
      </select>
    </label>
  );
  const opcionesUnidad = (excluir: Set<string>) => ordenados.filter((n) => !excluir.has(n.id)).map((n) => <option key={n.id} value={n.id}>{n.nombre}{n.codigo ? ` · ${n.codigo}` : ""}</option>);

  const ficha = (n: NodoOrg) => {
    const u = porId.get(n.id);
    if (!u) return null;
    const dep = debajo(u.id);
    const directos = hijos.get(u.id)?.length ?? 0;
    return (
      <div className="flex flex-col gap-3 border-t border-line pt-3">
        {u.nota && <p className="text-xs"><span className="text-muted">Último motivo:</span> {u.nota}</p>}
        {!enActual.has(u.ref) && <p className="text-xs text-muted">No existe en la estructura actual: se creó en un escenario.</p>}
        {o.editable ? (
          <div className="flex flex-wrap gap-2">
            <Modal boton="Editar" titulo={`Editar «${u.nombre}»`} principal={false} claseBoton="py-1 text-xs" ancho="sm">
              <form action={editarUnidadEscenario} className="flex flex-col gap-3 text-sm">
                {ocultos(u)}
                <label className="flex flex-col gap-1 text-xs text-muted">Nombre<input name="nombre" required minLength={2} maxLength={200} defaultValue={u.nombre} className="input" /></label>
                <div className="grid grid-cols-2 gap-3">
                  <label className="flex flex-col gap-1 text-xs text-muted">Código<input name="codigo" maxLength={16} defaultValue={u.codigo ?? ""} className="input font-mono uppercase" /></label>
                  {selectTipo(u.tipo)}
                </div>
                {motivo()}
                <button className="btn self-start">Guardar</button>
              </form>
            </Modal>
            <Modal boton="Mover" titulo={`Mover «${u.nombre}»`} principal={false} claseBoton="py-1 text-xs" ancho="sm">
              <form action={moverUnidadEscenario} className="flex flex-col gap-3 text-sm">
                {ocultos(u)}
                <p className="text-xs text-muted">Se mueve con todo lo que depende de ella ({dep.size - 1} unidad(es)).</p>
                <label className="flex flex-col gap-1 text-xs text-muted">Nueva unidad superior
                  <select name="padre_id" defaultValue={u.padre_id ?? ""} className="input"><option value="">— Ninguna (queda en la cima) —</option>{opcionesUnidad(dep)}</select>
                </label>
                {motivo()}
                <button className="btn self-start">Mover</button>
              </form>
            </Modal>
            <Modal boton="Agregar dependiente" titulo={`Nueva unidad bajo «${u.nombre}»`} principal={false} claseBoton="py-1 text-xs" ancho="sm">
              <form action={crearUnidadEscenario} className="flex flex-col gap-3 text-sm">
                {ocultos(u)}
                <input type="hidden" name="padre_id" value={u.id} />
                <label className="flex flex-col gap-1 text-xs text-muted">Nombre<input name="nombre" required minLength={2} maxLength={200} className="input" placeholder="Gerencia de…" /></label>
                <div className="grid grid-cols-2 gap-3">
                  <label className="flex flex-col gap-1 text-xs text-muted">Código (opcional)<input name="codigo" maxLength={16} className="input font-mono uppercase" /></label>
                  {selectTipo(null)}
                </div>
                {motivo()}
                <button className="btn self-start">Crear</button>
              </form>
            </Modal>
            <Modal boton="Fusionar en…" titulo={`Fusionar «${u.nombre}» en otra unidad`} principal={false} claseBoton="py-1 text-xs" ancho="sm">
              <form action={fusionarUnidadEscenario} className="flex flex-col gap-3 text-sm">
                {ocultos(u)}
                <p className="text-xs text-muted">«{u.nombre}» deja de existir en este escenario; sus {directos} dependiente(s) directo(s) pasan a la unidad que absorbe.</p>
                <label className="flex flex-col gap-1 text-xs text-muted">Unidad que absorbe
                  <select name="destino_id" required defaultValue="" className="input"><option value="" disabled>Elige…</option>{opcionesUnidad(dep)}</select>
                </label>
                {motivo(true)}
                <button className="btn self-start">Fusionar</button>
              </form>
            </Modal>
            <Modal boton="Eliminar" titulo={`Eliminar «${u.nombre}» del escenario`} principal={false} claseBoton="py-1 text-xs text-bad" ancho="sm">
              <form action={eliminarUnidadEscenario} className="flex flex-col gap-3 text-sm">
                {ocultos(u)}
                <input type="hidden" name="padre_actual" value={u.padre_id ?? ""} />
                <p className="text-xs text-muted">
                  Solo en este escenario: la estructura actual no cambia. {directos ? `Sus ${directos} dependiente(s) directo(s) suben a ${u.padre_id ? `«${porId.get(u.padre_id)?.nombre}»` : "la cima"}.` : "No tiene dependientes."}
                </p>
                {motivo(true)}
                <button className="btn self-start bg-[var(--bad)]">Eliminar</button>
              </form>
            </Modal>
          </div>
        ) : (
          <p className="text-xs text-muted">El escenario está cerrado: para cambiarlo, el PM lo reabre.</p>
        )}
      </div>
    );
  };

  return (
    <Organigrama nodos={o.nodos} tipos={o.tipos} cfg={o.cfg} apilarInicial={o.apilar} base={o.base} titulo={o.titulo} pie={o.pie} archivo={o.archivo}
      marcas={o.marcas} leyendaMarcas={o.leyenda} ficha={ficha} seleccionInicial={o.sel} marcaAgua={o.marcaAgua}
      enlaceUnidad={(n) => { const u = porId.get(n.id); return u && enActual.has(u.ref) ? `${o.base}/unidades/${u.ref}` : null; }} />
  );
}
