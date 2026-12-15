import Link from "next/link";
import { Aviso } from "@/components/Aviso";
import { Kpi, Seccion } from "@/components/ui";
import { proyectoPorCodigo, rolEnProyecto } from "@/lib/datos";
import { limiteAntiguedad } from "@/lib/registros-calculo";
import { configReglas } from "@/lib/reglas";
import { Barras, Fuentes, UnidadR, cargarRegistros, contar, pct } from "../registros/comun";

const norm = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export default async function Normativa({ params, searchParams }: PageProps<"/p/[codigo]/normativa">) {
  const { codigo } = await params;
  const sp = await searchParams;
  const p = await proyectoPorCodigo(codigo);
  const rol = await rolEnProyecto(p.id);
  const { fuentes, rs, unidades, titulos } = await cargarRegistros(p.id, ["norma"]);
  const ruta = `/p/${p.codigo}/normativa`;
  const edita = rol !== "coordinacion";
  const esPm = rol === "pm" || rol === "socio_admin";
  const anios = configReglas((p.config ?? {}) as Record<string, unknown>).norma_antigua?.umbral ?? 5;
  const limite = limiteAntiguedad(anios);
  const conFecha = rs.filter((r) => r.fecha);
  const viejas = conFecha.filter((r) => r.fecha! < limite);
  const porCodigo = new Map<string, typeof rs>();
  for (const r of rs.filter((x) => x.codigo)) { const k = norm(r.codigo!).replace(/\s+/g, ""); porCodigo.set(k, [...(porCodigo.get(k) ?? []), r]); }
  const duplicados = [...porCodigo.values()].filter((xs) => xs.length > 1);
  const nombreU = (r: (typeof rs)[number]) => (r.unidad_id ? unidades.get(r.unidad_id)?.nombre ?? r.unidad_texto : r.unidad_texto ? `${r.unidad_texto} (sin reconocer)` : null);
  const porAnio = contar(conFecha, (r) => r.fecha!.slice(0, 4)).sort((a, b) => b[0].localeCompare(a[0]));
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const filtro = typeof sp.ver === "string" ? sp.ver : "";
  let lista = rs;
  if (filtro === "viejas") lista = viejas;
  if (filtro === "duplicados") lista = duplicados.flat();
  if (q) { const nq = norm(q); lista = lista.filter((r) => norm(`${r.codigo ?? ""} ${r.nombre} ${r.tipo ?? ""} ${nombreU(r) ?? ""}`).includes(nq)); }

  return (
    <>
      <Aviso ok={sp.ok} error={sp.error} />
      <div className="flex max-w-3xl flex-col gap-1">
        <h2 className="font-display text-lg font-semibold">Normativa del cliente</h2>
        <p className="text-sm text-muted">
          Manuales, políticas y procedimientos del cliente: cuántos hay, de qué tipo, de qué unidad y qué tan vigentes. El umbral de antigüedad ({anios} años) se cambia en Alertas de cruce.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi valor={rs.length} etiqueta="Documentos" />
        <Kpi valor={pct(viejas.length, conFecha.length)} etiqueta={`Con más de ${anios} años`} nota={`${viejas.length} de ${conFecha.length} con fecha`} />
        <Kpi valor={duplicados.length} etiqueta="Códigos repetidos" nota={duplicados.length ? `${duplicados.reduce((a, x) => a + x.length, 0)} documentos` : undefined} />
        <Kpi valor={rs.filter((r) => r.unidad_id).length} etiqueta="Con unidad reconocida" nota={`de ${rs.filter((r) => r.unidad_texto).length} con unidad`} />
      </div>

      <Fuentes codigo={p.codigo} proyectoId={p.id} ruta={ruta} fuentes={fuentes} rs={rs} titulos={titulos} edita={edita} esPm={esPm} entidades={["norma"]} />

      {rs.length > 0 && (
        <div className="grid gap-4 md:grid-cols-3">
          <div className="card flex flex-col gap-2 p-4"><b className="text-sm">Por tipo</b><Barras filas={contar(rs, (r) => r.tipo)} total={rs.length} /></div>
          <div className="card flex flex-col gap-2 p-4"><b className="text-sm">Por unidad dueña</b><Barras filas={contar(rs, nombreU)} total={rs.length} /></div>
          <div className="card flex flex-col gap-2 p-4"><b className="text-sm">Por año</b><Barras filas={porAnio} total={conFecha.length} max={15} /></div>
        </div>
      )}

      {rs.length > 0 && (
        <Seccion titulo="Documentos">
          <form className="flex flex-wrap items-center gap-2 text-sm" action={ruta}>
            <input name="q" defaultValue={q} className="input w-72 max-w-full" placeholder="Buscar por código, nombre, tipo o unidad" aria-label="Buscar" />
            <select name="ver" defaultValue={filtro} className="input" aria-label="Ver"><option value="">Todos</option><option value="viejas">Con más de {anios} años</option><option value="duplicados">Códigos repetidos</option></select>
            <button className="btn-ghost py-1">Filtrar</button>
            {(q || filtro) && <Link className="text-xs text-muted hover:text-fg" href={ruta}>Quitar filtro</Link>}
          </form>
          <div className="card overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-muted"><tr className="border-b border-line"><th className="px-3 py-1.5">Código</th><th className="px-3 py-1.5">Documento</th><th className="px-3 py-1.5">Tipo</th><th className="px-3 py-1.5">Unidad</th><th className="px-3 py-1.5">Fecha</th></tr></thead>
              <tbody className="divide-y divide-line">
                {lista.slice(0, 300).map((r) => (
                  <tr key={r.id} id={`r-${r.id}`}>
                    <td className="px-3 py-1.5 font-mono text-xs">{r.codigo ?? "—"}</td>
                    <td className="px-3 py-1.5">{r.nombre}</td>
                    <td className="px-3 py-1.5">{r.tipo ?? "—"}</td>
                    <td className="px-3 py-1.5"><UnidadR codigo={p.codigo} id={r.unidad_id} texto={r.unidad_texto} unidades={unidades} /></td>
                    <td className={`px-3 py-1.5 tabular ${r.fecha && r.fecha < limite ? "text-warn" : ""}`}>{r.fecha ?? String(r.datos.fecha_texto ?? "—")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="px-3 py-2 text-xs text-muted">{lista.length > 300 ? `Se muestran 300 de ${lista.length}: usa el buscador.` : `${lista.length} documento(s).`}</p>
          </div>
        </Seccion>
      )}
    </>
  );
}
