// Organigrama como dato vivo del informe: estructura actual o un escenario, con sus cambios marcados.
import { catalogosDe } from "@/lib/catalogos";
import { MARCAS, comparar, marcasDe, type Diferencia } from "@/lib/escenarios";
import { cadena, cambiosDe, cargosPorUnidad, escenariosDe, estructuraActual, filasEscenario, fusionesDe, nodosDe, refsDe } from "@/lib/escenarios-datos";
import type { TablaDato } from "@/lib/informe-campos";
import { COLORES_CLAROS, apilarSugerido, armar, colorTipo, configEstructura, hijosDe, indicadores, niveles, svgCompleto, type MarcaCaja, type NodoOrg } from "@/lib/organigrama";

const ETIQUETAS: Record<Diferencia["tipo"], string> = {
  nueva: "Unidades nuevas", fusionada: "Fusionadas", eliminada: "Eliminadas", movida: "Movidas", renombrada: "Renombradas", cambia_tipo: "Cambian de tipo",
};

/**
 * Se dibujan los tres primeros niveles más el camino hasta cada unidad que cambia; los dependientes se apilan desde
 * el nivel que deja a lo sumo seis cajas por fila, para que quepa a lo ancho de una página.
 */
export async function organigramaInforme(pid: string, config: Record<string, unknown>, escenario: string, titulo: string): Promise<TablaDato> {
  const cfg = configEstructura(config);
  const [cats, cargos, actual] = await Promise.all([catalogosDe(pid, ["tipo_unidad"]), cargosPorUnidad(pid), estructuraActual(pid)]);
  const tipos = (cats.tipo_unidad ?? []).filter((t) => t.activo);
  const nombreTipo = new Map(tipos.map((t) => [t.clave, t.nombre]));
  let nodos: NodoOrg[], marcas: Record<string, MarcaCaja> = {}, nombre = "Estructura actual", difs: Diferencia[] = [];
  if (escenario === "actual") {
    nodos = actual.unidades.map((u) => ({ id: u.id, nombre: u.nombre, codigo: u.codigo, tipo: u.tipo, padre_id: u.padre_id, activa: u.activa, cargos: cargos.get(u.id) ?? 0 }));
  } else {
    const todos = await escenariosDe(pid);
    const e = todos.find((x) => x.id === escenario);
    if (!e) return { titulo, columnas: [], filas: [], nota: "El escenario ya no existe." };
    const [filas, cambios] = await Promise.all([filasEscenario(e.id), cambiosDe(cadena(e.id, todos))]);
    const B = refsDe(filas);
    difs = comparar(actual.refs, B, fusionesDe(cambios));
    marcas = marcasDe(difs, B);
    nodos = nodosDe(filas, cargos);
    nombre = `${e.codigo} · ${e.nombre}`;
  }
  const activos = nodos.filter((n) => n.activa);
  if (!activos.length) return { titulo: `${titulo} · ${nombre}`, columnas: [], filas: [], nota: "No hay unidades cargadas." };
  const porId = new Map(activos.map((n) => [n.id, n]));
  const nivel = niveles(hijosDe(activos));
  const abiertas = new Set([...nivel].filter(([, d]) => d < 2).map(([id]) => id));
  for (const id of Object.keys(marcas)) for (let c = porId.get(id), k = 0; c?.padre_id && k < 40; c = porId.get(c.padre_id), k++) abiertas.add(c.padre_id);
  const plano = armar(activos, { raiz: null, abiertas, apilar: apilarSugerido(activos, 6) });
  const ind = indicadores(activos, cfg);
  const claves = tipos.map((t) => t.clave);
  const color = colorTipo(claves, COLORES_CLAROS);
  const svg = svgCompleto(plano, { colores: COLORES_CLAROS, tipos: claves, nombreTipo, ind, cfg, marcas, titulo: nombre, pie: "Consultores UCAB" })
    .replace(/ data-(id|plegar)="[^"]*"/g, "").replace(/ style="cursor:pointer"/g, "").replace(/<title>[^<]*<\/title>/g, "");
  const usados = claves.filter((t) => plano.cajas.some((b) => b.n.tipo === t));
  const filasT: (string | number)[][] = [
    ["Unidades activas", activos.length],
    [ind.cumbre && porId.get(ind.cumbre) ? `Niveles de la rama más profunda bajo ${porId.get(ind.cumbre)!.nombre}` : "Niveles de la rama más profunda", ind.maxNiveles],
    [`Unidades con tramo fuera de la banda ${cfg.tramo[0]}–${cfg.tramo[1]}`, ind.bajo.length + ind.alto.length],
  ];
  if (escenario !== "actual") for (const [k, l] of Object.entries(ETIQUETAS)) {
    const n = difs.filter((d) => d.tipo === k).length;
    if (n) filasT.push([`${l} frente a la estructura actual`, n]);
  }
  const visibles = plano.cajas.length;
  return {
    titulo: `${titulo} · ${nombre}`, columnas: ["Indicador", "Valor"], filas: filasT,
    nota: `Se muestran ${visibles} de ${activos.length} unidades: los tres primeros niveles${Object.keys(marcas).length ? " y el camino hasta cada unidad que cambia" : ""}. El organigrama completo está en la plataforma.`,
    dibujo: {
      svg, w: plano.w, h: plano.h, trazos: plano.trazos.join(""),
      cajas: plano.cajas.map((b) => ({
        x: b.x, y: b.y, color: color(b.n.tipo), tipo: (b.n.tipo && nombreTipo.get(b.n.tipo)) || b.n.tipo || "Sin tipo", lineas: b.lineas, hijos: b.hijos, abierta: b.abierta,
        ...(marcas[b.n.id] ? { marca: { etiqueta: marcas[b.n.id].etiqueta, color: marcas[b.n.id].color, texto: marcas[b.n.id].texto } } : {}),
      })),
      leyenda: [...usados.map((t) => ({ nombre: nombreTipo.get(t) ?? t, color: color(t) })), ...Object.values(MARCAS).filter((mc) => Object.values(marcas).some((x) => x.color === mc.color)).map((mc) => ({ nombre: mc.etiqueta, color: mc.color }))],
    },
  };
}
