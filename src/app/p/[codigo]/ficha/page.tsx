import { Aviso } from "@/components/Aviso";
import { Chip, Seccion } from "@/components/ui";
import { etiquetaDimension, proyectoPorCodigo, rolEnProyecto } from "@/lib/datos";
import { supa } from "@/lib/supabase/server";
import { agregarArea, eliminarArea } from "./actions";

function Lista({ items }: { items: string[] }) {
  return <ul className="flex flex-col gap-1.5 text-sm">{items.map((x) => <li key={x} className="flex gap-2"><span className="text-muted">•</span><span>{x}</span></li>)}</ul>;
}

export default async function Ficha({ params, searchParams }: PageProps<"/p/[codigo]/ficha">) {
  const { codigo } = await params;
  const sp = await searchParams;
  const p = await proyectoPorCodigo(codigo);
  const rol = await rolEnProyecto(p.id);
  const esPm = rol === "socio_admin" || rol === "pm";
  const s = await supa();
  const [{ data: areas }, { data: ents }] = await Promise.all([
    s.schema("core").from("area").select("id, codigo, nombre, orden").eq("proyecto_id", p.id).order("orden").order("codigo"),
    s.schema("evidencia").from("entrevista").select("area_id").eq("proyecto_id", p.id),
  ]);
  const ruta = `/p/${p.codigo}/ficha`;
  return (
    <>
    <Aviso ok={sp.ok} error={sp.error} />
    <div className="grid gap-6 lg:grid-cols-2">
      <Seccion titulo="Objetivo y alcance">
        <div className="card flex flex-col gap-4 p-5">
          <p className="text-sm">{p.objetivo}</p>
          <div><h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">En alcance</h3><Lista items={p.alcance} /></div>
          <div><h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Fuera de alcance</h3><Lista items={p.fuera_alcance} /></div>
        </div>
      </Seccion>
      <Seccion titulo="Reglas de discurso">
        <div className="card flex flex-col gap-4 p-5">
          <Lista items={p.reglas_discurso} />
          <div>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Vocabulario vetado en todo lo que sale</h3>
            <div className="flex flex-wrap gap-2">{p.vocabulario_vetado.map((v) => <Chip key={v} tono="bad">{v}</Chip>)}</div>
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            <Chip tono={p.config.ia_habilitada ? "ok" : "muted"}>IA {p.config.ia_habilitada ? "habilitada" : "apagada"}</Chip>
            <Chip tono="acc">Citas por {p.config.atribucion_citas ?? "nivel"}</Chip>
            {(p.config.dimensiones ?? []).map((d) => <Chip key={d}>{etiquetaDimension(d)}</Chip>)}
          </div>
        </div>
      </Seccion>
      <Seccion titulo="Áreas del cliente">
        <div className="card flex flex-col">
          <p className="border-b border-line px-5 py-3 text-xs text-muted">Etiquetan entrevistas y hallazgos (y abren el mapa de calor por área) hasta que se importe la estructura organizativa.</p>
          <ul className="divide-y divide-line text-sm">
            {(areas ?? []).map((a) => (
              <li key={a.id} className="flex items-center justify-between gap-3 px-5 py-2.5">
                <span><span className="font-mono text-xs text-accent">{a.codigo}</span> {a.nombre}</span>
                <span className="flex items-center gap-3">
                  <span className="text-xs text-muted tabular">{(ents ?? []).filter((e) => e.area_id === a.id).length} entrevista(s)</span>
                  {esPm && (
                    <form action={eliminarArea}>
                      <input type="hidden" name="ruta" value={ruta} /><input type="hidden" name="id" value={a.id} />
                      <button className="text-xs text-bad" type="submit" aria-label={`Eliminar ${a.codigo}`}>Eliminar</button>
                    </form>
                  )}
                </span>
              </li>
            ))}
            {!areas?.length && <li className="px-5 py-4 text-sm text-muted">Sin áreas cargadas.</li>}
          </ul>
          {esPm && (
            <form action={agregarArea} className="grid grid-cols-[110px_minmax(0,1fr)_auto] gap-2 border-t border-line p-4">
              <input type="hidden" name="ruta" value={ruta} /><input type="hidden" name="proyecto_id" value={p.id} />
              <input name="codigo" required maxLength={12} className="input font-mono uppercase" placeholder="TEC" aria-label="Código del área" />
              <input name="nombre" required className="input" placeholder="VP de Tecnología" aria-label="Nombre del área" />
              <button className="btn" type="submit">Agregar</button>
            </form>
          )}
        </div>
      </Seccion>
    </div>
    </>
  );
}
