import Link from "next/link";
import { Aviso } from "@/components/Aviso";
import { Modal } from "@/components/Modal";
import { Chip, Seccion } from "@/components/ui";
import { proyectoPorCodigo, rolEnProyecto } from "@/lib/datos";
import { catalogosDe } from "@/lib/catalogos";
import { configEstructura, type NodoOrg } from "@/lib/organigrama";
import { ESTADOS_ESCENARIO, comparar, metricas, type Metricas } from "@/lib/escenarios";
import { cadena, cambiosDe, escenariosDe, estructuraActual, filasEscenario, fusionesDe, nodosDe, refsDe } from "@/lib/escenarios-datos";
import { crearEscenario } from "./actions";

type Columna = { id: string; codigo: string; nombre: string; estado: string | null; m: Metricas; cambios: Record<string, number> | null; registro: number };

export default async function Escenarios({ params, searchParams }: PageProps<"/p/[codigo]/escenarios">) {
  const { codigo } = await params;
  const sp = await searchParams;
  const p = await proyectoPorCodigo(codigo);
  const rol = await rolEnProyecto(p.id);
  const puedeCrear = rol !== "coordinacion";
  const [todos, actual, cats] = await Promise.all([escenariosDe(p.id), estructuraActual(p.id), catalogosDe(p.id, ["tipo_unidad"])]);
  const cfg = configEstructura(p.config as Record<string, unknown>);
  const catalogo = new Set((cats.tipo_unidad ?? []).filter((t) => t.activo).map((t) => t.clave));
  const visibles = todos.filter((e) => e.estado !== "descartado" || sp.descartados === "1");
  const [filas, cambios] = await Promise.all([Promise.all(visibles.map((e) => filasEscenario(e.id))), cambiosDe(todos.map((e) => e.id))]);
  const nodosActual: NodoOrg[] = actual.unidades.map((u) => ({ id: u.id, nombre: u.nombre, codigo: u.codigo, tipo: u.tipo, padre_id: u.padre_id, activa: u.activa, cargos: 0 }));
  const columnas: Columna[] = [
    { id: "actual", codigo: "Actual", nombre: "Estructura actual", estado: null, m: metricas(nodosActual, cfg, catalogo), cambios: null, registro: 0 },
    ...visibles.map((e, i) => {
      const difs = comparar(actual.refs, refsDe(filas[i]), fusionesDe(cambios.filter((c) => cadena(e.id, todos).includes(c.escenario_id))));
      const n = (t: string) => difs.filter((d) => d.tipo === t).length;
      return {
        id: e.id, codigo: e.codigo, nombre: e.nombre, estado: e.estado, m: metricas(nodosDe(filas[i], new Map()), cfg, catalogo),
        cambios: { nueva: n("nueva"), fusionada: n("fusionada"), eliminada: n("eliminada"), movida: n("movida"), renombrada: n("renombrada") + n("cambia_tipo") },
        registro: cambios.filter((c) => c.escenario_id === e.id).length,
      };
    }),
  ];
  const ref = columnas[0].m;
  const base = `/p/${p.codigo}`;
  const ruta = `${base}/escenarios`;
  // Semáforo contra el actual: menos es mejor en todas estas métricas (fuera de banda, profundidad, tipos sin catálogo).
  const semaforo = (v: number, actualV: number, esActual: boolean) => {
    if (esActual || v === actualV) return <span className="tabular">{v}</span>;
    const mejor = v < actualV;
    return (
      <span className={`inline-flex items-center gap-1 tabular font-semibold ${mejor ? "text-ok" : "text-bad"}`} title={mejor ? "Mejora frente al actual" : "Empeora frente al actual"}>
        {v} <span className="text-[11px] font-normal">{mejor ? "▼" : "▲"} {Math.abs(v - actualV)} {mejor ? "mejor" : "peor"}</span>
      </span>
    );
  };
  const filasTablero: { etiqueta: string; nota?: string; celda: (c: Columna, esActual: boolean) => React.ReactNode }[] = [
    { etiqueta: "Unidades", celda: (c) => <span className="tabular">{c.m.unidades}</span> },
    { etiqueta: "Niveles", nota: cfg.profundidad_max ? `máximo configurado ${cfg.profundidad_max}` : "de la cima a la unidad más baja", celda: (c, a) => semaforo(c.m.niveles, ref.niveles, a) },
    { etiqueta: `Tramo dentro de la banda ${cfg.tramo[0]}–${cfg.tramo[1]}`, nota: "unidades con dependientes", celda: (c) => <span className="tabular">{c.m.dentro} de {c.m.conTramo}</span> },
    { etiqueta: "Tramo fuera de la banda", nota: "por debajo + por encima", celda: (c, a) => <span className="flex flex-col">{semaforo(c.m.bajo + c.m.alto, ref.bajo + ref.alto, a)}<span className="text-[11px] text-muted">{c.m.bajo} debajo · {c.m.alto} encima</span></span> },
    { etiqueta: "Tramo más amplio", celda: (c) => c.m.tramoMax ? <span className="text-xs"><b className="tabular">{c.m.tramoMax.n}</b> · {c.m.tramoMax.nombre}</span> : "—" },
    { etiqueta: "Sin tipo o fuera del catálogo", nota: "denominaciones por revisar", celda: (c, a) => semaforo(c.m.sinTipo + c.m.fueraCatalogo, ref.sinTipo + ref.fueraCatalogo, a) },
    { etiqueta: "Cambios frente al actual", nota: "nuevas · fusionadas · eliminadas · movidas · renombradas", celda: (c) => c.cambios ? <span className="text-xs tabular">{c.cambios.nueva} · {c.cambios.fusionada} · {c.cambios.eliminada} · {c.cambios.movida} · {c.cambios.renombrada}</span> : <span className="text-muted">—</span> },
    { etiqueta: "Cambios registrados", celda: (c) => c.cambios ? <span className="tabular">{c.registro}</span> : <span className="text-muted">—</span> },
  ];

  return (
    <>
      <Aviso ok={sp.ok} error={sp.error} />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex max-w-3xl flex-col gap-1">
          <h2 className="font-display text-lg font-semibold">Escenarios de estructura</h2>
          <p className="text-sm text-muted">
            Cada escenario es una copia de la estructura actual (o de otro escenario) que se edita sin tocar la original: renombrar, mover, crear, fusionar o eliminar unidades,
            cada cambio con su motivo. Se compara contra el actual y entre escenarios; al congelarlo ya no admite cambios.
          </p>
        </div>
        {puedeCrear && actual.unidades.length > 0 && (
          <Modal boton="Nuevo escenario" titulo="Nuevo escenario" ancho="sm">
            <form action={crearEscenario} className="flex flex-col gap-3 text-sm">
              <input type="hidden" name="ruta" value={ruta} />
              <input type="hidden" name="base_ruta" value={ruta} />
              <input type="hidden" name="proyecto_id" value={p.id} />
              <label className="flex flex-col gap-1 text-xs text-muted">Nombre<input name="nombre" required minLength={2} maxLength={120} className="input" placeholder="Modelo por líneas de negocio" /></label>
              <label className="flex flex-col gap-1 text-xs text-muted">Parte de
                <select name="base_id" className="input" defaultValue="">
                  <option value="">La estructura actual ({actual.unidades.length} unidades)</option>
                  {todos.filter((e) => e.estado !== "descartado").map((e) => <option key={e.id} value={e.id}>{e.codigo} · {e.nombre}</option>)}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-xs text-muted">Idea del escenario (opcional)<textarea name="descripcion" rows={3} maxLength={2000} className="input" placeholder="Qué busca: menos niveles, fábrica de software bajo Tecnología…" /></label>
              <button className="btn self-start">Crear copia y editar</button>
            </form>
          </Modal>
        )}
      </div>

      {!actual.unidades.length ? (
        <div className="card p-5 text-sm text-muted">Primero carga la estructura actual en <Link href={`${base}/unidades`} className="text-accent">Unidades</Link>: los escenarios parten de ella.</div>
      ) : !visibles.length ? (
        <div className="card p-5 text-sm text-muted">Todavía no hay escenarios. Crea el primero con «Nuevo escenario»: nace como copia exacta de la estructura actual.</div>
      ) : null}

      <Seccion titulo="Tablero por escenario" accion={todos.some((e) => e.estado === "descartado") ? <Link href={sp.descartados === "1" ? ruta : `${ruta}?descartados=1`} className="text-sm text-accent">{sp.descartados === "1" ? "Ocultar descartados" : "Ver descartados"}</Link> : undefined}>
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[560px] text-sm">
            <thead>
              <tr className="border-b border-line align-bottom">
                <th className="w-64 px-4 py-3 text-left text-xs font-medium text-muted">Métrica</th>
                {columnas.map((c) => (
                  <th key={c.id} className="px-3 py-3 text-left font-normal">
                    {c.id === "actual" ? <span className="font-semibold">Actual</span> : (
                      <Link href={`${ruta}/${c.id}`} className="flex flex-col gap-1 hover:text-accent">
                        <span className="font-mono text-xs text-accent">{c.codigo}</span>
                        <span className="font-semibold">{c.nombre}</span>
                        {c.estado && <span className="self-start"><Chip tono={ESTADOS_ESCENARIO[c.estado].tono}>{ESTADOS_ESCENARIO[c.estado].label}</Chip></span>}
                      </Link>
                    )}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {filasTablero.map((f) => (
                <tr key={f.etiqueta}>
                  <td className="px-4 py-2"><span className="block">{f.etiqueta}</span>{f.nota && <span className="text-[11px] text-muted">{f.nota}</span>}</td>
                  {columnas.map((c, i) => <td key={c.id} className="px-3 py-2">{f.celda(c, i === 0)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-muted">Verde ▼ = mejora frente al actual; rojo ▲ = empeora. Los criterios (banda de tramo, profundidad máxima, staff) se ajustan en el <Link href={`${base}/organigrama`} className="text-accent">Organigrama</Link>.</p>
      </Seccion>
    </>
  );
}
