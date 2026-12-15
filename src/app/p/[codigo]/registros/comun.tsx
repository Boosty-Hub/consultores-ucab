import Link from "next/link";
import type { ReactNode } from "react";
import { supa } from "@/lib/supabase/server";
import { ENTIDADES, type Entidad } from "@/lib/registros-campos";
import { cruzarR, eliminarFuenteR } from "./actions";

/** Piezas comunes de las pantallas de registros de gestión (Indicadores, Cartera, Normativa, Capacidad, Referentes). */
export type FuenteV = { id: string; entidad: Entidad; nombre: string; origen: "tabla" | "lista"; documento_id: string | null; parametros: Record<string, number>; totales_control: Record<string, number>; filas: number; actualizado_en: string };
export type RegistroV = {
  id: string; fuente_id: string; entidad: Entidad; fila: number | null; codigo: string | null; nombre: string; tipo: string | null; estado: string | null; nivel: string | null;
  fecha: string | null; fecha_fin: string | null; anio: number | null; cantidad: number; valor: number | null; valor_texto: string | null;
  unidad_texto: string | null; unidad_id: string | null; unidades: { rol: string; texto: string; unidad_id: string | null }[];
  proceso_texto: string | null; proceso_id: string | null; datos: Record<string, unknown>; calculo: { medida: string; tabla_id: string; hoja?: string | null; agregado: string } | null;
};

export async function cargarRegistros(proyectoId: string, entidades: Entidad[]) {
  const s = await supa();
  const g = s.schema("gestion");
  const [{ data: fs }, { data: us }, { data: docs }] = await Promise.all([
    g.from("fuente").select("id, entidad, nombre, origen, documento_id, parametros, totales_control, filas, actualizado_en").eq("proyecto_id", proyectoId).in("entidad", entidades).order("nombre"),
    s.schema("org").from("unidad").select("id, nombre, padre_id").eq("proyecto_id", proyectoId).eq("activa", true),
    s.schema("evidencia").from("documento").select("id, titulo").eq("proyecto_id", proyectoId),
  ]);
  const rs: RegistroV[] = [];
  if (fs?.length) for (let desde = 0; desde < 50_000; desde += 1000) {
    const { data } = await g.from("registro").select("id, fuente_id, entidad, fila, codigo, nombre, tipo, estado, nivel, fecha, fecha_fin, anio, cantidad, valor, valor_texto, unidad_texto, unidad_id, unidades, proceso_texto, proceso_id, datos, calculo").eq("proyecto_id", proyectoId).in("entidad", entidades).order("fuente_id").order("fila").order("id").range(desde, desde + 999);
    rs.push(...((data ?? []) as RegistroV[]).map((r) => ({ ...r, cantidad: Number(r.cantidad), valor: r.valor === null ? null : Number(r.valor) })));
    if ((data ?? []).length < 1000) break;
  }
  const unidades = new Map((us ?? []).map((u) => [u.id as string, u as { id: string; nombre: string; padre_id: string | null }]));
  const titulos = new Map((docs ?? []).map((d) => [d.id as string, d.titulo as string]));
  return { fuentes: (fs ?? []) as FuenteV[], rs, unidades, titulos };
}

