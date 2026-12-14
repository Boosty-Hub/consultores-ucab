// Campos de una tabla de procesos (inventario, mapa en Excel…). Sin código de servidor: lo usa también el importador en el navegador.

export const CAMPOS_PROCESO = [
  { clave: "macro", nombre: "Macroproceso (nivel 0)" },
  { clave: "proceso", nombre: "Proceso (nivel 1)" },
  { clave: "subproceso", nombre: "Subproceso (nivel 2)" },
  { clave: "tipo", nombre: "Tipo o categoría" },
  { clave: "dueno", nombre: "Dueño o responsable" },
  { clave: "ejecutor", nombre: "Unidad que ejecuta" },
  { clave: "descripcion", nombre: "Descripción" },
] as const;
export type CampoProceso = (typeof CAMPOS_PROCESO)[number]["clave"];

export type ConfigProcesos = {
  hoja: string;
  fila_encabezado: number | null;
  columnas: { indice: number; encabezado: string; campo: CampoProceso | "" }[];
  rellenar: boolean; // celdas combinadas o vacías de macroproceso y proceso heredan el valor de arriba
};

export type HojaProcesos = { nombre: string; oculta: boolean; filaEncabezado: number; filas: number; columnas: { indice: number; encabezado: string; muestra: string[]; sugerido: CampoProceso | "" }[] };

export type VistaProcesos = {
  niveles: [number, number, number];
  control: (number | null)[]; // lo que declara el propio archivo («19 macroprocesos»)
  repetidos: number;
  saltadas: number;
  duenos: { reconocidos: number; sinReconocer: { texto: string; veces: number }[] };
  muestra: { ruta: string; tipo: string | null; dueno: string | null; unidad: string | null }[];
};

export const ESTADOS_ASIGNACION = { propuesta: "Propuesta", confirmada: "Confirmada", descartada: "Descartada" } as const;
export const ORIGENES_ASIGNACION = { fuente: "la fuente", cruce: "cruce con las descripciones de cargo", ia: "IA", manual: "el equipo" } as const;

export const ROLES_COMITE = { preside: "Preside", secretaria: "Secretaría", miembro: "Miembro", suplente: "Suplente", invitado: "Invitado" } as const;
export const ESTADOS_COMITE = { activo: "Activo", nuevo: "Nuevo", suprimido: "Suprimido", propuesto: "Propuesto" } as const;
