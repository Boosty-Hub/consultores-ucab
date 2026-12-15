import { Aviso } from "@/components/Aviso";
import { Kpi } from "@/components/ui";
import { proyectoPorCodigo, rolEnProyecto } from "@/lib/datos";
import { personasRequeridas } from "@/lib/registros-calculo";
import { guardarParametros } from "../registros/actions";
import { Fuentes, UnidadR, cargarRegistros, num } from "../registros/comun";

export default async function Capacidad({ params, searchParams }: PageProps<"/p/[codigo]/capacidad">) {
  const { codigo } = await params;
  const sp = await searchParams;
  const p = await proyectoPorCodigo(codigo);
  const rol = await rolEnProyecto(p.id);
  const { fuentes, rs, unidades, titulos } = await cargarRegistros(p.id, ["carga"]);
  const ruta = `/p/${p.codigo}/capacidad`;
  const edita = rol !== "coordinacion";
  const esPm = rol === "pm" || rol === "socio_admin";
  const filas = fuentes.map((f) => {
    const hm = Number(f.parametros?.horas_mes) || 0;
    const xs = rs.filter((r) => r.fuente_id === f.id).map((r) => {
      const req = r.valor !== null && hm ? personasRequeridas(r.valor, hm) : null;
      const adic = Number(r.datos.adicionales ?? 0);
      return { r, req, techo: req === null ? null : Math.ceil(req - 1e-9), adic, rec: r.cantidad + adic };
    });
    return { f, hm, xs };
  });
  const todas = filas.flatMap((x) => x.xs);
  const actuales = todas.reduce((a, x) => a + x.r.cantidad, 0);
  const adicionales = todas.reduce((a, x) => a + x.adic, 0);
  const requeridas = todas.reduce((a, x) => a + (x.techo ?? 0), 0);
  const descuadres = todas.filter((x) => x.techo !== null && x.techo !== x.rec).length;

  return (
    <>
      <Aviso ok={sp.ok} error={sp.error} />
      <div className="flex max-w-3xl flex-col gap-1">
        <h2 className="font-display text-lg font-semibold">Capacidad (estudios de carga)</h2>
        <p className="text-sm text-muted">
          Los estudios de carga de trabajo del cliente: horas al mes por cargo, personas actuales y adicionales recomendadas.
          Las personas que salen de las horas (horas ÷ horas efectivas por persona, redondeado hacia arriba) se comparan con las que recomienda el estudio.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi valor={todas.length} etiqueta="Cargos estudiados" nota={`${fuentes.length} estudio(s)`} />
        <Kpi valor={num(actuales)} etiqueta="Personas actuales" />
        <Kpi valor={`+${num(adicionales)}`} etiqueta="Adicionales recomendadas" nota={requeridas ? `Las horas piden ${num(requeridas)} en total` : undefined} />
        <Kpi valor={descuadres} etiqueta="Recomendaciones que no cuadran" />
      </div>

      <Fuentes codigo={p.codigo} proyectoId={p.id} ruta={ruta} fuentes={fuentes} rs={rs} titulos={titulos} edita={edita} esPm={esPm} entidades={["carga"]}
        extra={(f) => (
          <form action={guardarParametros} className="mt-1 flex items-center gap-2 text-xs text-muted">
            <input type="hidden" name="ruta" value={ruta} /><input type="hidden" name="id" value={f.id} />
            Horas efectivas por persona al mes:
            <input name="horas_mes" defaultValue={String(f.parametros?.horas_mes ?? "")} className="input w-20 py-0.5 text-xs" inputMode="decimal" aria-label="Horas efectivas al mes" disabled={!edita} />
            {edita && <button className="btn-ghost py-0.5 text-xs">Guardar</button>}
          </form>
        )} />

      {filas.map(({ f, hm, xs }) => (
        <section key={f.id} className="card overflow-x-auto">
          <div className="border-b border-line px-3 py-2 text-sm font-semibold">{f.nombre} <span className="font-normal text-muted">· {hm ? `${num(hm)} h efectivas por persona al mes` : "sin horas efectivas"}</span></div>
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted"><tr className="border-b border-line"><th className="px-3 py-1.5">Unidad</th><th className="px-3 py-1.5">Cargo</th><th className="px-3 py-1.5 text-right">Horas al mes</th><th className="px-3 py-1.5 text-right">Piden las horas</th><th className="px-3 py-1.5 text-right">Actuales</th><th className="px-3 py-1.5 text-right">Adicionales</th><th className="px-3 py-1.5 text-right">Recomienda</th></tr></thead>
            <tbody className="divide-y divide-line">
              {xs.map(({ r, req, techo, adic, rec }) => (
                <tr key={r.id} id={`r-${r.id}`}>
                  <td className="px-3 py-1.5"><UnidadR codigo={p.codigo} id={r.unidad_id} texto={r.unidad_texto} unidades={unidades} /></td>
                  <td className="px-3 py-1.5">{r.nombre}{r.datos.nota ? <div className="text-xs text-muted">{String(r.datos.nota)}</div> : null}</td>
                  <td className="px-3 py-1.5 text-right tabular">{num(r.valor)}</td>
                  <td className="px-3 py-1.5 text-right tabular" title={req === null ? undefined : `${num(req)} exactas`}>{techo ?? "—"}</td>
                  <td className="px-3 py-1.5 text-right tabular">{num(r.cantidad)}</td>
                  <td className="px-3 py-1.5 text-right tabular">{adic ? `+${num(adic)}` : ""}</td>
                  <td className={`px-3 py-1.5 text-right tabular ${techo !== null && techo !== rec ? "text-warn" : ""}`}>{num(rec)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}
    </>
  );
}
