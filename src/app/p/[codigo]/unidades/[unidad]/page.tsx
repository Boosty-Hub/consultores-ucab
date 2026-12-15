import Link from "next/link";
import { notFound } from "next/navigation";
import { Aviso } from "@/components/Aviso";
import { Chip, Seccion } from "@/components/ui";
import { supa } from "@/lib/supabase/server";
import { proyectoPorCodigo, rolEnProyecto } from "@/lib/datos";
import { catalogosDe } from "@/lib/catalogos";
import { arbol, rutaDe, unidadesDe } from "@/lib/unidades";
import { agregar, formatoValor, MEDIDA } from "@/lib/dotacion";
import { agregarAlias, editarUnidad, eliminarAlias, eliminarUnidad } from "../actions";

export default async function UnidadDetalle({ params, searchParams }: PageProps<"/p/[codigo]/unidades/[unidad]">) {
  const { codigo, unidad } = await params;
  const sp = await searchParams;
  const p = await proyectoPorCodigo(codigo);
  const rol = await rolEnProyecto(p.id);
  const edita = rol !== "coordinacion";
  const esPm = rol === "pm" || rol === "socio_admin";
  const unidades = await unidadesDe(p.id);
  const u = unidades.find((x) => x.id === unidad);
  if (!u) notFound();
  const s = await supa();
  const [cats, { data: alias }, { data: areas }, { data: cargos }, { data: dots }, { data: imps }] = await Promise.all([
    catalogosDe(p.id, ["tipo_unidad"]),
    s.schema("org").from("alias").select("id, texto, fuente, creado_en").eq("unidad_id", u.id).order("texto"),
    s.schema("core").from("area").select("id, codigo, nombre").eq("proyecto_id", p.id).order("orden"),
    s.schema("org").from("cargo").select("id, titulo, estado").eq("unidad_id", u.id).neq("estado", "descartado").order("titulo"),
    (async () => {
      // PostgREST entrega como mucho 1000 filas por consulta: se lee por páginas (el conteo de personal tendrá miles).
      const out: { importacion_id: string; unidad_id: string | null; periodo: string | null; medida: string; valor: number }[] = [];
      for (let desde = 0; desde < 200000; desde += 1000) {
        const { data } = await s.schema("org").from("dato_dotacion").select("importacion_id, unidad_id, periodo, medida, valor").eq("proyecto_id", p.id).not("unidad_id", "is", null).order("id").range(desde, desde + 999);
        out.push(...(data ?? []));
        if ((data ?? []).length < 1000) break;
      }
      return { data: out };
    })(),
    s.schema("org").from("importacion_tabla").select("id, hojas, documento:documento_id(titulo)").eq("proyecto_id", p.id),
  ]);
  const tipos = cats.tipo_unidad ?? [];
  const porId = new Map(unidades.map((x) => [x.id, x]));
  const camino = rutaDe(u, porId);
  const hijos = unidades.filter((x) => x.padre_id === u.id);
  // No se puede elegir como superior a sí misma ni a sus dependientes (formaría un ciclo).
  const descendientes = new Set<string>([u.id]);
  for (const f of arbol(unidades)) if (f.u.padre_id && descendientes.has(f.u.padre_id)) descendientes.add(f.u.id);
  // Dotación de la unidad y todo lo que cuelga de ella, por tabla leída.
  const dotacion = (imps ?? []).map((i) => {
    const ds = (dots ?? []).filter((d) => d.importacion_id === i.id && descendientes.has(d.unidad_id!)).map((d) => ({ ...d, valor: Number(d.valor) }));
    const doc = i.documento as unknown as { titulo: string } | null;
    return { id: i.id, nombre: `${doc?.titulo ?? "Tabla"}${i.hojas.length === 1 ? ` · ${i.hojas[0]}` : ""}`, ag: Object.entries(agregar(ds)) };
  }).filter((x) => x.ag.length);
  const lista = `/p/${p.codigo}/unidades`;
  const ruta = `${lista}/${u.id}`;
  const ocultos = (
    <>
      <input type="hidden" name="ruta" value={ruta} />
      <input type="hidden" name="proyecto_id" value={p.id} />
    </>
  );

  return (
    <>
      <Aviso ok={sp.ok} error={sp.error} />
      <div className="flex flex-col gap-1">
        <div className="text-sm text-muted"><Link href={lista} className="hover:text-accent">Unidades</Link>{camino.length > 1 && <> / {camino.slice(0, -1).join(" › ")}</>}</div>
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-display text-xl font-semibold">{u.nombre}</h2>
          {u.codigo && <span className="font-mono text-sm text-accent">{u.codigo}</span>}
          {u.tipo && <Chip tono="acc">{tipos.find((t) => t.clave === u.tipo)?.nombre ?? u.tipo}</Chip>}
          {!u.activa && <Chip>inactiva</Chip>}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="flex min-w-0 flex-col gap-6">
          <Seccion titulo={`Nombres alternativos (${alias?.length ?? 0})`}>
            <div className="card flex flex-col gap-3 p-5">
              <p className="text-sm text-muted">Otras formas en que los documentos nombran esta unidad. Al importar, cualquiera de ellas se reconoce como «{u.nombre}».</p>
              {alias?.length ? (
                <ul className="flex flex-col divide-y divide-line">
                  {alias.map((a) => (
                    <li key={a.id} className="flex items-center justify-between gap-2 py-2">
                      <span className="min-w-0">{a.texto}{a.fuente && <span className="ml-2 text-xs text-muted">{a.fuente}</span>}</span>
                      {edita && <form action={eliminarAlias}>{ocultos}<input type="hidden" name="id" value={a.id} /><button className="text-xs text-bad hover:underline">Quitar</button></form>}
                    </li>
                  ))}
                </ul>
              ) : <p className="text-sm text-muted">Sin nombres alternativos todavía.</p>}
              {edita && (
                <form action={agregarAlias} className="flex flex-col gap-2 border-t border-line pt-3">
                  {ocultos}
                  <input type="hidden" name="unidad_id" value={u.id} />
                  <textarea name="alias" rows={2} required className="input text-sm" placeholder="Uno por línea" aria-label="Nombres alternativos" />
                  <div className="flex gap-2">
                    <input name="fuente" maxLength={300} className="input min-w-0 flex-1" placeholder="Dónde aparece (opcional)" aria-label="Fuente" />
                    <button className="btn">Agregar</button>
                  </div>
                </form>
              )}
            </div>
          </Seccion>

          <Seccion titulo={`Dependientes (${hijos.length})`}>
            {hijos.length ? (
              <div className="card divide-y divide-line">
                {hijos.map((h) => <Link key={h.id} href={`${lista}/${h.id}`} className="block px-4 py-2 hover:bg-surface-2">{h.nombre}</Link>)}
              </div>
            ) : <div className="card p-5 text-sm text-muted">No tiene unidades dependientes.</div>}
          </Seccion>
          <Seccion titulo={`Cargos (${cargos?.length ?? 0})`}>
            {cargos?.length ? (
              <div className="card divide-y divide-line">
                {cargos.map((c) => <Link key={c.id} href={`/p/${p.codigo}/cargos/${c.id}`} className="block px-4 py-2 hover:bg-surface-2">{c.titulo}</Link>)}
              </div>
            ) : <div className="card p-5 text-sm text-muted">Ninguna descripción de cargo ubicada directamente en esta unidad. <Link className="text-accent" href={`/p/${p.codigo}/cargos?unidad=${u.id}`}>Ver los cargos de sus dependientes</Link>.</div>}
          </Seccion>
          {dotacion.length > 0 && (
            <Seccion titulo="Dotación (con sus dependientes)" accion={<Link className="text-xs text-accent" href={`/p/${p.codigo}/dotacion?unidad=${u.id}`}>Ver el detalle</Link>}>
              <div className="card divide-y divide-line">
                {dotacion.map((x) => (
                  <div key={x.id} className="px-4 py-2 text-sm">
                    <span className="block text-xs text-muted">{x.nombre}</span>
                    {x.ag.map(([m, a]) => <span key={m} className="mr-4">{MEDIDA.get(m)?.nombre}: <b>{formatoValor(m, a.valor)}</b>{a.periodos > 1 ? ` (prom. de ${a.periodos})` : ""}</span>)}
                  </div>
                ))}
              </div>
            </Seccion>
          )}
        </div>

        {edita && (
          <aside className="flex flex-col gap-4">
            <form action={editarUnidad} className="card flex flex-col gap-3 p-5">
              {ocultos}
              <input type="hidden" name="id" value={u.id} />
              <h3 className="font-display font-semibold">Datos</h3>
              <label className="flex flex-col gap-1 text-sm">Nombre oficial<input name="nombre" required maxLength={200} defaultValue={u.nombre} className="input" /></label>
              <div className="grid grid-cols-[110px_minmax(0,1fr)] gap-2">
                <label className="flex flex-col gap-1 text-sm">Código<input name="codigo" maxLength={16} defaultValue={u.codigo ?? ""} className="input font-mono uppercase" /></label>
                <label className="flex flex-col gap-1 text-sm">Tipo
                  <select name="tipo" className="input" defaultValue={u.tipo ?? ""}>
                    <option value="">Sin tipo</option>
                    {tipos.map((t) => <option key={t.clave} value={t.clave}>{t.nombre}</option>)}
                  </select>
                </label>
              </div>
              <label className="flex flex-col gap-1 text-sm">Unidad superior
                <select name="padre_id" className="input" defaultValue={u.padre_id ?? ""}>
                  <option value="">Sin unidad superior</option>
                  {arbol(unidades).filter((f) => !descendientes.has(f.u.id)).map((f) => <option key={f.u.id} value={f.u.id}>{"  ".repeat(f.nivel)}{f.u.nombre}</option>)}
                </select>
              </label>
              {!!areas?.length && (
                <label className="flex flex-col gap-1 text-sm">Área del proyecto
                  <select name="area_id" className="input" defaultValue={u.area_id ?? ""}>
                    <option value="">Ninguna</option>
                    {areas.map((a) => <option key={a.id} value={a.id}>{a.codigo} · {a.nombre}</option>)}
                  </select>
                </label>
              )}
              <label className="flex flex-col gap-1 text-sm">Fuente<input name="fuente" maxLength={300} defaultValue={u.fuente ?? ""} className="input" /></label>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="activa" defaultChecked={u.activa} /> Activa en la estructura vigente</label>
              <button className="btn self-start">Guardar</button>
            </form>
            {esPm && (
              <form action={eliminarUnidad} className="card flex flex-col gap-2 p-5">
                {ocultos}
                <input type="hidden" name="id" value={u.id} />
                <input type="hidden" name="lista" value={lista} />
                <p className="text-sm text-muted">Si la unidad dejó de existir, mejor márcala inactiva: así se conserva su historia. Eliminar borra también sus nombres alternativos.</p>
                <button className="btn-ghost self-start text-bad">Eliminar unidad</button>
              </form>
            )}
          </aside>
        )}
      </div>
    </>
  );
}
