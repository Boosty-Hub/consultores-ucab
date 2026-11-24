import { Aviso } from "@/components/Aviso";
import { BarraApilada, Chip, Seccion } from "@/components/ui";
import { ESTADOS_REQ, bloquesDe, proyectoPorCodigo, rolEnProyecto } from "@/lib/datos";
import { supa } from "@/lib/supabase/server";
import { agregarRequerimientos, cambiarEstadoReq, editarRequerimiento } from "./actions";
import { SubirDocumento } from "./Subir";

function peso(b: number | null) {
  if (!b) return "";
  return b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.ceil(b / 1024)} KB`;
}

export default async function Documentos({ params, searchParams }: PageProps<"/p/[codigo]/documentos">) {
  const { codigo } = await params;
  const sp = await searchParams;
  const p = await proyectoPorCodigo(codigo);
  const rol = await rolEnProyecto(p.id);
  const esPm = rol === "socio_admin" || rol === "pm";
  const BLOQUES = bloquesDe(p);
  const ruta = `/p/${p.codigo}/documentos`;
  const s = await supa();
  const [{ data: reqs }, { data: docs }] = await Promise.all([
    s.schema("evidencia").from("requerimiento").select("id, bloque, orden, descripcion, estado, notas").eq("proyecto_id", p.id).order("bloque").order("orden"),
    s.schema("evidencia").from("documento").select("id, categoria, tipo, requerimiento_id, titulo, nombre_archivo, tamano, creado_en").eq("proyecto_id", p.id).order("creado_en", { ascending: false }),
  ]);
  const R = reqs ?? [];
  const D = docs ?? [];
  const orden = ["recibido", "parcial", "fisico", "no_existe", "solicitado"];
  return (
    <>
      <Aviso ok={sp.ok} error={sp.error} />
      <Seccion titulo="Subir documentos">
        <SubirDocumento proyectoId={p.id} ruta={ruta} requerimientos={R.map((r) => ({ id: r.id, bloque: r.bloque, descripcion: r.descripcion }))} />
      </Seccion>

      <Seccion titulo={`Documentos del proyecto (${D.filter((d) => d.categoria === "proyecto").length})`}>
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="border-b border-line text-left text-xs uppercase tracking-wide text-muted"><th className="px-4 py-2">Documento</th><th className="px-4 py-2">Tipo</th><th className="px-4 py-2 text-right">Tamaño</th><th className="px-4 py-2">Cargado</th><th className="px-4 py-2" /></tr></thead>
            <tbody>
              {D.filter((d) => d.categoria === "proyecto").length === 0 && <tr><td colSpan={5} className="px-4 py-5 text-muted">Aquí van propuestas, metodología, calendarios e instrumentos del proyecto.</td></tr>}
              {D.filter((d) => d.categoria === "proyecto").map((d) => (
                <tr key={d.id} className="border-b border-line last:border-0">
                  <td className="px-4 py-2"><span className="font-medium">{d.titulo}</span><span className="block text-xs text-muted">{d.nombre_archivo}</span></td>
                  <td className="px-4 py-2"><Chip tono="acc">{d.tipo ?? "otro"}</Chip></td>
                  <td className="px-4 py-2 text-right tabular text-muted">{peso(d.tamano)}</td>
                  <td className="px-4 py-2 tabular text-muted">{new Date(d.creado_en).toLocaleDateString("es-VE")}</td>
                  <td className="px-4 py-2 text-right"><a className="text-accent" href={`${ruta}/descargar/${d.id}`}>Descargar</a></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Seccion>

      <Seccion titulo="Checklist documental del cliente">
        <div className="grid gap-4 lg:grid-cols-2">
          {Object.entries(BLOQUES).map(([b, nombre]) => {
            const del = R.filter((r) => r.bloque === b);
            if (!del.length && !esPm) return null;
            return (
              <div key={b} className="card flex flex-col gap-3 p-4">
                {del.length === 0 && <span className="text-sm font-medium">{b} · {nombre}</span>}
                {del.length > 0 && <BarraApilada etiqueta={`${b} · ${nombre}`} total={del.length} partes={orden.map((e) => ({ nombre: ESTADOS_REQ[e].label, color: ESTADOS_REQ[e].color, valor: del.filter((r) => r.estado === e).length }))} />}
                <ul className="flex flex-col divide-y divide-line text-sm">
                  {del.map((r) => {
                    const archivos = D.filter((d) => d.requerimiento_id === r.id);
                    return (
                      <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                        <div className="min-w-0 flex-1">
                          {esPm ? (
                            <details>
                              <summary className="cursor-pointer">{r.descripcion}</summary>
                              <form action={editarRequerimiento} className="mt-2 flex flex-col gap-2">
                                <input type="hidden" name="id" value={r.id} /><input type="hidden" name="ruta" value={ruta} />
                                <input name="descripcion" defaultValue={r.descripcion} className="input" aria-label="Descripción" />
                                <input name="notas" defaultValue={r.notas ?? ""} className="input" placeholder="Notas (opcional)" aria-label="Notas" />
                                <div className="flex gap-2">
                                  <button className="btn-ghost px-2 py-1 text-xs" type="submit">Guardar</button>
                                  <button className="px-2 py-1 text-xs text-bad" type="submit" name="accion" value="eliminar">Eliminar</button>
                                </div>
                              </form>
                            </details>
                          ) : <span>{r.descripcion}</span>}
                          {r.notas && <span className="block text-xs text-muted">{r.notas}</span>}
                          {archivos.map((a) => <a key={a.id} href={`${ruta}/descargar/${a.id}`} className="block truncate text-xs text-accent">{a.nombre_archivo}</a>)}
                        </div>
                        <form action={cambiarEstadoReq} className="flex items-center gap-2">
                          <input type="hidden" name="id" value={r.id} /><input type="hidden" name="ruta" value={ruta} />
                          <select name="estado" defaultValue={r.estado} className="input w-36 py-1 text-xs" aria-label={`Estado de ${r.descripcion}`}>
                            {orden.map((e) => <option key={e} value={e}>{ESTADOS_REQ[e].label}</option>)}
                          </select>
                          <button className="btn-ghost px-2 py-1 text-xs" type="submit">Guardar</button>
                        </form>
                      </li>
                    );
                  })}
                </ul>
                {esPm && (
                  <form action={agregarRequerimientos} className="flex flex-col gap-2 border-t border-line pt-3">
                    <input type="hidden" name="ruta" value={ruta} /><input type="hidden" name="proyecto_id" value={p.id} /><input type="hidden" name="bloque" value={b} />
                    <textarea name="descripciones" rows={del.length ? 1 : 3} className="input text-sm" placeholder="Agregar requerimientos a este bloque, uno por línea" aria-label={`Agregar requerimientos al bloque ${b}`} />
                    <button className="btn-ghost self-start px-2 py-1 text-xs" type="submit">Agregar</button>
                  </form>
                )}
              </div>
            );
          })}
        </div>
        <p className="text-xs text-muted">«No existe» también es dato para el diagnóstico: regístralo cuando el cliente confirme que no lo tiene.</p>
      </Seccion>
    </>
  );
}
