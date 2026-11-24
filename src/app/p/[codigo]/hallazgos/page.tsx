import Link from "next/link";
import { Aviso } from "@/components/Aviso";
import { Chip, Kpi, Seccion } from "@/components/ui";
import { supa } from "@/lib/supabase/server";
import { ESTADOS_HALLAZGO, IMPACTOS, TIPOS_HALLAZGO, dimensionesDe, etiquetaDimension, proyectoPorCodigo, rolEnProyecto } from "@/lib/datos";
import { calor, catalogosEvidencia, type HallazgoFila } from "@/lib/evidencia";
import { crearHallazgo } from "./actions";
import { FuenteCampos } from "./FuenteCampos";

export default async function Hallazgos({ params, searchParams }: PageProps<"/p/[codigo]/hallazgos">) {
  const { codigo } = await params;
  const sp = await searchParams;
  const p = await proyectoPorCodigo(codigo);
  const rol = await rolEnProyecto(p.id);
  if (rol === "coordinacion") {
    return <div className="card p-6 text-sm text-muted">El banco de hallazgos contiene citas de entrevistas: tu rol (coordinación) no tiene acceso.</div>;
  }
  const esPm = rol === "socio_admin" || rol === "pm";
  const f = {
    dimension: typeof sp.dimension === "string" ? sp.dimension : "",
    estado: typeof sp.estado === "string" ? sp.estado : "vivos",
    area: typeof sp.area === "string" ? sp.area : "",
    q: typeof sp.q === "string" ? sp.q.trim() : "",
  };
  const s = await supa();
  const [{ data: todos }, { data: fuentes }, { data: hpg }, cat] = await Promise.all([
    s.schema("evidencia").from("hallazgo")
      .select("id, codigo, titulo, enunciado, dimension, tipo, area_id, impacto, estado, sensible, origen, creado_en, validado_en, fusionado_en_id, motivo_descarte, minuta_id")
      .eq("proyecto_id", p.id).order("numero", { ascending: false }),
    s.schema("evidencia").from("hallazgo_fuente").select("hallazgo_id, tipo, cita_verificada, entrevista_id").eq("proyecto_id", p.id),
    s.schema("evidencia").from("hallazgo_pregunta").select("hallazgo_id, pregunta_guia_id").eq("proyecto_id", p.id),
    catalogosEvidencia(p.id),
  ]);
  let ids: Set<string> | null = null;
  if (f.q) {
    const { data: hits } = await s.schema("evidencia").from("hallazgo").select("id").eq("proyecto_id", p.id).textSearch("busqueda", f.q, { config: "spanish", type: "websearch" });
    ids = new Set((hits ?? []).map((h) => h.id));
  }
  const H = (todos ?? []) as HallazgoFila[];
  const vivos = H.filter((h) => h.estado === "propuesto" || h.estado === "validado");
  const lista = H.filter((h) =>
    (f.estado === "vivos" ? vivos.includes(h) : f.estado === "todos" ? true : h.estado === f.estado) &&
    (!f.dimension || h.dimension === f.dimension) &&
    (!f.area || (f.area === "sin" ? !h.area_id : h.area_id === f.area)) &&
    (!ids || ids.has(h.id)));
  const F = fuentes ?? [];
  const citasEnt = F.filter((x) => x.tipo === "entrevista" && vivos.some((h) => h.id === x.hallazgo_id));
  const dims = dimensionesDe(p);
  const areaDe = new Map(cat.areas.map((a) => [a.id, a]));
  const columnas = [...cat.areas.map((a) => ({ id: a.id, label: a.codigo, titulo: a.nombre })), { id: "sin", label: "Sin área", titulo: "Sin área asignada" }];
  const peso = (h: HallazgoFila) => IMPACTOS[h.impacto ?? ""]?.peso ?? 1;
  const celda = (d: string, col: string) => vivos.filter((h) => h.dimension === d && (col === "sin" ? !h.area_id : h.area_id === col));
  const maxCelda = Math.max(1, ...dims.flatMap((d) => columnas.map((c) => celda(d, c.id).reduce((a, h) => a + peso(h), 0))));
  const ruta = `/p/${p.codigo}/hallazgos`;
  const qs = (cambios: Record<string, string>) => {
    const u = new URLSearchParams(Object.entries({ ...f, ...cambios }).filter(([, v]) => v && v !== "vivos") as [string, string][]);
    return `${ruta}${u.size ? `?${u}` : ""}`;
  };

  return (
    <>
      <Aviso ok={sp.ok} error={sp.error} />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Kpi valor={vivos.length} etiqueta="Hallazgos en el banco" nota={`${H.length - vivos.length} descartados o fusionados`} />
        <Kpi valor={vivos.filter((h) => h.estado === "validado").length} etiqueta="Validados por la PM" />
        <Kpi valor={vivos.filter((h) => h.estado === "propuesto").length} etiqueta="Por validar" />
        <Kpi valor={citasEnt.length ? `${Math.round((citasEnt.filter((c) => c.cita_verificada).length / citasEnt.length) * 100)} %` : "—"}
          etiqueta="Citas verificadas" nota={`${citasEnt.length} citas de entrevista`} />
        <Kpi valor={new Set(citasEnt.map((c) => c.entrevista_id)).size} etiqueta="Entrevistas citadas" nota={`de ${cat.entrevistas.filter((e) => e.serie === "E").length} en el plan`} />
      </div>

      <Seccion titulo="Mapa de calor · dimensión × área">
        <div className="card overflow-x-auto p-4">
          <table className={`${columnas.length < 4 ? "w-auto" : "w-full min-w-[520px]"} border-separate border-spacing-1 text-sm`}>
            <thead>
              <tr>
                <th className="w-32" />
                {columnas.map((c) => <th key={c.id} title={c.titulo} className="px-1 text-center font-mono text-xs font-medium text-muted">{c.label}</th>)}
                <th className="px-1 text-right text-xs font-medium text-muted">Total</th>
              </tr>
            </thead>
            <tbody>
              {dims.map((d) => {
                const fila = vivos.filter((h) => h.dimension === d);
                return (
                  <tr key={d}>
                    <th className="pr-2 text-left text-sm font-medium">
                      <Link href={qs({ dimension: f.dimension === d ? "" : d })} className={f.dimension === d ? "text-accent" : "hover:text-accent"}>{etiquetaDimension(d, p)}</Link>
                    </th>
                    {columnas.map((c) => {
                      const hs = celda(d, c.id);
                      const v = hs.reduce((a, h) => a + peso(h), 0);
                      return (
                        <td key={c.id} className="h-10 min-w-24 rounded-md text-center tabular" style={{ background: calor(v / maxCelda), outline: hs.length ? "none" : "1px dashed var(--line)" }}>
                          {hs.length > 0 && (
                            <Link href={qs({ dimension: d, area: c.id })} className="block py-2 font-semibold" title={`${hs.length} hallazgo(s), ${hs.filter((h) => h.estado === "validado").length} validado(s)`}>
                              {hs.length}
                            </Link>
                          )}
                        </td>
                      );
                    })}
                    <td className="text-right font-mono text-xs tabular">{fila.length}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="mt-2 text-xs text-muted">
            Intensidad ponderada por impacto (alto 3, medio 2, bajo 1). Solo hallazgos vivos (propuestos y validados). Pulsa una celda para filtrar.
            {!cat.areas.length && " Carga las áreas del cliente en «Ficha del proyecto» para abrir el mapa por área."}
          </p>
        </div>
      </Seccion>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_400px]">
        <Seccion titulo={`Banco (${lista.length})`}>
          <form className="flex flex-wrap gap-2" action={ruta}>
            <input name="q" defaultValue={f.q} placeholder="Buscar en título y enunciado" className="input w-auto min-w-56 flex-1" aria-label="Buscar" />
            <select name="estado" defaultValue={f.estado} className="input w-auto" aria-label="Estado">
              <option value="vivos">Vivos</option>
              <option value="propuesto">Propuestos</option>
              <option value="validado">Validados</option>
              <option value="descartado">Descartados</option>
              <option value="fusionado">Fusionados</option>
              <option value="todos">Todos</option>
            </select>
            <select name="dimension" defaultValue={f.dimension} className="input w-auto" aria-label="Dimensión">
              <option value="">Toda dimensión</option>
              {dims.map((d) => <option key={d} value={d}>{etiquetaDimension(d, p)}</option>)}
            </select>
            {cat.areas.length > 0 && (
              <select name="area" defaultValue={f.area} className="input w-auto" aria-label="Área">
                <option value="">Toda área</option>
                {cat.areas.map((a) => <option key={a.id} value={a.id}>{a.codigo}</option>)}
                <option value="sin">Sin área</option>
              </select>
            )}
            <button className="btn-ghost" type="submit">Filtrar</button>
            {(f.q || f.dimension || f.area || f.estado !== "vivos") && <Link href={ruta} className="btn-ghost">Limpiar</Link>}
          </form>
          <div className="card divide-y divide-line">
            {lista.map((h) => {
              const fs = F.filter((x) => x.hallazgo_id === h.id);
              const sinVerificar = fs.filter((x) => x.tipo === "entrevista" && !x.cita_verificada).length;
              const npg = (hpg ?? []).filter((x) => x.hallazgo_id === h.id).length;
              return (
                <Link key={h.id} href={`${ruta}/${h.id}`} className="flex flex-col gap-1.5 px-4 py-3 hover:bg-surface-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs text-accent">{h.codigo}</span>
                    <Chip tono={ESTADOS_HALLAZGO[h.estado]?.tono}>{ESTADOS_HALLAZGO[h.estado]?.label}</Chip>
                    <Chip tono="acc">{etiquetaDimension(h.dimension, p)}</Chip>
                    <Chip tono={TIPOS_HALLAZGO[h.tipo]?.tono}>{TIPOS_HALLAZGO[h.tipo]?.label}</Chip>
                    {h.impacto && <Chip>Impacto {IMPACTOS[h.impacto]?.label.toLowerCase()}</Chip>}
                    {h.area_id && <Chip>{areaDe.get(h.area_id)?.codigo}</Chip>}
                    {h.sensible && <Chip tono="bad">Sensible</Chip>}
                    {h.origen === "ia" && <Chip tono="info">IA</Chip>}
                  </div>
                  <div className="font-medium">{h.titulo}</div>
                  <div className="flex flex-wrap gap-3 text-xs text-muted">
                    <span>{fs.length} cita(s)</span>
                    {sinVerificar > 0 && <span className="text-warn">{sinVerificar} sin verificar</span>}
                    <span>{npg ? `${npg} pregunta(s) guía` : "Sin pregunta guía"}</span>
                  </div>
                </Link>
              );
            })}
            {!lista.length && <div className="p-6 text-sm text-muted">{H.length ? "Ningún hallazgo con esos filtros." : "El banco está vacío. Agrega hallazgos a mano o llévalos desde las minutas revisadas."}</div>}
          </div>
        </Seccion>

        <Seccion titulo="Nuevo hallazgo">
          <form action={crearHallazgo} className="card flex flex-col gap-3 p-5">
            <input type="hidden" name="ruta" value={ruta} />
            <input type="hidden" name="proyecto_id" value={p.id} />
            <input type="hidden" name="codigo_proyecto" value={p.codigo} />
            <input name="titulo" required minLength={5} maxLength={200} className="input" placeholder="Título corto del hallazgo" aria-label="Título" />
            <textarea name="enunciado" rows={3} maxLength={2000} className="input" placeholder="Enunciado: qué se observa y por qué importa" aria-label="Enunciado" />
            <div className="grid grid-cols-2 gap-2">
              <select name="dimension" className="input" required aria-label="Dimensión">
                {dims.map((d) => <option key={d} value={d}>{etiquetaDimension(d, p)}</option>)}
              </select>
              <select name="tipo" className="input" required aria-label="Tipo">
                {Object.entries(TIPOS_HALLAZGO).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
              </select>
              <select name="area_id" className="input" defaultValue="" aria-label="Área">
                <option value="">Sin área</option>
                {cat.areas.map((a) => <option key={a.id} value={a.id}>{a.codigo} · {a.nombre}</option>)}
              </select>
              <select name="impacto" className="input" defaultValue="" aria-label="Impacto">
                <option value="">Impacto sin definir</option>
                {Object.entries(IMPACTOS).map(([k, v]) => <option key={k} value={k}>Impacto {v.label.toLowerCase()}</option>)}
              </select>
            </div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="sensible" /> Sensible (dotación o personas): no sale al cliente sin aprobación de la PM</label>
            <FuenteCampos entrevistas={cat.entrevistas.map((e) => ({ id: e.id, codigo: e.codigo, area: e.area }))} documentos={cat.documentos} />
            {cat.preguntas.length > 0 && (
              <details className="text-sm">
                <summary className="cursor-pointer font-medium">Preguntas guía que responde</summary>
                <div className="mt-2 flex max-h-48 flex-col gap-1.5 overflow-y-auto">
                  {cat.preguntas.map((q) => (
                    <label key={q.id} className="flex items-start gap-2"><input type="checkbox" name="preguntas" value={q.id} className="mt-1" /><span><span className="font-mono text-xs text-accent">{q.codigo}</span> {q.texto}</span></label>
                  ))}
                </div>
              </details>
            )}
            <button className="btn self-start" type="submit">Agregar al banco</button>
            {!esPm && <p className="text-xs text-muted">Entra como «propuesto»; la PM lo valida.</p>}
          </form>
        </Seccion>
      </div>
    </>
  );
}
