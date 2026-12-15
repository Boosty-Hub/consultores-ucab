// Tablero de escenarios (actual + cada escenario): se arma en el servidor y lo dibuja <TableroEscenarios>.
import { catalogosDe } from "@/lib/catalogos";
import { configEstructura, type ConfigEstructura, type NodoOrg } from "@/lib/organigrama";
import { comparar, metricas, type Metricas } from "@/lib/escenarios";
import { cadena, cambiosDe, escenariosDe, estructuraActual, filasEscenario, fusionesDe, nodosDe, refsDe, type Escenario } from "@/lib/escenarios-datos";

export type ColumnaTablero = { id: string; codigo: string; nombre: string; estado: string | null; m: Metricas; cambios: Record<string, number> | null; registro: number };
export type DatosTablero = { columnas: ColumnaTablero[]; cfg: ConfigEstructura };

export async function tableroEscenarios(p: { id: string; config: unknown }, o: { incluir?: (e: Escenario) => boolean; ids?: string[] } = {}) {
  const [todos, actual, cats] = await Promise.all([escenariosDe(p.id), estructuraActual(p.id), catalogosDe(p.id, ["tipo_unidad"])]);
  const cfg = configEstructura(p.config as Record<string, unknown>);
  const catalogo = new Set((cats.tipo_unidad ?? []).filter((t) => t.activo).map((t) => t.clave));
  const visibles = o.ids?.length ? o.ids.map((id) => todos.find((e) => e.id === id)).filter((e): e is Escenario => !!e) : todos.filter((e) => !e.rama).filter(o.incluir ?? ((e) => e.estado !== "descartado"));
  const [filas, cambios] = await Promise.all([Promise.all(visibles.map((e) => filasEscenario(e.id))), cambiosDe(todos.map((e) => e.id))]);
  const nodosActual: NodoOrg[] = actual.unidades.map((u) => ({ id: u.id, nombre: u.nombre, codigo: u.codigo, tipo: u.tipo, padre_id: u.padre_id, activa: u.activa, cargos: 0 }));
  const columnas: ColumnaTablero[] = [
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
  return { datos: { columnas, cfg } as DatosTablero, todos, actual };
}
