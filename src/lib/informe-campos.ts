// Sin dependencias de servidor: lo usan también los componentes del navegador.

/**
 * Constructor del informe: un entregable tiene secciones (las define el proyecto en su catálogo «seccion_informe»)
 * y cada sección, bloques. Un bloque es texto (con los hallazgos que lo respaldan), un hallazgo validado con su cita,
 * un dato vivo de un módulo o una nota interna (nunca sale al cliente). Al congelar una versión, los datos vivos
 * se resuelven y quedan fijos.
 */
export type TipoBloque = "texto" | "hallazgo" | "dato" | "nota_interna";
export const TIPOS_BLOQUE: Record<TipoBloque, string> = { texto: "Texto", hallazgo: "Hallazgo con su cita", dato: "Dato de un módulo", nota_interna: "Nota interna" };

export const ESTADOS_ENTREGABLE = {
  borrador: { label: "Borrador", tono: "muted" },
  revision_interna: { label: "Revisión interna", tono: "warn" },
  validado: { label: "Validado", tono: "ok" },
  publicado: { label: "Publicado", tono: "info" },
} as const;
export const ESTADOS_SECCION = { borrador: { label: "Borrador", tono: "muted" }, revision: { label: "En revisión", tono: "warn" }, validado: { label: "Validada", tono: "ok" } } as const;
export type EstadoEntregable = keyof typeof ESTADOS_ENTREGABLE;
export type EstadoSeccion = keyof typeof ESTADOS_SECCION;

/** Datos vivos que un bloque puede mostrar. «parametro» dice qué hay que elegir además de la vista. */
export type Parametro = "ninguno" | "fuente_demanda" | "fuente_carga" | "fuente_cartera" | "alerta" | "escenario";
export const VISTAS: { clave: string; nombre: string; modulo: string; parametro: Parametro }[] = [
  { clave: "unidades_por_tipo", nombre: "Unidades por tipo", modulo: "Unidades", parametro: "ninguno" },
  { clave: "organigrama", nombre: "Organigrama", modulo: "Organigrama", parametro: "escenario" },
  { clave: "procesos_resumen", nombre: "Mapa de procesos: niveles, dueños y ejecutores", modulo: "Procesos", parametro: "ninguno" },
  { clave: "comites", nombre: "Comités por estado", modulo: "Gobierno", parametro: "ninguno" },
  { clave: "indicadores_resumen", nombre: "Indicadores: completitud por nivel", modulo: "Indicadores", parametro: "ninguno" },
  { clave: "indicadores_comparados", nombre: "Indicadores declarados frente a calculados", modulo: "Indicadores", parametro: "ninguno" },
  { clave: "cartera", nombre: "Cartera de proyectos por fuente", modulo: "Cartera", parametro: "ninguno" },
  { clave: "demanda_estado", nombre: "Demanda por estado", modulo: "Cartera", parametro: "fuente_demanda" },
  { clave: "demanda_unidad", nombre: "Demanda por unidad", modulo: "Cartera", parametro: "fuente_demanda" },
  { clave: "normativa_resumen", nombre: "Normativa: tipo, antigüedad y duplicados", modulo: "Normativa", parametro: "ninguno" },
  { clave: "capacidad", nombre: "Estudio de carga: horas frente a personas", modulo: "Capacidad", parametro: "fuente_carga" },
  { clave: "alerta", nombre: "Una alerta de cruce", modulo: "Alertas", parametro: "alerta" },
];
export const VISTA = new Map(VISTAS.map((v) => [v.clave, v]));

/** Tabla resuelta de un dato vivo (lo que se muestra y lo que se congela). */
/** `dotacion`: índices de las columnas que cuentan personas (la guardia de publicación les aplica el umbral). */
export type TablaDato = { titulo: string; columnas: string[]; filas: (string | number)[][]; nota?: string; dotacion?: number[]; dibujo?: Dibujo };
/**
 * Organigrama fijo de un bloque «dato»: el SVG (pantalla, portal y Word) y sus piezas en coordenadas del plano
 * (el PDF lo dibuja con texto real). Se congela con la versión como el resto de la tabla.
 */
export type Dibujo = {
  svg: string; w: number; h: number; trazos: string;
  cajas: { x: number; y: number; color: string; tipo: string; lineas: string[]; hijos: number; abierta: boolean; marca?: { etiqueta: string; color: string; texto?: string } }[];
  leyenda: { nombre: string; color: string }[];
};
/** El SVG lo arma el servidor con el texto escapado; antes de pintarlo se descarta cualquier cosa ejecutable. */
export const svgSeguro = (svg: string) => (/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/.test(svg) && !/<script|<foreignObject|\son\w+\s*=|javascript:|href=/i.test(svg) ? svg : null);

/** Contenido resuelto de un entregable (vista previa y versión congelada usan la misma forma). */
/** `fuente` es la referencia interna (código y minuto); `cliente` es la atribución que ve el cliente, según la regla del proyecto. */
export type CitaR = { fuente: string; texto: string; cliente?: string };
/** `id`: id estable del bloque (desde el 15-dic-2026): ancla las notas del comité y permite calcular diferencias entre versiones. */
export type BloqueR = (
  | { tipo: "texto"; md: string; hallazgos: { codigo: string; titulo: string }[] }
  | { tipo: "hallazgo"; codigo: string; titulo: string; enunciado: string; dimension: string; citas: CitaR[]; sensible: boolean }
  | { tipo: "dato"; tabla: TablaDato }
  | { tipo: "nota_interna"; md: string }
) & { id?: string };
export type SeccionR = { codigo: string; titulo: string; proposito: string | null; estado: EstadoSeccion; bloques: BloqueR[] };
export type EntregableR = { codigo: string; titulo: string; proyecto: string; cliente: string | null; secciones: SeccionR[] };
