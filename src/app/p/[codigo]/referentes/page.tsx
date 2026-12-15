import { Aviso } from "@/components/Aviso";
import { Chip, Seccion } from "@/components/ui";
import { proyectoPorCodigo, rolEnProyecto } from "@/lib/datos";
import { Fuentes, UnidadR, cargarRegistros } from "../registros/comun";

const tonoEstado = (e: string | null) => (!e ? "muted" : /^verificad|^aplica|^si$|^sí$/i.test(e) ? "ok" : /descart|^no$/i.test(e) ? "muted" : "warn");

export default async function Referentes({ params, searchParams }: PageProps<"/p/[codigo]/referentes">) {
  const { codigo } = await params;
  const sp = await searchParams;
  const p = await proyectoPorCodigo(codigo);
  const rol = await rolEnProyecto(p.id);
  const { fuentes, rs, unidades, titulos } = await cargarRegistros(p.id, ["referente", "condicionante"]);
  const ruta = `/p/${p.codigo}/referentes`;
  const edita = rol !== "coordinacion";
  const esPm = rol === "pm" || rol === "socio_admin";
  const refs = rs.filter((r) => r.entidad === "referente");
  const conds = rs.filter((r) => r.entidad === "condicionante");

  return (
    <>
      <Aviso ok={sp.ok} error={sp.error} />
      <div className="flex max-w-3xl flex-col gap-1">
        <h2 className="font-display text-lg font-semibold">Referentes y marco normativo</h2>
        <p className="text-sm text-muted">
          Lo que hacen organizaciones de referencia (benchmark) y lo que exige el marco legal o regulatorio. Un referente contextualiza una propuesta, pero no es evidencia de un hallazgo:
          cada dato debe citar su fuente y quedar verificado antes de usarse.
        </p>
      </div>

      <Seccion titulo={`Referentes (${refs.length})`}>
        <Fuentes codigo={p.codigo} proyectoId={p.id} ruta={ruta} fuentes={fuentes.filter((f) => f.entidad === "referente")} rs={rs} titulos={titulos} edita={edita} esPm={esPm} entidades={["referente"]} />
        {refs.length > 0 && (
          <div className="card overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-muted"><tr className="border-b border-line"><th className="px-3 py-1.5">Organización</th><th className="px-3 py-1.5">Dato o práctica</th><th className="px-3 py-1.5">Valor</th><th className="px-3 py-1.5">Fuente</th><th className="px-3 py-1.5">Verificación</th></tr></thead>
              <tbody className="divide-y divide-line">
                {refs.map((r) => (
                  <tr key={r.id} id={`r-${r.id}`} className="align-top">
                    <td className="px-3 py-1.5">{r.nombre}<div className="text-xs text-muted">{[r.tipo, r.datos.pais].filter(Boolean).map(String).join(" · ")}</div></td>
                    <td className="px-3 py-1.5">{String(r.datos.dato ?? "—")}</td>
                    <td className="px-3 py-1.5">{r.valor_texto ?? "—"}</td>
                    <td className={`px-3 py-1.5 text-xs ${r.datos.fuente ? "" : "text-warn"}`}>{String(r.datos.fuente ?? "sin fuente")}</td>
                    <td className="px-3 py-1.5"><Chip tono={tonoEstado(r.estado)}>{r.estado ?? "por verificar"}</Chip></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Seccion>

      <Seccion titulo={`Condicionantes normativos (${conds.length})`}>
        <Fuentes codigo={p.codigo} proyectoId={p.id} ruta={ruta} fuentes={fuentes.filter((f) => f.entidad === "condicionante")} rs={rs} titulos={titulos} edita={edita} esPm={esPm} entidades={["condicionante"]} />
        {conds.length > 0 && (
          <div className="card overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-muted"><tr className="border-b border-line"><th className="px-3 py-1.5">Condicionante</th><th className="px-3 py-1.5">Tipo</th><th className="px-3 py-1.5">Base</th><th className="px-3 py-1.5">Unidad</th><th className="px-3 py-1.5">Aplica</th></tr></thead>
              <tbody className="divide-y divide-line">
                {conds.map((r) => (
                  <tr key={r.id} id={`r-${r.id}`} className="align-top">
                    <td className="px-3 py-1.5">{r.nombre}</td>
                    <td className="px-3 py-1.5">{r.tipo ?? "—"}</td>
                    <td className="px-3 py-1.5 text-xs">{String(r.datos.fuente ?? "—")}</td>
                    <td className="px-3 py-1.5"><UnidadR codigo={p.codigo} id={r.unidad_id} texto={r.unidad_texto} unidades={unidades} /></td>
                    <td className="px-3 py-1.5"><Chip tono={tonoEstado(r.estado)}>{r.estado ?? "por confirmar"}</Chip></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Seccion>
    </>
  );
}
