import Link from "next/link";
import { Modal } from "@/components/Modal";
import { Aviso } from "@/components/Aviso";
import { Chip, Kpi, Seccion } from "@/components/ui";
import { Fuerza } from "@/components/datos";
import { mascaraDe } from "@/lib/nombres";
import { supa } from "@/lib/supabase/server";
import { efectivo, filtrosDe } from "@/lib/filtros";
import { ESTADOS_HALLAZGO, IMPACTOS, TIPOS_HALLAZGO, dimensionesDe, etiquetaDimension, proyectoPorCodigo, rolEnProyecto } from "@/lib/datos";
import { calor, catalogosEvidencia, type HallazgoFila } from "@/lib/evidencia";
import { mmss } from "@/lib/ingesta";
import { cambiarEstadoHallazgo, crearHallazgo } from "./actions";
import { FuenteCampos } from "./FuenteCampos";

export default async function Hallazgos({ params, searchParams }: PageProps<"/p/[codigo]/hallazgos">) {
  const { codigo } = await params;
  const sp = await searchParams;
  const p = await proyectoPorCodigo(codigo);
  const mascara = await mascaraDe(p);
  const rol = await rolEnProyecto(p.id);
  if (rol === "coordinacion") {
    return <div className="card p-6 text-sm text-muted">El banco de hallazgos contiene citas de entrevistas: tu rol (coordinación) no tiene acceso.</div>;
  }
  const esPm = rol === "socio_admin" || rol === "pm";
  const g = await filtrosDe(p.codigo);
  const f = {
    dimension: efectivo(sp.dimension, g.dim) ?? "",
    area: efectivo(sp.area, g.area) ?? "",
    estado: typeof sp.estado === "string" ? sp.estado : "vivos",
    q: typeof sp.q === "string" ? sp.q.trim() : "",
    sel: typeof sp.sel === "string" ? sp.sel : "",
  };
  const s = await supa();
  // «Convertir en hallazgo» desde la bandeja de alertas: el formulario llega precargado y la alerta queda enlazada.
  const { data: alerta } = typeof sp.alerta === "string"
    ? await s.schema("evidencia").from("alerta").select("id, titulo, detalle, referencias").eq("id", sp.alerta).eq("proyecto_id", p.id).eq("estado", "abierta").maybeSingle()
    : { data: null };
  const [{ data: todos }, { data: fuentes }, { data: hpg }, cat] = await Promise.all([
    s.schema("evidencia").from("hallazgo")
      .select("id, codigo, titulo, enunciado, dimension, tipo, area_id, impacto, estado, sensible, origen, creado_en, validado_en, fusionado_en_id, motivo_descarte, minuta_id")
      .eq("proyecto_id", p.id).order("numero", { ascending: false }),
    s.schema("evidencia").from("hallazgo_fuente").select("hallazgo_id, tipo, cita_verificada, entrevista_id, documento_id, t_inicio_s, pagina, ubicacion, cita_textual").eq("proyecto_id", p.id),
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
  const fuerzaDe = (id: string) => {
    const fs = F.filter((x) => x.hallazgo_id === id);
    return { entrevistas: new Set(fs.filter((x) => x.entrevista_id).map((x) => x.entrevista_id)).size, documentos: new Set(fs.filter((x) => x.documento_id).map((x) => x.documento_id)).size, fs };
  };
  const citasEnt = F.filter((x) => x.tipo === "entrevista" && vivos.some((h) => h.id === x.hallazgo_id));
  const dims = dimensionesDe(p);
  const areaDe = new Map(cat.areas.map((a) => [a.id, a]));
  const entDe = new Map(cat.entrevistas.map((e) => [e.id, e]));
  const docDe = new Map(cat.documentos.map((d) => [d.id, d]));
  const pgDe = new Map(cat.preguntas.map((q) => [q.id, q]));
  const columnas = [...cat.areas.map((a) => ({ id: a.id, label: a.codigo, titulo: a.nombre })), { id: "sin", label: "Sin área", titulo: "Sin área asignada" }];
  const peso = (h: HallazgoFila) => IMPACTOS[h.impacto ?? ""]?.peso ?? 1;
  const celda = (d: string, col: string) => vivos.filter((h) => h.dimension === d && (col === "sin" ? !h.area_id : h.area_id === col));
  const maxCelda = Math.max(1, ...dims.flatMap((d) => columnas.map((c) => celda(d, c.id).reduce((a, h) => a + peso(h), 0))));
  const ruta = `/p/${p.codigo}/hallazgos`;
  const qs = (cambios: Record<string, string>) => {
    const v = { dimension: typeof sp.dimension === "string" ? sp.dimension : "", area: typeof sp.area === "string" ? sp.area : "", estado: f.estado, q: f.q, sel: f.sel, ...cambios };
    const u = new URLSearchParams(Object.entries(v).filter(([k, x]) => x && !(k === "estado" && x === "vivos")) as [string, string][]);
    return `${ruta}${u.size ? `?${u}` : ""}`;
  };
  const sel = H.find((h) => h.id === f.sel) ?? null;
  const fz = sel ? fuerzaDe(sel.id) : null;
  const globalActivo = (typeof sp.area !== "string" && g.area) || (typeof sp.dimension !== "string" && g.dim);

  return (
    <>
      <Aviso ok={sp.ok} error={sp.error} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-lg font-semibold">Banco de hallazgos</h2>
        <Modal boton="+ Nuevo hallazgo" titulo={alerta ? "Nuevo hallazgo desde una alerta" : "Nuevo hallazgo"} abierto={sp.nuevo === "1" || !!alerta} ancho="lg">
        <form action={crearHallazgo} className="grid gap-3 lg:grid-cols-2">
          <input type="hidden" name="ruta" value={ruta} />
          <input type="hidden" name="proyecto_id" value={p.id} />
          <input type="hidden" name="codigo_proyecto" value={p.codigo} />
          {alerta && <input type="hidden" name="alerta_id" value={alerta.id} />}
          <div className="flex flex-col gap-3">
            {alerta && <p className="rounded-md bg-warn-soft px-3 py-2 text-sm text-warn lg:col-span-2">Desde una alerta del motor de cruces. Completa la cita: sin cita no hay hallazgo.</p>}
            <input name="titulo" required minLength={5} maxLength={200} className="input" placeholder="Título corto del hallazgo" aria-label="Título" defaultValue={alerta?.titulo.slice(0, 200)} />
            <textarea name="enunciado" rows={4} maxLength={2000} className="input" placeholder="Enunciado: qué se observa y por qué importa" aria-label="Enunciado" defaultValue={alerta ? [alerta.detalle, ((alerta.referencias ?? []) as { etiqueta: string }[]).map((r) => r.etiqueta).join(", ")].filter(Boolean).join("\n").slice(0, 2000) : undefined} />
            <div className="grid grid-cols-2 gap-2">
              <select name="dimension" className="input" required aria-label="Dimensión" defaultValue={f.dimension || dims[0]}>{dims.map((d) => <option key={d} value={d}>{etiquetaDimension(d, p)}</option>)}</select>
              <select name="tipo" className="input" required aria-label="Tipo">{Object.entries(TIPOS_HALLAZGO).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select>
              <select name="area_id" className="input" defaultValue={f.area && f.area !== "sin" ? f.area : ""} aria-label="Área"><option value="">Sin área</option>{cat.areas.map((a) => <option key={a.id} value={a.id}>{a.codigo} · {a.nombre}</option>)}</select>
              <select name="impacto" className="input" defaultValue="" aria-label="Impacto"><option value="">Impacto sin definir</option>{Object.entries(IMPACTOS).map(([k, v]) => <option key={k} value={k}>Impacto {v.label.toLowerCase()}</option>)}</select>
            </div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="sensible" /> Sensible (dotación o personas): no sale al cliente sin aprobación de la PM</label>
            {cat.preguntas.length > 0 && (
              <details className="text-sm">
                <summary className="cursor-pointer font-medium">Preguntas guía que responde</summary>
                <div className="mt-2 flex max-h-48 flex-col gap-1.5 overflow-y-auto">
                  {cat.preguntas.map((q) => <label key={q.id} className="flex items-start gap-2"><input type="checkbox" name="preguntas" value={q.id} className="mt-1" /><span><span className="font-mono text-xs text-accent">{q.codigo}</span> {q.texto}</span></label>)}
                </div>
              </details>
            )}
          </div>
          <div className="flex flex-col gap-3">
            <FuenteCampos entrevistas={cat.entrevistas.map((e) => ({ id: e.id, codigo: e.codigo, area: e.area }))} documentos={cat.documentos} />
            <button className="btn self-start" type="submit">Agregar al banco</button>
            {!esPm && <p className="text-xs text-muted">Entra como «propuesto»; la PM lo valida.</p>}
          </div>
        </form>
        </Modal>
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Kpi valor={vivos.length} etiqueta="Hallazgos en el banco" nota={`${H.length - vivos.length} descartados o fusionados`} />
        <Link href={qs({ estado: "validado", sel: "" })}><Kpi valor={vivos.filter((h) => h.estado === "validado").length} etiqueta="Validados por la PM" /></Link>
        <Link href={qs({ estado: "propuesto", sel: "" })}><Kpi valor={vivos.filter((h) => h.estado === "propuesto").length} etiqueta="Por validar" nota={`${vivos.filter((h) => h.estado === "propuesto" && h.origen === "ia").length} de la IA`} /></Link>
        <Kpi valor={citasEnt.length ? `${Math.round((citasEnt.filter((c) => c.cita_verificada).length / citasEnt.length) * 100)} %` : "—"} etiqueta="Citas verificadas" nota={`${citasEnt.length} citas de entrevista`} />
        <Kpi valor={vivos.filter((h) => { const x = fuerzaDe(h.id); return x.entrevistas + x.documentos < 2; }).length} etiqueta="Con una sola fuente" nota="Necesitan otra evidencia para el informe" />
      </div>

      <Seccion titulo="Mapa de calor · dimensión × área" accion={(f.dimension || f.area) ? <Link href={qs({ dimension: "", area: "", sel: "" })} className="text-sm text-accent">Quitar filtro</Link> : undefined}>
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
              {dims.map((d) => (
                <tr key={d}>
                  <th className="pr-2 text-left text-sm font-medium">
                    <Link href={qs({ dimension: f.dimension === d ? "" : d, sel: "" })} className={f.dimension === d ? "text-accent" : "hover:text-accent"}>{etiquetaDimension(d, p)}</Link>
                  </th>
                  {columnas.map((c) => {
                    const hs = celda(d, c.id);
                    const v = hs.reduce((a, h) => a + peso(h), 0);
                    const activa = f.dimension === d && f.area === c.id;
                    return (
                      <td key={c.id} className="h-10 min-w-24 rounded-md text-center font-semibold tabular"
                        style={{ background: calor(v / maxCelda), outline: activa ? "2px solid var(--fg)" : hs.length ? "none" : "1px dashed var(--line)", color: v / maxCelda > 0.6 ? "#fff" : undefined }}>
                        {hs.length > 0 && <Link href={qs({ dimension: d, area: c.id, sel: "" })} className="block py-2" title={`${hs.length} hallazgo(s), ${hs.filter((h) => h.estado === "validado").length} validado(s)`}>{hs.length}</Link>}
                      </td>
                    );
                  })}
                  <td className="text-right font-mono text-xs tabular">{vivos.filter((h) => h.dimension === d).length}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-xs text-muted">Intensidad ponderada por impacto (alto 3, medio 2, bajo 1). Pulsa una celda para filtrar la lista.{!cat.areas.length && " Carga las áreas del cliente en la ficha para abrir el mapa por área."}</p>
        </div>
      </Seccion>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <form className="flex flex-1 flex-wrap gap-2" action={ruta}>
          <input name="q" defaultValue={f.q} placeholder="Buscar en título y enunciado" className="input w-auto min-w-56 flex-1" aria-label="Buscar" />
          <select name="estado" defaultValue={f.estado} className="input w-auto" aria-label="Estado">
            <option value="vivos">Vivos</option><option value="propuesto">Propuestos</option><option value="validado">Validados</option><option value="descartado">Descartados</option><option value="fusionado">Fusionados</option><option value="todos">Todos</option>
          </select>
          <select name="dimension" defaultValue={f.dimension} className="input w-auto" aria-label="Dimensión">
            <option value="">Toda dimensión</option>{dims.map((d) => <option key={d} value={d}>{etiquetaDimension(d, p)}</option>)}
          </select>
          {cat.areas.length > 0 && (
            <select name="area" defaultValue={f.area} className="input w-auto" aria-label="Área">
              <option value="">Toda área</option>{cat.areas.map((a) => <option key={a.id} value={a.id}>{a.codigo}</option>)}<option value="sin">Sin área</option>
            </select>
          )}
          <button className="btn-ghost" type="submit">Filtrar</button>
        </form>
      </div>
      {globalActivo && <p className="-mt-3 text-xs text-muted">Aplicando el filtro global de la barra superior.</p>}

      <div className={`grid gap-4 ${sel ? "xl:grid-cols-[minmax(0,1fr)_420px]" : ""}`}>
        <div className="card divide-y divide-line">
          <div className="flex justify-between px-4 py-2 text-xs uppercase tracking-wide text-muted"><span>Banco ({lista.length})</span><span>Fuerza de evidencia</span></div>
          {lista.map((h) => {
            const x = fuerzaDe(h.id);
            const sinVerificar = x.fs.filter((y) => y.tipo === "entrevista" && !y.cita_verificada).length;
            const npg = (hpg ?? []).filter((y) => y.hallazgo_id === h.id).length;
            return (
              <Link key={h.id} href={qs({ sel: h.id })} className={`grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 px-4 py-3 hover:bg-surface-2 ${h.id === f.sel ? "fila-sel" : ""}`}>
                <span className="flex min-w-0 flex-col gap-1.5">
                  <span className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono text-xs text-accent">{h.codigo}</span>
                    <Chip tono={ESTADOS_HALLAZGO[h.estado]?.tono}>{ESTADOS_HALLAZGO[h.estado]?.label}</Chip>
                    <Chip tono="acc">{etiquetaDimension(h.dimension, p)}</Chip>
                    <Chip tono={TIPOS_HALLAZGO[h.tipo]?.tono}>{TIPOS_HALLAZGO[h.tipo]?.label}</Chip>
                    {h.impacto && <Chip>Impacto {IMPACTOS[h.impacto]?.label.toLowerCase()}</Chip>}
                    {h.area_id && <Chip>{areaDe.get(h.area_id)?.codigo}</Chip>}
                    {h.sensible && <Chip tono="bad">Sensible</Chip>}
                    {h.origen === "ia" && <Chip tono="info">IA</Chip>}
                  </span>
                  <span className="font-medium">{mascara(h.titulo)}</span>
                  <span className="flex flex-wrap gap-3 text-xs text-muted">
                    {sinVerificar > 0 && <span className="text-warn">{sinVerificar} cita(s) sin verificar</span>}
                    <span>{npg ? `${npg} pregunta(s) guía` : "Sin pregunta guía"}</span>
                  </span>
                </span>
                <Fuerza entrevistas={x.entrevistas} documentos={x.documentos} />
              </Link>
            );
          })}
          {!lista.length && <div className="p-6 text-sm text-muted">{H.length ? "Ningún hallazgo con esos filtros." : "El banco está vacío. Agrega hallazgos a mano o llévalos desde las minutas revisadas."}</div>}
        </div>

        {sel && fz && (
          <aside className="card panel-lateral flex flex-col gap-3 p-4" aria-label={`Detalle de ${sel.codigo}`}>
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-base font-semibold text-accent">{sel.codigo}</span>
              <Link href={qs({ sel: "" })} className="text-xs text-muted">Cerrar ✕</Link>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <Chip tono={ESTADOS_HALLAZGO[sel.estado]?.tono}>{ESTADOS_HALLAZGO[sel.estado]?.label}</Chip>
              <Chip tono="acc">{etiquetaDimension(sel.dimension, p)}</Chip>
              {sel.area_id && <Chip>{areaDe.get(sel.area_id)?.codigo}</Chip>}
              <span className="ml-auto"><Fuerza entrevistas={fz.entrevistas} documentos={fz.documentos} /></span>
            </div>
            <h3 className="font-display text-base font-semibold">{mascara(sel.titulo)}</h3>
            {sel.enunciado && <p className="text-sm text-muted">{sel.enunciado}</p>}
            <div className="flex flex-col gap-2">
              {fz.fs.map((x, i) => (
                <blockquote key={i} className="border-l-2 border-accent pl-3 text-sm">
                  «{mascara(x.cita_textual)}»
                  <span className="mt-1 block font-mono text-xs text-muted">
                    {x.entrevista_id ? `${entDe.get(x.entrevista_id)?.codigo ?? "Entrevista"} · ${mmss(x.t_inicio_s ?? 0)}` : `${docDe.get(x.documento_id ?? "")?.titulo ?? "Documento"} · ${x.pagina ? `pág. ${x.pagina}` : x.ubicacion}`}
                    {x.tipo === "entrevista" && <span className={x.cita_verificada ? "text-ok" : "text-warn"}> · {x.cita_verificada ? "verificada" : "no aparece tal cual"}</span>}
                  </span>
                </blockquote>
              ))}
            </div>
            {(hpg ?? []).filter((y) => y.hallazgo_id === sel.id).length > 0 && (
              <div className="flex flex-wrap gap-1.5">{(hpg ?? []).filter((y) => y.hallazgo_id === sel.id).map((y) => <Chip key={y.pregunta_guia_id} tono="info">{pgDe.get(y.pregunta_guia_id)?.codigo}</Chip>)}</div>
            )}
            {esPm && (sel.estado === "propuesto" || sel.estado === "validado") && (
              <form action={cambiarEstadoHallazgo} className="flex flex-wrap gap-2">
                <input type="hidden" name="ruta" value={qs({})} /><input type="hidden" name="id" value={sel.id} />
                {sel.estado === "propuesto" ? <button name="estado" value="validado" className="btn" type="submit">Validar</button> : <button name="estado" value="propuesto" className="btn-ghost" type="submit">Volver a propuesto</button>}
              </form>
            )}
            <Link href={`${ruta}/${sel.id}`} className="btn-ghost self-start">Abrir ficha completa (citas, descarte, fusión)</Link>
          </aside>
        )}
      </div>

    </>
  );
}
