import { Aviso } from "@/components/Aviso";
import { Kpi, Seccion } from "@/components/ui";
import { proyectoPorCodigo, rolEnProyecto } from "@/lib/datos";
import { Barras, Fuentes, UnidadR, cargarRegistros, contar, num, type RegistroV } from "../registros/comun";

const ROLES: Record<string, string> = { solicita: "Solicita", ejecuta: "Ejecuta", participa: "Participa", resuelve: "Resuelve" };

export default async function Cartera({ params, searchParams }: PageProps<"/p/[codigo]/cartera">) {
  const { codigo } = await params;
  const sp = await searchParams;
  const p = await proyectoPorCodigo(codigo);
  const rol = await rolEnProyecto(p.id);
  const { fuentes, rs, unidades, titulos } = await cargarRegistros(p.id, ["cartera", "demanda"]);
  const ruta = `/p/${p.codigo}/cartera`;
  const edita = rol !== "coordinacion";
  const esPm = rol === "pm" || rol === "socio_admin";
  const cartera = rs.filter((r) => r.entidad === "cartera");
  const fCartera = fuentes.filter((f) => f.entidad === "cartera");
  const fDemanda = fuentes.filter((f) => f.entidad === "demanda");
  const total = (xs: RegistroV[]) => xs.reduce((a, r) => a + r.cantidad, 0);
  const nombreU = (id: string | null, texto: string | null) => (id ? unidades.get(id)?.nombre ?? texto : texto ? `${texto} (sin reconocer)` : null);

  // Cartera: cada fuente es un horizonte o un corte; no se suman entre sí si se repiten proyectos (mismo código).
  const porFuenteC = fCartera.map((f) => ({ f, xs: cartera.filter((r) => r.fuente_id === f.id) }));
  const porUnidadRol = new Map<string, Record<string, number>>();
  for (const r of cartera) {
    const marcas: [string, string][] = [];
    if (r.unidad_texto) marcas.push([nombreU(r.unidad_id, r.unidad_texto)!, "solicita"]);
    for (const u of r.unidades ?? []) marcas.push([nombreU(u.unidad_id, u.texto)!, u.rol]);
    for (const [u, rolU] of marcas) { const m = porUnidadRol.get(u) ?? {}; m[rolU] = (m[rolU] ?? 0) + r.cantidad; porUnidadRol.set(u, m); }
  }
  const unidadesRol = [...porUnidadRol].sort((a, b) => Object.values(b[1]).reduce((x, y) => x + y, 0) - Object.values(a[1]).reduce((x, y) => x + y, 0));
  const rolesUsados = Object.keys(ROLES).filter((k) => unidadesRol.some(([, m]) => m[k]));

  return (
    <>
      <Aviso ok={sp.ok} error={sp.error} />
      <div className="flex max-w-3xl flex-col gap-1">
        <h2 className="font-display text-lg font-semibold">Cartera y demanda</h2>
        <p className="text-sm text-muted">
          Los proyectos que tiene la organización (por horizonte, con las unidades que los piden, ejecutan o participan) y la demanda de requerimientos que reciben las unidades.
          Cada archivo es una fuente aparte: las vistas de una misma demanda (por unidad, por proceso) no se suman entre sí.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {porFuenteC.slice(0, 2).map(({ f, xs }) => <Kpi key={f.id} valor={num(total(xs))} etiqueta={`Proyectos · ${f.nombre}`} nota={`${xs.length} fila(s)`} />)}
        {fDemanda.length > 0 && (() => {
          // Las vistas de una misma demanda no se suman: se muestra la de mayor total.
          const mayor = fDemanda.map((f) => ({ f, t: total(rs.filter((r) => r.fuente_id === f.id)) })).sort((a, b) => b.t - a.t)[0];
          return <Kpi valor={num(mayor.t)} etiqueta="Requerimientos" nota={`${mayor.f.nombre}${fDemanda.length > 1 ? ` · ${fDemanda.length} vistas` : ""}`} />;
        })()}
        {unidadesRol.length > 0 && <Kpi valor={unidadesRol.filter(([u]) => !u.endsWith("(sin reconocer)")).length} etiqueta="Unidades con proyectos" nota={`${unidadesRol.filter(([u]) => u.endsWith("(sin reconocer)")).length} nombres sin reconocer`} />}
      </div>

      <Seccion titulo="Cartera de proyectos">
        <Fuentes codigo={p.codigo} proyectoId={p.id} ruta={ruta} fuentes={fCartera} rs={rs} titulos={titulos} edita={edita} esPm={esPm} entidades={["cartera"]} />
        {unidadesRol.length > 0 && (
          <div className="card overflow-x-auto">
            <div className="border-b border-line px-3 py-2 text-sm font-semibold">Proyectos por unidad y rol <span className="font-normal text-muted">(una unidad puede contar en varios roles)</span></div>
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-muted"><tr className="border-b border-line"><th className="px-3 py-1.5">Unidad</th>{rolesUsados.map((k) => <th key={k} className="px-3 py-1.5 text-right">{ROLES[k]}</th>)}</tr></thead>
              <tbody className="divide-y divide-line">{unidadesRol.slice(0, 40).map(([u, m]) => <tr key={u}><td className={`px-3 py-1.5 ${u.endsWith("(sin reconocer)") ? "text-warn" : ""}`}>{u}</td>{rolesUsados.map((k) => <td key={k} className="px-3 py-1.5 text-right tabular">{m[k] ? num(m[k]) : ""}</td>)}</tr>)}</tbody>
            </table>
            {unidadesRol.length > 40 && <p className="px-3 py-2 text-xs text-muted">y {unidadesRol.length - 40} unidades más.</p>}
          </div>
        )}
        {porFuenteC.map(({ f, xs }) => (
          <details key={f.id} className="card">
            <summary className="cursor-pointer px-3 py-2 text-sm font-semibold">{f.nombre} <span className="font-normal text-muted">({xs.length} fila(s){contar(xs, (r) => r.estado).length > 1 ? ` · ${contar(xs, (r) => r.estado, (r) => r.cantidad).slice(0, 4).map(([k, n]) => `${k}: ${num(n)}`).join(" · ")}` : ""})</span></summary>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-muted"><tr className="border-b border-line"><th className="px-3 py-1.5">Proyecto</th><th className="px-3 py-1.5">Estado</th><th className="px-3 py-1.5">Fechas</th><th className="px-3 py-1.5">Unidad</th><th className="px-3 py-1.5">Otras unidades</th><th className="px-3 py-1.5 text-right">Cant.</th></tr></thead>
                <tbody className="divide-y divide-line">
                  {xs.map((r) => (
                    <tr key={r.id} id={`r-${r.id}`} className="align-top">
                      <td className="px-3 py-1.5">{r.codigo && r.codigo !== r.nombre && <span className="font-mono text-xs text-muted">{r.codigo} </span>}{r.nombre}</td>
                      <td className="px-3 py-1.5">{r.estado ?? "—"}</td>
                      <td className="px-3 py-1.5 text-xs text-muted">{[r.fecha, r.fecha_fin].filter(Boolean).join(" → ") || (r.anio ?? "—")}</td>
                      <td className="px-3 py-1.5"><UnidadR codigo={p.codigo} id={r.unidad_id} texto={r.unidad_texto} unidades={unidades} /></td>
                      <td className="px-3 py-1.5 text-xs">{(r.unidades ?? []).map((u, i) => <div key={i}><span className="text-muted">{ROLES[u.rol] ?? u.rol}:</span> <UnidadR codigo={p.codigo} id={u.unidad_id} texto={u.texto} unidades={unidades} /></div>)}</td>
                      <td className="px-3 py-1.5 text-right tabular">{num(r.cantidad)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        ))}
      </Seccion>

      <Seccion titulo="Demanda de requerimientos">
        <Fuentes codigo={p.codigo} proyectoId={p.id} ruta={ruta} fuentes={fDemanda} rs={rs} titulos={titulos} edita={edita} esPm={esPm} entidades={["demanda"]} />
        {fDemanda.map((f) => {
          const xs = rs.filter((r) => r.fuente_id === f.id);
          const t = total(xs);
          const porEstado = contar(xs, (r) => r.estado, (r) => r.cantidad);
          const porUnidad = contar(xs.filter((r) => r.unidad_texto), (r) => nombreU(r.unidad_id, r.unidad_texto), (r) => r.cantidad);
          const porResuelve = contar(xs.flatMap((r) => (r.unidades ?? []).filter((u) => u.rol === "resuelve").map((u) => ({ u, c: r.cantidad }))), (x) => nombreU(x.u.unidad_id, x.u.texto), (x) => x.c);
          const porProceso = contar(xs.filter((r) => r.proceso_texto), (r) => r.proceso_texto, (r) => r.cantidad);
          return (
            <div key={f.id} className="card flex flex-col gap-4 p-4">
              <b className="text-sm">{f.nombre} <span className="font-normal text-muted">· {num(t)} requerimiento(s)</span></b>
              <div className="grid gap-6 md:grid-cols-2">
                {porEstado.length > 1 && <div className="flex flex-col gap-2"><span className="text-xs font-semibold text-muted">Por estado</span><Barras filas={porEstado} total={t} /></div>}
                {porUnidad.length > 0 && <div className="flex flex-col gap-2"><span className="text-xs font-semibold text-muted">Por unidad solicitante</span><Barras filas={porUnidad} total={t} /></div>}
                {porResuelve.length > 0 && <div className="flex flex-col gap-2"><span className="text-xs font-semibold text-muted">Por unidad que resuelve</span><Barras filas={porResuelve} total={t} /></div>}
                {porProceso.length > 0 && <div className="flex flex-col gap-2"><span className="text-xs font-semibold text-muted">Por proceso</span><Barras filas={porProceso} total={t} /></div>}
              </div>
            </div>
          );
        })}
      </Seccion>
    </>
  );
}
