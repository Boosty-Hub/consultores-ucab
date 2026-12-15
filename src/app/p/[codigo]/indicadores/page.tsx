import { Aviso } from "@/components/Aviso";
import { Chip, Kpi } from "@/components/ui";
import { supa } from "@/lib/supabase/server";
import { bloquesDe, proyectoPorCodigo, rolEnProyecto } from "@/lib/datos";
import { MEDIDA, MEDIDAS, formatoValor } from "@/lib/dotacion";
import { ENTIDADES } from "@/lib/registros-campos";
import { calcularMedida, faltantes, type DatoD } from "@/lib/registros-calculo";
import { obligatoriosIndicador } from "@/lib/reglas";
import { fijarCalculo, guardarObligatorios, pedirFaltantes } from "../registros/actions";
import { Fuentes, UnidadR, cargarRegistros, contar, num, type RegistroV } from "../registros/comun";

export default async function Indicadores({ params, searchParams }: PageProps<"/p/[codigo]/indicadores">) {
  const { codigo } = await params;
  const sp = await searchParams;
  const p = await proyectoPorCodigo(codigo);
  const rol = await rolEnProyecto(p.id);
  const s = await supa();
  const [{ fuentes, rs, unidades, titulos }, { data: imps }] = await Promise.all([
    cargarRegistros(p.id, ["indicador"]),
    s.schema("org").from("importacion_tabla").select("id, documento_id, hojas").eq("proyecto_id", p.id),
  ]);
  const ruta = `/p/${p.codigo}/indicadores`;
  const edita = rol !== "coordinacion";
  const esPm = rol === "pm" || rol === "socio_admin";
  const oculto = (k: string, v: string) => <input type="hidden" name={k} value={v} />;
  const def = ENTIDADES.indicador;
  const config = (p.config ?? {}) as Record<string, unknown>;
  const obl = obligatoriosIndicador(config);
  const destinos = Object.fromEntries(def.campos.map((c) => [c.clave, c.destino]));
  const nombreCampo = new Map(def.campos.map((c) => [c.clave, c.nombre.split(" (")[0].toLowerCase()]));
  const falta = new Map(rs.map((r) => [r.id, faltantes(r, obl, destinos)]));
  const incompletos = rs.filter((r) => falta.get(r.id)!.length);
  const BLOQUES = bloquesDe(p as { config: { bloques?: Record<string, string> } });

  // Lecturas de dotación con las que se puede comparar un indicador (por hoja o todas).
  const lecturas = (imps ?? []).map((i) => ({ id: i.id as string, hojas: (i.hojas ?? []) as string[], titulo: titulos.get(i.documento_id as string) ?? "Tabla" }));
  const conCalculo = rs.filter((r) => r.calculo);
  const usadas = [...new Set(conCalculo.map((r) => r.calculo!.tabla_id))];
  const datos: (DatoD & { importacion_id: string; hoja: string })[] = [];
  if (usadas.length) for (let desde = 0; desde < 100_000; desde += 1000) {
    const { data } = await s.schema("org").from("dato_dotacion").select("importacion_id, hoja, periodo, medida, valor").eq("proyecto_id", p.id).in("importacion_id", usadas).order("id").range(desde, desde + 999);
    datos.push(...((data ?? []) as typeof datos).map((d) => ({ ...d, valor: Number(d.valor) })));
    if ((data ?? []).length < 1000) break;
  }
  const calculado = (r: RegistroV) => {
    const c = r.calculo!;
    return calcularMedida(datos.filter((d) => d.importacion_id === c.tabla_id && (!c.hoja || d.hoja === c.hoja)), c.medida, c.agregado);
  };
  const muestraValor = (r: RegistroV) => r.valor_texto ?? (r.valor === null ? "—" : r.datos.porcentaje ? `${num(r.valor * 100)} %` : num(r.valor));

  const porNivel = contar(rs, (r) => r.nivel);
  const grupos = new Map<string, RegistroV[]>();
  for (const r of rs) { const k = `${r.nivel ?? "Sin nivel"} · ${String(r.datos.perspectiva ?? "Sin perspectiva")}`; grupos.set(k, [...(grupos.get(k) ?? []), r]); }
  const items = incompletos.map((r) => `Indicador «${r.codigo ? `${r.codigo} ` : ""}${r.nombre}»: enviar ${falta.get(r.id)!.map((k) => nombreCampo.get(k)).join(", ")}.`);

  return (
    <>
      <Aviso ok={sp.ok} error={sp.error} />
      <div className="flex max-w-3xl flex-col gap-1">
        <h2 className="font-display text-lg font-semibold">Indicadores</h2>
        <p className="text-sm text-muted">
          Los indicadores que el cliente declara (estratégicos, tácticos u operativos), con lo que les falta para poder usarlos.
          Un indicador se puede comparar con lo que sale de las tablas de Dotación: si no cuadran, aparece una alerta de cruce.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi valor={rs.length} etiqueta="Indicadores" nota={porNivel.slice(0, 3).map(([k, n]) => `${k}: ${n}`).join(" · ") || undefined} />
        <Kpi valor={incompletos.length} etiqueta="Con datos faltantes" nota={obl.length ? `Exigidos: ${obl.map((k) => nombreCampo.get(k)).join(", ")}` : "Sin campos exigidos"} />
        <Kpi valor={rs.filter((r) => r.unidad_id).length} etiqueta="Con unidad reconocida" />
        <Kpi valor={conCalculo.length} etiqueta="Comparados con dotación" />
      </div>

      <Fuentes codigo={p.codigo} proyectoId={p.id} ruta={ruta} fuentes={fuentes} rs={rs} titulos={titulos} edita={edita} esPm={esPm} entidades={["indicador"]} />

      {edita && rs.length > 0 && (
        <div className="grid gap-3 md:grid-cols-2">
          <form action={guardarObligatorios} className="card flex flex-col gap-2 p-4 text-sm">
            {oculto("ruta", ruta)}{oculto("proyecto_id", p.id)}
            <b>Qué debe tener cada indicador</b>
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              {def.campos.filter((c) => !["codigo", "nombre"].includes(c.clave)).map((c) => (
                <label key={c.clave} className="flex items-center gap-1.5"><input type="checkbox" name="campo" value={c.clave} defaultChecked={obl.includes(c.clave)} disabled={!esPm} /> {c.nombre.split(" (")[0]}</label>
              ))}
            </div>
            {esPm ? <button className="btn-ghost self-start py-1 text-xs">Guardar</button> : <p className="text-xs text-muted">Solo la PM los cambia.</p>}
          </form>
          <form action={pedirFaltantes} className="card flex flex-col gap-2 p-4 text-sm">
            {oculto("ruta", ruta)}{oculto("proyecto_id", p.id)}
            {items.map((x, i) => <input key={i} type="hidden" name="item" value={x} />)}
            <b>Pedir lo que falta al cliente</b>
            <p className="text-xs text-muted">Crea una solicitud por indicador incompleto en el checklist de Documentos (las que ya existan no se repiten).</p>
            <div className="flex flex-wrap items-center gap-2">
              <select name="bloque" className="input" defaultValue="A" aria-label="Bloque">{Object.entries(BLOQUES).map(([k, v]) => <option key={k} value={k}>{k} · {v}</option>)}</select>
              <button className="btn py-1 text-xs" disabled={!items.length}>Pedir {items.length} solicitud(es)</button>
            </div>
          </form>
        </div>
      )}

      {[...grupos].map(([g, xs]) => (
        <section key={g} className="card overflow-x-auto">
          <div className="border-b border-line px-3 py-2 text-sm font-semibold">{g} <span className="font-normal text-muted">({xs.length})</span></div>
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted"><tr className="border-b border-line"><th className="px-3 py-1.5">Indicador</th><th className="px-3 py-1.5 text-right">Valor</th><th className="px-3 py-1.5">Frecuencia</th><th className="px-3 py-1.5">Unidad</th><th className="px-3 py-1.5">Falta</th><th className="px-3 py-1.5">Comparar con dotación</th></tr></thead>
            <tbody className="divide-y divide-line">
              {xs.map((r) => {
                const c = r.calculo ? calculado(r) : null;
                const f = falta.get(r.id)!;
                return (
                  <tr key={r.id} id={`r-${r.id}`} className="align-top">
                    <td className="px-3 py-2">
                      {r.codigo && <span className="font-mono text-xs text-muted">{r.codigo} </span>}{r.nombre}
                      {r.datos.objetivo ? <div className="text-xs text-muted">{String(r.datos.objetivo)}</div> : null}
                      {r.datos.formula ? <div className="text-xs text-muted">Fórmula: {String(r.datos.formula)}</div> : null}
                      {r.datos.meta ? <div className="text-xs text-muted">Meta: {String(r.datos.meta)}</div> : null}
                    </td>
                    <td className="px-3 py-2 text-right tabular">{muestraValor(r)}</td>
                    <td className="px-3 py-2">{String(r.datos.frecuencia ?? "—")}</td>
                    <td className="px-3 py-2"><UnidadR codigo={p.codigo} id={r.unidad_id} texto={r.unidad_texto} unidades={unidades} /></td>
                    <td className="px-3 py-2">{f.length ? <div className="flex flex-wrap gap-1">{f.map((k) => <Chip key={k} tono="warn">{nombreCampo.get(k)}</Chip>)}</div> : <Chip tono="ok">completo</Chip>}</td>
                    <td className="px-3 py-2 text-xs">
                      {r.calculo && (
                        <div className="mb-1">
                          {c ? <span className={r.valor !== null && Math.abs(c.valor - r.valor) * (MEDIDA.get(r.calculo.medida)?.tipo === "tasa" ? 1000 : 10) > 5 ? "text-warn" : "text-ok"}>Calculado: <b>{formatoValor(r.calculo.medida, c.valor)}</b> ({r.calculo.agregado === "suma" ? "acumulado" : r.calculo.agregado}, {c.periodos} período(s))</span> : <span className="text-muted">La tabla no trae esa medida.</span>}
                        </div>
                      )}
                      {edita && lecturas.length > 0 && (
                        <details>
                          <summary className="cursor-pointer text-muted">{r.calculo ? "Cambiar" : "Enlazar"}</summary>
                          <form action={fijarCalculo} className="mt-1 flex flex-col gap-1">
                            {oculto("ruta", ruta)}{oculto("id", r.id)}
                            <select name="medida" className="input py-1 text-xs" defaultValue={r.calculo?.medida ?? ""} aria-label="Medida"><option value="">(no comparar)</option>{MEDIDAS.map((m) => <option key={m.clave} value={m.clave}>{m.nombre}</option>)}</select>
                            <select name="tabla" className="input py-1 text-xs" defaultValue={r.calculo ? `${r.calculo.tabla_id}|${r.calculo.hoja ?? ""}` : ""} aria-label="Tabla">
                              <option value="">Tabla…</option>
                              {lecturas.flatMap((l) => [<option key={l.id} value={`${l.id}|`}>{l.titulo}{l.hojas.length > 1 ? " (todas las hojas)" : ""}</option>, ...(l.hojas.length > 1 ? l.hojas.map((h) => <option key={`${l.id}|${h}`} value={`${l.id}|${h}`}>{l.titulo} · hoja {h}</option>) : [])])}
                            </select>
                            <select name="agregado" className="input py-1 text-xs" defaultValue={r.calculo?.agregado ?? "suma"} aria-label="Entre períodos"><option value="suma">Acumulado (suma de los períodos)</option><option value="promedio">Promedio de los períodos</option><option value="ultimo">Último período</option></select>
                            <button className="btn-ghost self-start py-1 text-xs">Guardar</button>
                          </form>
                        </details>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      ))}
    </>
  );
}
