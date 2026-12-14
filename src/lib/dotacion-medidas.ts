// Sin dependencias de servidor: lo usan también los componentes del navegador (el importador de tablas).

/**
 * Dotación: plazas, personas y movimientos por unidad y cargo, leídos de tablas (Excel o CSV) con un mapeo
 * de columnas que decide el consultor. Las medidas son conceptos genéricos de gestión de personas; las
 * etiquetas de abajo solo sirven para sugerir el mapeo (el consultor confirma y lo guarda como plantilla).
 */
/** flujo: se suma entre períodos (egresos del año = suma de los meses) · existencia: foto a una fecha (no se suma entre períodos) · tasa: no se suma. */
export type Medida = { clave: string; nombre: string; tipo: "flujo" | "existencia" | "tasa"; etiquetas: string[] };
export const MEDIDAS: Medida[] = [
  { clave: "plazas_autorizadas", nombre: "Plazas autorizadas", tipo: "existencia", etiquetas: ["plazas autorizadas", "autorizadas", "plantilla autorizada", "posiciones autorizadas", "cupos"] },
  { clave: "plazas_ocupadas", nombre: "Plazas ocupadas", tipo: "existencia", etiquetas: ["plazas ocupadas", "ocupadas", "ocupados", "posiciones ocupadas"] },
  { clave: "vacantes", nombre: "Vacantes", tipo: "existencia", etiquetas: ["vacantes", "plazas vacantes", "vacante"] },
  { clave: "dotacion", nombre: "Personas", tipo: "existencia", etiquetas: ["cantidad de empleados", "empleados", "trabajadores", "dotacion", "headcount", "personal activo", "nomina", "colaboradores", "personas"] },
  { clave: "egresos", nombre: "Egresos", tipo: "flujo", etiquetas: ["numero de egresos", "egresos", "egresados", "bajas", "retiros", "salidas", "renuncias"] },
  { clave: "ingresos", nombre: "Ingresos", tipo: "flujo", etiquetas: ["numero de ingresos", "ingresos", "altas", "contrataciones", "incorporaciones"] },
  { clave: "rotacion", nombre: "Rotación (tasa)", tipo: "tasa", etiquetas: ["rotacion de personal", "tasa de rotacion", "indice de rotacion", "rotacion"] },
];
export const MEDIDA = new Map(MEDIDAS.map((m) => [m.clave, m]));

export const DIMENSIONES = [
  { clave: "unidad", nombre: "Unidad (una columna por nivel)", etiquetas: ["vicepresidencia ejecutiva", "vicepresidencia", "vpe", "vp", "gerencia", "unidad organizativa", "unidad", "area", "departamento", "coordinacion", "direccion", "division", "dependencia", "ubicacion"] },
  { clave: "cargo", nombre: "Cargo", etiquetas: ["denominacion del cargo", "nombre del cargo", "cargo", "puesto", "posicion"] },
  { clave: "periodo", nombre: "Período", etiquetas: ["periodo", "mes", "fecha", "ano", "trimestre", "semana"] },
] as const;
export const CAMPOS_TABLA: { clave: string; nombre: string }[] = [
  { clave: "", nombre: "No importar" },
  ...DIMENSIONES.map((d) => ({ clave: d.clave, nombre: d.nombre })),
  ...MEDIDAS.map((m) => ({ clave: m.clave, nombre: m.nombre })),
];

export type ColumnaMapeo = { indice: number; encabezado: string; campo: string };
export type ConfigTabla = {
  hojas: string[];
  fila_encabezado: number | null;           // 1 = primera fila; null = la detecta en cada hoja
  columnas: ColumnaMapeo[];
  periodo: { origen: "columna" | "hoja" | "fijo" | "ninguno"; valor?: string };
  ignorar: string[];                         // filas cuyo primer texto empieza así (las de «total» guardan el total de control)
  rellenar: boolean;                         // celdas vacías de unidad y cargo heredan el valor de arriba (celdas combinadas)
};
export const IGNORAR_BASE = ["total", "subtotal", "promedio", "totales"];

export type ColumnaVista = { indice: number; encabezado: string; tipo: "numero" | "texto" | "vacia"; ejemplos: string[]; sugerido: string };
export type HojaVista = { nombre: string; oculta: boolean; filas: number; encabezado: number; titulo: string; columnas: ColumnaVista[]; firma: string };

export const formatoValor = (medida: string, v: number) =>
  MEDIDA.get(medida)?.tipo === "tasa" ? `${(v * 100).toLocaleString("es-VE", { maximumFractionDigits: 2 })} %` : v.toLocaleString("es-VE", { maximumFractionDigits: 2 });
