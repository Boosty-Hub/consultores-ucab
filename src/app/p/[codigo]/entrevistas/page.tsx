import Link from "next/link";
import { Chip, Seccion } from "@/components/ui";
import { ESTADOS_ENTREVISTA, proyectoPorCodigo, rolEnProyecto } from "@/lib/datos";
import { supa } from "@/lib/supabase/server";
import { crearEntrevista } from "./actions";

const SERIES: Record<string, string> = { E: "Entrevista en profundidad", S: "Sesión con el cliente", I: "Sesión interna del equipo" };

export default async function Entrevistas({ params, searchParams }: PageProps<"/p/[codigo]/entrevistas">) {
  const { codigo } = await params;
  const sp = await searchParams;
  const p = await proyectoPorCodigo(codigo);
  const rol = await rolEnProyecto(p.id);
  const s = await supa();
  const { data: ents } = await s
    .schema("evidencia")
    .from("entrevista")
    .select("id, codigo, serie, area, nivel, fecha, estado, duracion_min")
    .eq("proyecto_id", p.id)
    .order("serie")
    .order("numero");
  const puedeCrear = rol === "socio_admin" || rol === "pm" || rol === "coordinacion";
  return (
    <>
      <Seccion titulo="Plan de entrevistas">
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-muted">
                <th className="px-4 py-2">Código</th><th className="px-4 py-2">Tipo</th><th className="px-4 py-2">Área</th><th className="px-4 py-2">Nivel</th><th className="px-4 py-2">Fecha</th><th className="px-4 py-2 text-right">Min</th><th className="px-4 py-2">Estado</th>
              </tr>
            </thead>
            <tbody>
              {(ents ?? []).length === 0 && (
                <tr><td colSpan={7} className="px-4 py-6 text-muted">Aún no hay entrevistas. Crea la primera abajo.</td></tr>
              )}
              {(ents ?? []).map((e) => (
                <tr key={e.id} className="border-b border-line last:border-0 hover:bg-surface-2">
                  <td className="px-4 py-2"><Link className="font-mono text-accent" href={`/p/${p.codigo}/entrevistas/${e.codigo}`}>{e.codigo}</Link></td>
                  <td className="px-4 py-2 text-muted">{SERIES[e.serie]}</td>
                  <td className="px-4 py-2">{e.area ?? "—"}</td>
                  <td className="px-4 py-2 text-muted">{e.nivel ?? "—"}</td>
                  <td className="px-4 py-2 tabular text-muted">{e.fecha ? new Date(e.fecha).toLocaleString("es-VE", { dateStyle: "medium", timeStyle: "short" }) : "—"}</td>
                  <td className="px-4 py-2 text-right tabular">{e.duracion_min ?? "—"}</td>
                  <td className="px-4 py-2"><Chip tono={ESTADOS_ENTREVISTA[e.estado]?.tono}>{ESTADOS_ENTREVISTA[e.estado]?.label}</Chip></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Seccion>

      {puedeCrear && (
        <Seccion titulo="Agregar al plan">
          <form action={crearEntrevista} className="card grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-5">
            <input type="hidden" name="proyecto_id" value={p.id} />
            <input type="hidden" name="codigo_proyecto" value={p.codigo} />
            <div className="flex flex-col gap-1.5">
              <label htmlFor="serie" className="text-xs font-medium text-muted">Tipo</label>
              <select id="serie" name="serie" className="input" defaultValue="E">
                {Object.entries(SERIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </div>
            <div className="flex flex-col gap-1.5 lg:col-span-2">
              <label htmlFor="area" className="text-xs font-medium text-muted">Área o vicepresidencia</label>
              <input id="area" name="area" className="input" placeholder="p. ej. VP de Estrategia y Eficiencia Digital" />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="nivel" className="text-xs font-medium text-muted">Nivel</label>
              <select id="nivel" name="nivel" className="input" defaultValue="vp">
                <option value="vp_ejecutiva">VP ejecutiva</option><option value="vp">VP</option><option value="gerencia">Gerencia</option><option value="otro">Otro</option>
              </select>
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="fecha" className="text-xs font-medium text-muted">Fecha y hora</label>
              <input id="fecha" name="fecha" type="datetime-local" className="input" />
            </div>
            <div className="flex items-end gap-3 sm:col-span-2 lg:col-span-5">
              <button className="btn" type="submit">Crear y asignar código</button>
              <span className="text-xs text-muted">El código se asigna solo (p. ej. {p.codigo}-E01). No se registra el nombre de la persona.</span>
            </div>
            {typeof sp.error === "string" && <p className="text-sm text-bad sm:col-span-2 lg:col-span-5">{sp.error}</p>}
          </form>
        </Seccion>
      )}
    </>
  );
}
