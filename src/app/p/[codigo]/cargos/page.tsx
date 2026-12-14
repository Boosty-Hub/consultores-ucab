import Link from "next/link";
import { Aviso } from "@/components/Aviso";
import { Chip, Kpi, Seccion } from "@/components/ui";
import { supa } from "@/lib/supabase/server";
import { proyectoPorCodigo, rolEnProyecto } from "@/lib/datos";
import { catalogosDe } from "@/lib/catalogos";
import { arbol, normalizar, unidadesDe } from "@/lib/unidades";
import { cruzarAhora } from "./actions";

type Fila = { id: string; titulo: string; unidad_id: string | null; reporta_a_id: string | null; reporta_a_texto: string | null; ubicacion_texto: string | null; nivel: string | null; estado: string; funciones: string[] };
const VISTAS: Record<string, string> = { todos: "Todos", sin_unidad: "Sin unidad", sin_superior: "Sin cargo superior", importado: "Por revisar", revisado: "Revisados" };

export default async function Cargos({ params, searchParams }: PageProps<"/p/[codigo]/cargos">) {
  const { codigo } = await params;
  const sp = await searchParams;
  const p = await proyectoPorCodigo(codigo);
  const rol = await rolEnProyecto(p.id);
  const s = await supa();
  const [unidades, cats, { data }] = await Promise.all([
    unidadesDe(p.id),
    catalogosDe(p.id, ["nivel_cargo"]),
    s.schema("org").from("cargo").select("id, titulo, unidad_id, reporta_a_id, reporta_a_texto, ubicacion_texto, nivel, estado, funciones").eq("proyecto_id", p.id).neq("estado", "descartado").order("titulo").limit(5000),
  ]);
  const cargos = (data ?? []) as Fila[];
  const ruta = `/p/${p.codigo}/cargos`;
  const vista = typeof sp.ver === "string" && VISTAS[sp.ver] ? sp.ver : "todos";
  const unidadSel = typeof sp.unidad === "string" ? sp.unidad : "";
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const porId = new Map(unidades.map((u) => [u.id, u]));
  const nivel = new Map((cats.nivel_cargo ?? []).map((n) => [n.clave, n.nombre]));
  const titulo = new Map(cargos.map((c) => [c.id, c.titulo]));
  // Unidad elegida y todo lo que cuelga de ella.
  const dentro = new Set<string>();
  if (unidadSel) {
    const filas = arbol(unidades);
    const i = filas.findIndex((f) => f.u.id === unidadSel);
    if (i >= 0) { dentro.add(unidadSel); for (let j = i + 1; j < filas.length && filas[j].nivel > filas[i].nivel; j++) dentro.add(filas[j].u.id); }
  }
  const nq = normalizar(q);
  const visibles = cargos.filter((c) =>
    (vista === "todos" || (vista === "sin_unidad" && !c.unidad_id) || (vista === "sin_superior" && !c.reporta_a_id) || c.estado === vista) &&
    (!unidadSel || (c.unidad_id && dentro.has(c.unidad_id))) &&
    (!nq || normalizar(`${c.titulo} ${c.ubicacion_texto ?? ""}`).includes(nq)));
  const conUnidad = cargos.filter((c) => c.unidad_id).length;
  const conSup = cargos.filter((c) => c.reporta_a_id).length;
  const usadas = unidades.filter((u) => cargos.some((c) => c.unidad_id === u.id) || u.padre_id === null || unidades.some((h) => h.padre_id === u.id));
  const filtro = (k: string, v: string) => { const u = new URLSearchParams(); if (vista !== "todos") u.set("ver", vista); if (unidadSel) u.set("unidad", unidadSel); if (q) u.set("q", q); if (v) u.set(k, v); else u.delete(k); const t = u.toString(); return t ? `${ruta}?${t}` : ruta; };
  const edita = rol !== "coordinacion";

  return (
    <>
      <Aviso ok={sp.ok} error={sp.error} />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex max-w-3xl flex-col gap-1">
          <h2 className="font-display text-lg font-semibold">Cargos</h2>
          <p className="text-sm text-muted">
            Las descripciones de cargo del cliente, leídas de sus documentos y ubicadas en el catálogo de unidades. Lo que se corrige a mano queda fijado; el resto se vuelve a cruzar cuando cambia el catálogo.
          </p>
        </div>
        {edita && (
          <div className="flex flex-wrap gap-2">
            <Link href={`${ruta}/importar`} className="btn">Importar descripciones</Link>
            <form action={cruzarAhora}>
              <input type="hidden" name="ruta" value={ruta} />
              <input type="hidden" name="proyecto_id" value={p.id} />
              <button className="btn-ghost" disabled={!cargos.length}>Volver a cruzar con Unidades</button>
            </form>
            <Link href={`${ruta}/plantilla`} className="btn-ghost">Plantilla de lectura</Link>
          </div>
        )}
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Kpi valor={cargos.length} etiqueta="Cargos" />
        <Kpi valor={cargos.length ? `${Math.round((conUnidad / cargos.length) * 100)} %` : "—"} etiqueta="Con unidad" nota={cargos.length - conUnidad ? `${cargos.length - conUnidad} sin ubicar` : undefined} />
        <Kpi valor={cargos.length ? `${Math.round((conSup / cargos.length) * 100)} %` : "—"} etiqueta="Con cargo superior" />
        <Kpi valor={cargos.filter((c) => c.estado === "revisado").length} etiqueta="Revisados" />
      </div>

      <form className="flex flex-wrap items-center gap-2" action={ruta}>
        {vista !== "todos" && <input type="hidden" name="ver" value={vista} />}
        <select name="unidad" defaultValue={unidadSel} className="input max-w-xs" aria-label="Unidad">
          <option value="">Todas las unidades</option>
          {arbol(usadas).map(({ u, nivel: n }) => <option key={u.id} value={u.id}>{`${"  ".repeat(n)}${u.nombre}`}</option>)}
        </select>
        <input name="q" defaultValue={q} className="input max-w-xs" placeholder="Buscar cargo" aria-label="Buscar cargo" />
        <button className="btn-ghost">Filtrar</button>
      </form>
      <div className="flex flex-wrap gap-1">
        {Object.entries(VISTAS).map(([k, v]) => (
          <Link key={k} href={filtro("ver", k === "todos" ? "" : k)} className={`rounded-full border px-3 py-1 text-xs ${vista === k ? "border-accent bg-accent-soft text-accent" : "border-line text-muted hover:text-fg"}`}>{v}</Link>
        ))}
      </div>

      <Seccion titulo={`${visibles.length} cargo(s)`}>
        {visibles.length ? (
          <div className="card divide-y divide-line">
            {visibles.slice(0, 600).map((c) => {
              const u = c.unidad_id ? porId.get(c.unidad_id) : undefined;
              return (
                <Link key={c.id} href={`${ruta}/${c.id}`} className="flex flex-col gap-1 px-4 py-2 hover:bg-surface-2 sm:flex-row sm:items-center sm:gap-3">
                  <span className="min-w-0 flex-1">
                    <span className="font-medium">{c.titulo}</span>
                    <span className="block truncate text-xs text-muted">
                      {u ? u.nombre : <span className="text-warn">Sin unidad{c.ubicacion_texto ? `: «${c.ubicacion_texto}»` : ""}</span>}
                      {" · "}
                      {c.reporta_a_id ? `reporta a ${titulo.get(c.reporta_a_id)}` : c.reporta_a_texto ? <span>reporta a «{c.reporta_a_texto}» (sin descripción)</span> : "sin superior"}
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-2">
                    {c.nivel && <Chip tono="acc">{nivel.get(c.nivel) ?? c.nivel}</Chip>}
                    <span className="font-mono text-xs text-muted">{c.funciones.length} func.</span>
                    {c.estado === "revisado" && <Chip tono="ok">revisado</Chip>}
                  </span>
                </Link>
              );
            })}
          </div>
        ) : (
          <div className="card p-5 text-sm text-muted">
            {cargos.length ? "Ningún cargo con ese filtro." : "Todavía no hay cargos. Sube las descripciones (un .zip por área sirve) en Documentos y usa «Importar descripciones»."}
          </div>
        )}
      </Seccion>
    </>
  );
}