export const num = (n: number | null | undefined, dec = 2) => (n === null || n === undefined ? "—" : n.toLocaleString("es-VE", { maximumFractionDigits: dec }));
export const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)} %` : "—");
export function contar<T>(xs: T[], clave: (x: T) => string | null | undefined, peso: (x: T) => number = () => 1) {
  const m = new Map<string, number>();
  for (const x of xs) { const k = clave(x)?.trim() || "(sin dato)"; m.set(k, (m.get(k) ?? 0) + peso(x)); }
  return [...m].sort((a, b) => b[1] - a[1]);
}

/** Nombre de la unidad: la oficial si se reconoció (con enlace), o el texto en ámbar si no. */
export function UnidadR({ codigo, id, texto, unidades }: { codigo: string; id: string | null; texto: string | null; unidades: Map<string, { nombre: string }> }) {
  if (id && unidades.has(id)) return <Link className="hover:text-accent" href={`/p/${codigo}/unidades/${id}`} title={texto && texto !== unidades.get(id)!.nombre ? `En la fuente: ${texto}` : undefined}>{unidades.get(id)!.nombre}</Link>;
  if (texto) return <span className="text-warn" title="No está en la estructura (pasó a la bandeja de Unidades)">{texto}</span>;
  return <span className="text-muted">—</span>;
}

/** Barras horizontales simples (conteos). */
export function Barras({ filas, total, max = 12 }: { filas: [string, number][]; total?: number; max?: number }) {
  const tope = Math.max(...filas.map((f) => f[1]), 1);
  return (
    <div className="flex flex-col gap-1.5">
      {filas.slice(0, max).map(([k, v]) => (
        <div key={k} className="grid grid-cols-[minmax(0,2fr)_minmax(0,1.4fr)_4.5rem] items-center gap-3 text-sm">
          <span className="truncate" title={k}>{k}</span>
          <div className="h-2.5 overflow-hidden rounded-full bg-surface-2"><span className="block h-full rounded-full bg-accent" style={{ width: `${(v / tope) * 100}%` }} /></div>
          <span className="text-right font-mono text-xs text-muted tabular">{num(v)}{total ? ` · ${pct(v, total)}` : ""}</span>
        </div>
      ))}
      {filas.length > max && <p className="text-xs text-muted">y {filas.length - max} más.</p>}
    </div>
  );
}

/** Lista de fuentes de una o varias entidades, con volver a leer y eliminar. */
export function Fuentes({ codigo, proyectoId, ruta, fuentes, rs, titulos, edita, esPm, entidades, extra }: {
  codigo: string; proyectoId: string; ruta: string; fuentes: FuenteV[]; rs: RegistroV[]; titulos: Map<string, string>; edita: boolean; esPm: boolean; entidades: Entidad[];
  extra?: (f: FuenteV) => ReactNode;
}) {
  return (
    <div className="card flex flex-col divide-y divide-line">
      <div className="flex flex-wrap items-center justify-between gap-2 p-3">
        <b className="text-sm">Fuentes ({fuentes.length})</b>
        {edita && (
          <div className="flex flex-wrap gap-2">
            {entidades.map((e) => <Link key={e} className="btn py-1 text-xs" href={`/p/${codigo}/registros/importar?entidad=${e}`}>Importar {ENTIDADES[e].nombre.toLowerCase()}</Link>)}
            {fuentes.length > 0 && (
              <form action={cruzarR}><input type="hidden" name="ruta" value={ruta} /><input type="hidden" name="proyecto_id" value={proyectoId} /><input type="hidden" name="entidades" value={entidades.join(",")} /><button className="btn-ghost py-1 text-xs" title="Vuelve a reconocer unidades y procesos (después de corregir la bandeja de Unidades)">Volver a cruzar</button></form>
            )}
          </div>
        )}
      </div>
      {fuentes.length === 0 && <p className="p-3 text-sm text-muted">Todavía no hay fuentes. Importa una tabla o pega una lista.</p>}
      {fuentes.map((f) => {
        const mias = rs.filter((r) => r.fuente_id === f.id);
        const suma = mias.reduce((a, r) => a + r.cantidad, 0);
        const control = f.totales_control?.cantidad;
        const conU = mias.filter((r) => r.unidad_texto).length, okU = mias.filter((r) => r.unidad_texto && r.unidad_id).length;
        return (
          <div key={f.id} id={`f-${f.id}`} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
            <div className="flex min-w-0 flex-col gap-0.5">
              <span><b>{f.nombre}</b> <span className="text-xs text-muted">· {ENTIDADES[f.entidad].nombre.toLowerCase()} · {f.origen === "tabla" ? "tabla" : "lista"}{f.documento_id && titulos.get(f.documento_id) ? ` de «${titulos.get(f.documento_id)}»` : ""}</span></span>
              <span className="text-xs text-muted">
                {mias.length} fila(s){suma !== mias.length ? `, suman ${num(suma)}` : ""}
                {typeof control === "number" ? <> · total declarado {num(control)} <span className={Math.abs(control - suma) < 1e-6 ? "text-ok" : "text-warn"}>{Math.abs(control - suma) < 1e-6 ? "(cuadra)" : "(no cuadra)"}</span></> : null}
                {conU ? ` · unidades reconocidas ${okU}/${conU}` : ""}
              </span>
              {extra?.(f)}
            </div>
            {edita && (
              <div className="flex gap-2">
                <Link className="btn-ghost py-1 text-xs" href={`/p/${codigo}/registros/importar?entidad=${f.entidad}&fuente=${f.id}`}>Volver a leer</Link>
                {esPm && <form action={eliminarFuenteR}><input type="hidden" name="ruta" value={ruta} /><input type="hidden" name="id" value={f.id} /><button className="btn-ghost py-1 text-xs text-bad">Eliminar</button></form>}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
