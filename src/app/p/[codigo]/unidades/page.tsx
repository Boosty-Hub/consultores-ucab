import Link from "next/link";
import { Modal } from "@/components/Modal";
import { Aviso } from "@/components/Aviso";
import { Chip, Kpi, Seccion } from "@/components/ui";
import { supa } from "@/lib/supabase/server";
import { proyectoPorCodigo, rolEnProyecto } from "@/lib/datos";
import { catalogosDe } from "@/lib/catalogos";
import { arbol, unidadesDe } from "@/lib/unidades";
import { aceptarSugerencias, asignarPendiente, cargarUnidades, crearDesdePendiente, crearUnidad, ignorarPendiente, probarNombres } from "./actions";

export default async function Unidades({ params, searchParams }: PageProps<"/p/[codigo]/unidades">) {
  const { codigo } = await params;
  const sp = await searchParams;
  const p = await proyectoPorCodigo(codigo);
  const rol = await rolEnProyecto(p.id);
  const edita = rol !== "coordinacion";
  const s = await supa();
  const [unidades, cats, { data: alias }, { data: pendientes }, { data: areas }] = await Promise.all([
    unidadesDe(p.id),
    catalogosDe(p.id, ["tipo_unidad"]),
    s.schema("org").from("alias").select("unidad_id").eq("proyecto_id", p.id),
    s.schema("org").from("alias_pendiente").select("id, texto, fuente, veces, creado_en, sugerida_id").eq("proyecto_id", p.id).eq("estado", "pendiente").order("veces", { ascending: false }).order("texto").limit(300),
    s.schema("core").from("area").select("id, codigo, nombre").eq("proyecto_id", p.id).order("orden"),
  ]);
  const tipos = cats.tipo_unidad ?? [];
  const nombreTipo = new Map(tipos.map((t) => [t.clave, t.nombre]));
  const nAlias = new Map<string, number>();
  for (const a of alias ?? []) nAlias.set(a.unidad_id, (nAlias.get(a.unidad_id) ?? 0) + 1);
  const filas = arbol(unidades);
  const nombreUnidad = new Map(unidades.map((u) => [u.id, u.nombre]));
  const conSugerencia = (pendientes ?? []).filter((x) => x.sugerida_id && nombreUnidad.has(x.sugerida_id)).length;
  const activas = unidades.filter((u) => u.activa);
  const ruta = `/p/${p.codigo}/unidades`;
  const opciones = filas.filter((f) => f.u.activa).map((f) => ({ id: f.u.id, label: `${"  ".repeat(f.nivel)}${f.u.nombre}` }));
  const ocultos = (
    <>
      <input type="hidden" name="ruta" value={ruta} />
      <input type="hidden" name="proyecto_id" value={p.id} />
    </>
  );

  return (
    <>
      <Aviso ok={sp.ok} error={sp.error} />
      <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="flex flex-col gap-1">
        <h2 className="font-display text-lg font-semibold">Unidades del cliente</h2>
        <p className="max-w-3xl text-sm text-muted">
          El catálogo de unidades con sus nombres alternativos. Cada documento que se importe resuelve sus nombres contra esta lista; lo que no reconoce
          cae en la bandeja de abajo para asignarlo una vez. Los tipos de unidad se definen en <Link href={`/p/${p.codigo}/catalogos?tipo=tipo_unidad`} className="text-accent">Catálogos</Link>.
        </p>
      </div>
        {edita && (
          <div className="flex flex-wrap gap-2">
            <Modal boton="Agregar unidad" titulo="Agregar unidad" ancho="sm">
            <form action={crearUnidad} className="flex flex-col gap-3">
              {ocultos}
              <input name="nombre" required maxLength={200} className="input" placeholder="Nombre oficial" aria-label="Nombre oficial" />
              <div className="grid grid-cols-[110px_minmax(0,1fr)] gap-2">
                <input name="codigo" maxLength={16} className="input font-mono uppercase" placeholder="Código" aria-label="Código" />
                <select name="tipo" className="input" defaultValue="" aria-label="Tipo">
                  <option value="">Tipo…</option>
                  {tipos.filter((t) => t.activo).map((t) => <option key={t.clave} value={t.clave}>{t.nombre}</option>)}
                </select>
              </div>
              <select name="padre_id" className="input" defaultValue="" aria-label="Unidad superior">
                <option value="">Sin unidad superior</option>
                {opciones.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
              </select>
              {!!areas?.length && (
                <select name="area_id" className="input" defaultValue="" aria-label="Área del proyecto">
                  <option value="">Área del proyecto (opcional)</option>
                  {areas.map((a) => <option key={a.id} value={a.id}>{a.codigo} · {a.nombre}</option>)}
                </select>
              )}
              <button className="btn self-start">Agregar</button>
            </form>
            </Modal>
            <Modal boton="Cargar varias" titulo="Cargar varias unidades" principal={false}>
            <form action={cargarUnidades} className="flex flex-col gap-2">
              {ocultos}
              <p className="text-xs text-muted">Una por línea: <span className="font-mono">Nombre | Tipo | Unidad superior | Código</span>. Sirve pegar columnas de Excel. Solo el nombre es obligatorio; las superiores pueden venir en líneas anteriores.</p>
              <textarea name="filas" rows={12} required className="input font-mono text-xs" placeholder={"Presidencia | Presidencia\nVicepresidencia de Finanzas | Vicepresidencia | Presidencia\nGerencia de Tesorería | Gerencia | Vicepresidencia de Finanzas"} />
              <input name="fuente" maxLength={300} className="input" placeholder="Fuente (p. ej. organigrama de septiembre)" aria-label="Fuente" />
              <button className="btn self-start">Cargar</button>
            </form>
            </Modal>
            <Modal boton="Probar nombres" titulo="Probar nombres de un documento" principal={false}>
            <form action={probarNombres} className="flex flex-col gap-2">
              {ocultos}
              <p className="text-xs text-muted">Pega los nombres de unidad tal como aparecen en un documento (uno por línea). Los que el catálogo no reconoce pasan a la bandeja.</p>
              <textarea name="nombres" rows={4} required className="input text-sm" />
              <input name="fuente" maxLength={300} className="input" placeholder="Documento de origen" aria-label="Documento de origen" />
              <button className="btn self-start">Probar</button>
            </form>
            </Modal>
          </div>
        )}
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Kpi valor={activas.length} etiqueta="Unidades activas" nota={unidades.length > activas.length ? `${unidades.length - activas.length} inactivas` : undefined} />
        <Kpi valor={(alias ?? []).length} etiqueta="Nombres alternativos" />
        <Kpi valor={(pendientes ?? []).length} etiqueta="Nombres sin reconocer" />
        <Kpi valor={tipos.filter((t) => t.activo).length || "—"} etiqueta="Tipos de unidad" nota={tipos.length ? undefined : "Defínelos en Catálogos"} />
      </div>

      <div className="flex flex-col gap-6">
        <div className="flex min-w-0 flex-col gap-6">
          <Seccion titulo="Estructura">
            {filas.length ? (
              <div className="card divide-y divide-line">
                {filas.map(({ u, nivel, hijos }) => (
                  <Link key={u.id} href={`${ruta}/${u.id}`} className={`flex items-center gap-2 px-4 py-2 hover:bg-surface-2 ${u.activa ? "" : "opacity-60"}`} style={{ paddingLeft: `${16 + nivel * 18}px` }}>
                    <span className="min-w-0 flex-1 truncate">
                      {nivel > 0 && <span className="text-muted">└ </span>}
                      {u.nombre}
                      {u.codigo && <span className="ml-2 font-mono text-xs text-accent">{u.codigo}</span>}
                    </span>
                    {u.tipo && <Chip tono="acc">{nombreTipo.get(u.tipo) ?? u.tipo}</Chip>}
                    {!!nAlias.get(u.id) && <span className="hidden text-xs text-muted sm:inline">{nAlias.get(u.id)} alias</span>}
                    {hijos > 0 && <span className="font-mono text-xs text-muted">{hijos}</span>}
                    {!u.activa && <Chip>inactiva</Chip>}
                  </Link>
                ))}
              </div>
            ) : (
              <div className="card p-5 text-sm text-muted">Todavía no hay unidades. Agrégalas una a una o pega la lista completa desde el organigrama o un Excel con «Cargar varias».</div>
            )}
          </Seccion>

          <div id="pendientes" className="scroll-mt-20">
          <Seccion titulo={`Nombres sin reconocer${pendientes?.length ? ` (${pendientes.length})` : ""}`}>
            {edita && conSugerencia > 1 && (
              <form action={aceptarSugerencias} className="mb-2 flex flex-wrap items-center gap-2 text-sm">
                {ocultos}
                <span className="text-muted">{conSugerencia} nombres traen una unidad sugerida (la más parecida del catálogo). Revísalas abajo antes de aceptarlas.</span>
                <button className="btn-ghost py-1">Aceptar todas las sugerencias</button>
              </form>
            )}
            {pendientes?.length ? (
              <div className="card divide-y divide-line">
                {pendientes.map((x) => (
                  <div key={x.id} className="flex flex-col gap-2 p-4">
                    <div className="flex flex-wrap items-baseline gap-2">
                      <span className="font-medium">{x.texto}</span>
                      {x.veces > 1 && <Chip tono="warn">{x.veces} veces</Chip>}
                      {x.fuente && <span className="text-xs text-muted">{x.fuente}</span>}
                      {x.sugerida_id && nombreUnidad.has(x.sugerida_id) && <span className="text-xs text-accent">¿Será {nombreUnidad.get(x.sugerida_id)}?</span>}
                    </div>
                    {edita && (
                      <div className="flex flex-wrap items-center gap-2">
                        <form action={asignarPendiente} className="flex min-w-0 flex-1 flex-wrap gap-2">
                          {ocultos}
                          <input type="hidden" name="id" value={x.id} />
                          <select name="unidad_id" className="input min-w-0 flex-1" defaultValue={x.sugerida_id && nombreUnidad.has(x.sugerida_id) ? x.sugerida_id : ""} aria-label={`Unidad para ${x.texto}`}>
                            <option value="" disabled>Es otro nombre de…</option>
                            {opciones.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
                          </select>
                          <button className="btn-ghost py-1">Asignar</button>
                        </form>
                        <form action={crearDesdePendiente}>{ocultos}<input type="hidden" name="id" value={x.id} /><button className="btn-ghost py-1">Es una unidad nueva</button></form>
                        <form action={ignorarPendiente}>{ocultos}<input type="hidden" name="id" value={x.id} /><button className="btn-ghost py-1 text-muted">Ignorar</button></form>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <div className="card p-5 text-sm text-muted">No hay nombres pendientes. Aquí aparecen los nombres de unidad que traen los documentos y que el catálogo no reconoce.</div>
            )}
          </Seccion>
          </div>
        </div>

      </div>
    </>
  );
}
