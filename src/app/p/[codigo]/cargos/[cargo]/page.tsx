import Link from "next/link";
import { notFound } from "next/navigation";
import { Aviso } from "@/components/Aviso";
import { Chip, Seccion } from "@/components/ui";
import { supa } from "@/lib/supabase/server";
import { proyectoPorCodigo, rolEnProyecto } from "@/lib/datos";
import { catalogosDe } from "@/lib/catalogos";
import { mascaraDe } from "@/lib/nombres";
import { arbol, rutaDe, unidadesDe } from "@/lib/unidades";
import { formatoValor, MEDIDA } from "@/lib/dotacion";
import { editarCargo, eliminarCargo } from "../actions";

const PERFIL: Record<string, string> = { educacion: "Educación", experiencia: "Experiencia", conocimientos: "Conocimientos", idiomas: "Idiomas", competencias: "Competencias" };

export default async function Cargo({ params, searchParams }: PageProps<"/p/[codigo]/cargos/[cargo]">) {
  const { codigo, cargo: id } = await params;
  const sp = await searchParams;
  const p = await proyectoPorCodigo(codigo);
  const rol = await rolEnProyecto(p.id);
  const s = await supa();
  const { data: c } = await s.schema("org").from("cargo").select("*").eq("id", id).eq("proyecto_id", p.id).maybeSingle();
  if (!c) notFound();
  const [unidades, cats, { data: otros }, { data: doc }, m, { data: dots }] = await Promise.all([
    unidadesDe(p.id),
    catalogosDe(p.id, ["nivel_cargo", "familia_cargo"]),
    s.schema("org").from("cargo").select("id, titulo, unidad_id, reporta_a_id").eq("proyecto_id", p.id).neq("estado", "descartado").order("titulo").limit(5000),
    c.documento_id ? s.schema("evidencia").from("documento").select("id, titulo").eq("id", c.documento_id).maybeSingle() : Promise.resolve({ data: null }),
    mascaraDe(p),
    s.schema("org").from("dato_dotacion").select("id, hoja, fila, periodo, cargo_texto, medida, valor, importacion:importacion_id(documento:documento_id(titulo))").eq("cargo_id", id).order("hoja").order("fila").limit(200),
  ]);
  const porId = new Map(unidades.map((u) => [u.id, u]));
  const u = c.unidad_id ? porId.get(c.unidad_id) : undefined;
  const sup = (otros ?? []).find((x) => x.id === c.reporta_a_id);
  const subordinados = (otros ?? []).filter((x) => x.reporta_a_id === c.id);
  const ruta = `/p/${p.codigo}/cargos/${c.id}`;
  const edita = rol !== "coordinacion";
  const esPm = rol === "socio_admin" || rol === "pm";
  const lista = (titulo: string, xs: string[]) => xs.length ? (
    <Seccion titulo={`${titulo} (${xs.length})`}>
      <ol className="card list-decimal space-y-1 py-4 pl-10 pr-5 text-sm">{xs.map((x, i) => <li key={i}>{m(x)}</li>)}</ol>
    </Seccion>
  ) : null;
  const perfil = (c.perfil ?? {}) as Record<string, string>;
  const extra = (c.otros ?? {}) as Record<string, string>;

  return (
    <>
      <Aviso ok={sp.ok} error={sp.error} />
      <div className="flex flex-col gap-1">
        <Link href={`/p/${p.codigo}/cargos`} className="text-xs text-muted hover:text-fg">← Cargos</Link>
        <h2 className="font-display text-xl font-semibold">{c.titulo}</h2>
        <p className="text-sm text-muted">
          {u ? rutaDe(u, porId).join(" › ") : <span className="text-warn">Sin unidad del catálogo</span>}
          {c.unidad_fijada && <span className="ml-2 text-xs">(fijada a mano)</span>}
        </p>
        <p className="text-xs text-muted">
          Leído de <span className="font-mono">{m(c.archivo)}</span>{doc ? <> en <Link className="text-accent" href={`/p/${p.codigo}/documentos`}>{doc.titulo}</Link></> : null}
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex min-w-0 flex-col gap-6">
          <div className="card grid gap-3 p-5 text-sm sm:grid-cols-2">
            <div><div className="text-xs text-muted">Según el documento, unidad</div>{c.ubicacion_texto ?? "—"}</div>
            <div><div className="text-xs text-muted">Coordinación</div>{c.coordinacion_texto ?? "—"}</div>
            <div><div className="text-xs text-muted">Reporta a (documento)</div>{c.reporta_a_texto ?? "—"}</div>
            <div><div className="text-xs text-muted">Cargo superior en la plataforma</div>{sup ? <Link className="text-accent" href={`/p/${p.codigo}/cargos/${sup.id}`}>{sup.titulo}</Link> : "—"}{c.reporta_fijado && <span className="ml-1 text-xs text-muted">(fijado)</span>}</div>
            {c.supervisa_texto && <div className="sm:col-span-2"><div className="text-xs text-muted">Supervisa</div><span className="whitespace-pre-line">{c.supervisa_texto}</span></div>}
          </div>
          {c.proposito && <Seccion titulo="Propósito"><p className="card whitespace-pre-line p-5 text-sm">{m(c.proposito)}</p></Seccion>}
          {lista("Funciones", c.funciones ?? [])}
          {lista("Resultados", c.resultados ?? [])}
          {lista("Responsabilidades comunes", c.comunes ?? [])}
          {c.naturaleza && <Seccion titulo="Naturaleza y alcance"><p className="card whitespace-pre-line p-5 text-sm">{m(c.naturaleza)}</p></Seccion>}
          {!!Object.keys(perfil).length && (
            <Seccion titulo="Perfil">
              <dl className="card grid gap-3 p-5 text-sm">{Object.entries(perfil).map(([k, v]) => <div key={k}><dt className="text-xs text-muted">{PERFIL[k] ?? k}</dt><dd className="whitespace-pre-line">{m(v)}</dd></div>)}</dl>
            </Seccion>
          )}
          {!!Object.keys(extra).length && (
            <Seccion titulo="Otras secciones del documento">
              <p className="-mt-2 mb-2 text-xs text-muted">No tienen campo en la <Link className="text-accent" href={`/p/${p.codigo}/cargos/plantilla`}>plantilla de lectura</Link>; si se repiten en muchos documentos, conviene agregarles una etiqueta.</p>
              <dl className="card grid gap-3 p-5 text-sm">{Object.entries(extra).map(([k, v]) => <div key={k}><dt className="text-xs text-muted">{k}</dt><dd className="whitespace-pre-line">{m(v)}</dd></div>)}</dl>
            </Seccion>
          )}
          {!!dots?.length && (
            <Seccion titulo={`En las tablas de dotación (${dots.length})`}>
              <div className="card divide-y divide-line">
                {dots.map((d) => {
                  const doc = (d.importacion as unknown as { documento: { titulo: string } | null } | null)?.documento;
                  return (
                    <div key={d.id} className="flex flex-wrap justify-between gap-2 px-4 py-2 text-sm">
                      <span><span className="text-muted">{doc?.titulo ?? "Tabla"} · {d.hoja}, fila {d.fila}{d.periodo ? ` · ${d.periodo}` : ""}</span>{d.cargo_texto !== c.titulo && <span className="block text-xs text-muted">como «{d.cargo_texto}»</span>}</span>
                      <span>{MEDIDA.get(d.medida)?.nombre}: <b>{formatoValor(d.medida, Number(d.valor))}</b></span>
                    </div>
                  );
                })}
              </div>
            </Seccion>
          )}
          {!!subordinados.length && (
            <Seccion titulo={`Le reportan (${subordinados.length})`}>
              <div className="card divide-y divide-line">{subordinados.map((x) => <Link key={x.id} href={`/p/${p.codigo}/cargos/${x.id}`} className="block px-4 py-2 text-sm hover:bg-surface-2">{x.titulo}</Link>)}</div>
            </Seccion>
          )}
          <details className="text-xs">
            <summary className="cursor-pointer text-muted">Texto completo leído</summary>
            <pre className="card mt-2 max-h-[480px] overflow-auto whitespace-pre-wrap p-4 font-mono">{m(c.texto ?? "")}</pre>
          </details>
        </div>

        <aside className="flex flex-col gap-4">
          <div className="card flex flex-col gap-1 p-5 text-sm">
            <span className="text-xs text-muted">Estado</span>
            <span>{c.estado === "revisado" ? <Chip tono="ok">revisado</Chip> : c.estado === "descartado" ? <Chip tono="bad">descartado</Chip> : <Chip>por revisar</Chip>}</span>
          </div>
          {edita && (
            <form action={editarCargo} className="card flex flex-col gap-3 p-5">
              <input type="hidden" name="ruta" value={ruta} />
              <input type="hidden" name="id" value={c.id} />
              <h3 className="font-display font-semibold">Corregir</h3>
              <input name="titulo" defaultValue={c.titulo} required maxLength={300} className="input" aria-label="Título" />
              <label className="flex flex-col gap-1 text-xs text-muted">Unidad
                <select name="unidad_id" defaultValue={c.unidad_id ?? ""} className="input text-sm text-fg">
                  <option value="">Sin unidad</option>
                  {arbol(unidades.filter((x) => x.activa)).map(({ u: x, nivel }) => <option key={x.id} value={x.id}>{`${"  ".repeat(nivel)}${x.nombre}`}</option>)}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-xs text-muted">Cargo superior
                <select name="reporta_a_id" defaultValue={c.reporta_a_id ?? ""} className="input text-sm text-fg">
                  <option value="">Sin cargo superior</option>
                  {(otros ?? []).filter((x) => x.id !== c.id).map((x) => <option key={x.id} value={x.id}>{x.titulo}{x.unidad_id && porId.get(x.unidad_id) ? ` · ${porId.get(x.unidad_id)!.nombre}` : ""}</option>)}
                </select>
              </label>
              <div className="grid grid-cols-2 gap-2">
                <select name="nivel" defaultValue={c.nivel ?? ""} className="input text-sm" aria-label="Nivel">
                  <option value="">Nivel…</option>
                  {(cats.nivel_cargo ?? []).filter((x) => x.activo).map((x) => <option key={x.clave} value={x.clave}>{x.nombre}</option>)}
                </select>
                <select name="familia" defaultValue={c.familia ?? ""} className="input text-sm" aria-label="Familia">
                  <option value="">Familia…</option>
                  {(cats.familia_cargo ?? []).filter((x) => x.activo).map((x) => <option key={x.clave} value={x.clave}>{x.nombre}</option>)}
                </select>
              </div>
              <select name="estado" defaultValue={c.estado} className="input text-sm" aria-label="Estado">
                <option value="importado">Por revisar</option>
                <option value="revisado">Revisado</option>
                <option value="descartado">Descartado (no cuenta)</option>
              </select>
              {(c.unidad_fijada || c.reporta_fijado) && (
                <label className="flex items-center gap-2 text-xs text-muted"><input type="checkbox" name="soltar" /> Soltar lo fijado: que el próximo cruce lo calcule de nuevo</label>
              )}
              <button className="btn self-start">Guardar</button>
              {!(cats.nivel_cargo ?? []).length && <p className="text-xs text-muted">Los niveles y familias se definen en <Link className="text-accent" href={`/p/${p.codigo}/catalogos`}>Catálogos</Link>.</p>}
            </form>
          )}
          {esPm && (
            <form action={eliminarCargo} className="card p-5">
              <input type="hidden" name="ruta" value={ruta} />
              <input type="hidden" name="volver_a" value={`/p/${p.codigo}/cargos`} />
              <input type="hidden" name="id" value={c.id} />
              <button className="btn-ghost text-sm text-bad">Eliminar este cargo</button>
            </form>
          )}
        </aside>
      </div>
    </>
  );
}
