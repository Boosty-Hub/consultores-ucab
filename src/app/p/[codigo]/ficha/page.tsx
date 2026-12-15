import { Aviso } from "@/components/Aviso";
import { Modal } from "@/components/Modal";
import { Chip, Seccion } from "@/components/ui";
import { ATRIBUCION_CITAS, BLOQUES, DIMENSIONES, ESTADOS_PROYECTO, TIPOS_PROYECTO, bloquesDe, dimensionesDe, etiquetaDimension, proyectoPorCodigo, rolEnProyecto } from "@/lib/datos";
import { ocultaNombres } from "@/lib/nombres";
import { supa } from "@/lib/supabase/server";
import { agregarArea, copiarPlantillas, editarFicha, eliminarArea } from "./actions";

function Lista({ items }: { items: string[] }) {
  if (!items.length) return <p className="text-sm text-muted">Sin definir.</p>;
  return <ul className="flex flex-col gap-1.5 text-sm">{items.map((x) => <li key={x} className="flex gap-2"><span className="text-muted">•</span><span>{x}</span></li>)}</ul>;
}

const T = "mb-2 text-xs font-semibold uppercase tracking-wide text-muted";

export default async function Ficha({ params, searchParams }: PageProps<"/p/[codigo]/ficha">) {
  const { codigo } = await params;
  const sp = await searchParams;
  const p = await proyectoPorCodigo(codigo);
  const rol = await rolEnProyecto(p.id);
  const esPm = rol === "socio_admin" || rol === "pm";
  const s = await supa();
  const [{ data: areas }, { data: ents }, { data: otros }, { data: dic }] = await Promise.all([
    s.schema("core").from("area").select("id, codigo, nombre, orden").eq("proyecto_id", p.id).order("orden").order("codigo"),
    s.schema("evidencia").from("entrevista").select("area_id").eq("proyecto_id", p.id),
    s.schema("core").from("proyecto").select("id, codigo, nombre").neq("id", p.id).order("codigo"),
    s.schema("evidencia").from("diccionario_nombre").select("termino").eq("proyecto_id", p.id).order("termino"),
  ]);
  const oculta = ocultaNombres(p);
  const ruta = `/p/${p.codigo}/ficha`;
  const dims = dimensionesDe(p);
  const propias = dims.filter((d) => !(d in DIMENSIONES));
  const bloques = bloquesDe(p);

  return (
    <>
      <Aviso ok={sp.ok} error={sp.error} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-lg font-semibold">Ficha del proyecto</h2>
        {esPm && (otros?.length ?? 0) > 0 && (
          <Modal boton="Copiar de otro proyecto" titulo="Cargar plantillas de otro proyecto" principal={false}>
            <form action={copiarPlantillas} className="flex flex-col gap-3">
              <input type="hidden" name="ruta" value={ruta} /><input type="hidden" name="proyecto_id" value={p.id} />
              <select name="origen_id" required className="input" defaultValue="" aria-label="Proyecto de origen">
                <option value="" disabled>Proyecto de origen…</option>
                {(otros ?? []).map((o) => <option key={o.id} value={o.id}>{o.codigo} · {o.nombre}</option>)}
              </select>
              <div className="grid gap-1.5 sm:grid-cols-2">
                {[["checklist", "Checklist documental"], ["guiones", "Guiones (como borrador)"], ["preguntas_guia", "Preguntas guía"], ["reglas", "Reglas y vocabulario (si están vacíos)"], ["catalogos", "Catálogos (tipos de unidad, niveles, bandas, criterios…)"], ["configuracion", "Configuración: dimensiones, citas, nombres y reglas de cruce (si faltan)"]].map(([k, l]) => (
                  <label key={k} className="flex items-center gap-2 text-sm"><input type="checkbox" name="copiar" value={k} /> {l}</label>
                ))}
              </div>
              <p className="text-xs text-muted">No duplica: omite requerimientos con la misma descripción y guiones con el mismo código.</p>
              <button className="btn self-start" type="submit">Copiar</button>
            </form>
          </Modal>
        )}
      </div>
      {esPm ? (
        <form action={editarFicha} className="flex flex-col gap-6">
          <input type="hidden" name="ruta" value={ruta} />
          <input type="hidden" name="proyecto_id" value={p.id} />
          <div className="grid gap-6 lg:grid-cols-2">
            <Seccion titulo="Datos del proyecto">
              <div className="card flex flex-col gap-3 p-5">
                <label className="flex flex-col gap-1.5 text-sm font-medium">Nombre<input name="nombre" defaultValue={p.nombre} required className="input font-normal" /></label>
                <label className="flex flex-col gap-1.5 text-sm font-medium">Objetivo<textarea name="objetivo" defaultValue={p.objetivo ?? ""} rows={3} className="input font-normal" /></label>
                <div className="grid grid-cols-3 gap-2">
                  <label className="flex flex-col gap-1.5 text-sm font-medium">Inicio<input type="date" name="inicio" defaultValue={p.inicio ?? ""} className="input font-normal" /></label>
                  <label className="flex flex-col gap-1.5 text-sm font-medium">Fin<input type="date" name="fin" defaultValue={p.fin ?? ""} className="input font-normal" /></label>
                  <label className="flex flex-col gap-1.5 text-sm font-medium">Estado
                    <select name="estado" defaultValue={p.estado} className="input font-normal">{Object.entries(ESTADOS_PROYECTO).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select>
                  </label>
                </div>
                <fieldset className="flex flex-col gap-1.5">
                  <legend className="mb-1 text-sm font-medium">Tipo</legend>
                  <div className="grid gap-1 sm:grid-cols-2">
                    {Object.entries(TIPOS_PROYECTO).map(([k, v]) => <label key={k} className="flex items-center gap-2 text-sm"><input type="checkbox" name="tipo" value={k} defaultChecked={p.tipo.includes(k)} /> <span className="font-mono text-xs text-accent">{k}</span> {v}</label>)}
                  </div>
                </fieldset>
                <label className="flex flex-col gap-1.5 text-sm font-medium">En alcance <span className="text-xs font-normal text-muted">Una línea por punto</span><textarea name="alcance" defaultValue={p.alcance.join("\n")} rows={5} className="input font-normal" /></label>
                <label className="flex flex-col gap-1.5 text-sm font-medium">Fuera de alcance<textarea name="fuera_alcance" defaultValue={p.fuera_alcance.join("\n")} rows={4} className="input font-normal" /></label>
              </div>
            </Seccion>
            <Seccion titulo="Reglas y análisis">
              <div className="card flex flex-col gap-3 p-5">
                <label className="flex flex-col gap-1.5 text-sm font-medium">Reglas de discurso <span className="text-xs font-normal text-muted">Cómo se habla del proyecto con el cliente; una por línea</span><textarea name="reglas_discurso" defaultValue={p.reglas_discurso.join("\n")} rows={5} className="input font-normal" /></label>
                <label className="flex flex-col gap-1.5 text-sm font-medium">Vocabulario vetado <span className="text-xs font-normal text-muted">Separado por coma. La minuta lo reemplaza y la publicación lo bloquea.</span><textarea name="vocabulario_vetado" defaultValue={p.vocabulario_vetado.join(", ")} rows={2} className="input font-normal" /></label>
                <fieldset className="flex flex-col gap-1.5">
                  <legend className="mb-1 text-sm font-medium">Dimensiones de análisis</legend>
                  <div className="grid gap-1 sm:grid-cols-3">
                    {[...Object.keys(DIMENSIONES), ...propias].map((k) => <label key={k} className="flex items-center gap-2 text-sm"><input type="checkbox" name="dimensiones" value={k} defaultChecked={dims.includes(k)} /> {etiquetaDimension(k, p)}</label>)}
                  </div>
                  <input name="dimensiones_extra" className="input" placeholder="Agregar dimensiones propias, separadas por coma" aria-label="Dimensiones propias" />
                </fieldset>
                <fieldset className="flex flex-col gap-1">
                  <legend className="mb-1 text-sm font-medium">Atribución de citas</legend>
                  {Object.entries(ATRIBUCION_CITAS).map(([k, v]) => <label key={k} className="flex items-center gap-2 text-sm"><input type="radio" name="atribucion" value={k} defaultChecked={(p.config.atribucion_citas ?? "codigo") === k} /> {v.label} <span className="text-xs text-muted">{v.ejemplo}</span></label>)}
                </fieldset>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="ia" defaultChecked={p.config.ia_habilitada !== false} /> IA habilitada en este proyecto</label>
                <fieldset className="flex flex-col gap-1.5 rounded-lg border border-line p-3">
                  <legend className="px-1 text-sm font-medium">Nombres de personas</legend>
                  <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="ocultar_nombres" defaultChecked={oculta} /> Ocultar en pantalla los nombres de personas</label>
                  <span className="text-xs text-muted">Solo cambia lo que se ve: la base guarda el texto original. Se reemplazan por [Persona] los nombres de esta lista y por [Consultor] los del equipo. Los nombres de los hablantes de cada transcripción se agregan solos.</span>
                  <label className="flex flex-col gap-1.5 text-sm font-medium">Nombres a ocultar <span className="text-xs font-normal text-muted">Uno por línea (nombre completo; también se ocultan sus partes de 4 letras o más)</span>
                    <textarea name="nombres_ocultos" defaultValue={(dic ?? []).map((d) => d.termino).join("\n")} rows={4} className="input font-normal" />
                  </label>
                </fieldset>
                <label className="flex flex-col gap-1.5 text-sm font-medium">Pausas <span className="text-xs font-normal text-muted">Una por línea: AAAA-MM-DD a AAAA-MM-DD</span>
                  <textarea name="pausas" defaultValue={(p.config.pausas ?? []).map((x) => `${x.desde} a ${x.hasta}`).join("\n")} rows={2} className="input font-mono font-normal" />
                </label>
                <fieldset className="flex flex-col gap-1.5">
                  <legend className="mb-1 text-sm font-medium">Bloques del checklist documental</legend>
                  {Object.keys(BLOQUES).map((b) => <label key={b} className="grid grid-cols-[24px_minmax(0,1fr)] items-center gap-2 text-sm"><span className="font-mono text-accent">{b}</span><input name={`bloque_${b}`} defaultValue={bloques[b]} className="input" aria-label={`Nombre del bloque ${b}`} /></label>)}
                </fieldset>
              </div>
            </Seccion>
          </div>
          <div className="flex justify-end"><button className="btn" type="submit">Guardar ficha</button></div>
        </form>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          <Seccion titulo="Objetivo y alcance">
            <div className="card flex flex-col gap-4 p-5">
              <p className="text-sm">{p.objetivo}</p>
              <div className="flex flex-wrap gap-2">{p.tipo.map((t) => <Chip key={t} tono="acc">{t} · {TIPOS_PROYECTO[t]}</Chip>)}</div>
              <div><h3 className={T}>En alcance</h3><Lista items={p.alcance} /></div>
              <div><h3 className={T}>Fuera de alcance</h3><Lista items={p.fuera_alcance} /></div>
            </div>
          </Seccion>
          <Seccion titulo="Reglas de discurso">
            <div className="card flex flex-col gap-4 p-5">
              <Lista items={p.reglas_discurso} />
              <div>
                <h3 className={T}>Vocabulario vetado en todo lo que sale</h3>
                <div className="flex flex-wrap gap-2">{p.vocabulario_vetado.map((v) => <Chip key={v} tono="bad">{v}</Chip>)}</div>
              </div>
              <div className="flex flex-wrap gap-2 text-xs">
                <Chip tono={p.config.ia_habilitada ? "ok" : "muted"}>IA {p.config.ia_habilitada ? "habilitada" : "apagada"}</Chip>
                <Chip tono={oculta ? "info" : "muted"}>{oculta ? "Nombres ocultos en pantalla" : "Nombres visibles"}</Chip>
                <Chip tono="acc">{ATRIBUCION_CITAS[p.config.atribucion_citas ?? "codigo"]?.label}</Chip>
                {dims.map((d) => <Chip key={d}>{etiquetaDimension(d, p)}</Chip>)}
              </div>
            </div>
          </Seccion>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Seccion titulo="Áreas del cliente" accion={esPm ? (
          <Modal boton="Agregar área" titulo="Agregar área del cliente" ancho="sm" principal={false} claseBoton="py-1 text-xs">
              <form action={agregarArea} className="flex flex-col gap-3 text-sm">
                <input type="hidden" name="ruta" value={ruta} /><input type="hidden" name="proyecto_id" value={p.id} />
                <label className="flex flex-col gap-1 text-xs text-muted">Código<input name="codigo" required maxLength={12} className="input w-32 font-mono uppercase" placeholder="TEC" /></label>
                <label className="flex flex-col gap-1 text-xs text-muted">Nombre<input name="nombre" required className="input" placeholder="VP de Tecnología" /></label>
                <button className="btn self-start" type="submit">Agregar</button>
              </form>
          </Modal>
        ) : undefined}>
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
          </div>
        </Seccion>

      </div>
    </>
  );
}
