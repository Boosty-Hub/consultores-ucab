// Sin dependencias de servidor: lo usan también los componentes del navegador (el importador).

/**
 * Registros de gestión: indicadores, cartera de proyectos, demanda, normativa del cliente, estudios de carga,
 * referentes y condicionantes. Todos se importan igual (tabla con mapeo de columnas o lista pegada) y se guardan
 * en `gestion.registro`. Aquí se define, para cada entidad, qué campos tiene y a qué columna va cada uno.
 * Las expresiones `patron` solo sugieren el mapeo a partir del encabezado: el consultor decide y lo guarda como plantilla.
 */
export type Entidad = "indicador" | "cartera" | "demanda" | "norma" | "carga" | "referente" | "condicionante";

/**
 * texto · numero · fecha · anio: un valor por celda.
 * unidad: una unidad (si varias columnas son unidad, una por nivel, vale la más específica que se reconozca).
 * unidades: varias unidades en una celda (separadas por saltos de línea, «;», viñetas o « - »), con un rol.
 * proceso: un elemento del mapa de procesos que manda.
 * por_columna: cada columna marcada así es una cantidad y su encabezado es el estado (tablas dinámicas «unidad × estatus»).
 */
export type TipoCampo = "texto" | "numero" | "fecha" | "anio" | "unidad" | "unidades" | "proceso" | "por_columna";
export type Campo = { clave: string; nombre: string; tipo: TipoCampo; destino: string; rol?: string; patron?: string; ayuda?: string };
export type DefEntidad = {
  clave: Entidad; nombre: string; singular: string; ruta: string; bandeja: string;
  campos: Campo[];
  lista: string[];          // orden de los campos al pegar una lista «a | b | c»
  ejemplo: string;
  obligatorios?: string[];  // por defecto (el proyecto los puede cambiar donde aplique)
  parametros?: { clave: string; nombre: string; defecto?: number }[];
};

const C = (clave: string, nombre: string, tipo: TipoCampo, destino: string, patron?: string, extra: Partial<Campo> = {}): Campo => ({ clave, nombre, tipo, destino, patron, ...extra });

export const ENTIDADES: Record<Entidad, DefEntidad> = {
  indicador: {
    clave: "indicador", nombre: "Indicadores", singular: "indicador", ruta: "indicadores", bandeja: "Indicadores",
    campos: [
      C("codigo", "Código o número", "texto", "codigo", "^(codigo|cod|n|no|nro|numero|id)$"),
      C("nombre", "Indicador", "texto", "nombre", "indicador|kpi|nombre|descripcion del indicador"),
      C("nivel", "Nivel (estratégico, táctico, operativo)", "texto", "nivel", "^nivel|tipo de indicador"),
      C("perspectiva", "Perspectiva o línea", "texto", "datos.perspectiva", "perspectiva|linea"),
      C("objetivo", "Objetivo", "texto", "datos.objetivo", "objetivo"),
      C("unidad", "Unidad responsable", "unidad", "unidad", "unidad|area|gerencia|vicepresidencia|direccion"),
      C("responsable", "Responsable (cargo)", "texto", "datos.responsable", "responsable"),
      C("proceso", "Proceso", "proceso", "proceso", "proceso"),
      C("formula", "Fórmula", "texto", "datos.formula", "formula|calculo|forma de medir"),
      C("meta", "Meta", "texto", "datos.meta", "^meta|valor esperado|objetivo numerico"),
      C("valor", "Valor (resultado)", "numero", "valor", "valor|resultado|acumulado|real|logro"),
      C("frecuencia", "Frecuencia", "texto", "datos.frecuencia", "frecuencia|periodicidad"),
      C("periodo", "Período", "texto", "datos.periodo", "periodo|ano|corte"),
    ],
    lista: ["nivel", "perspectiva", "objetivo", "codigo", "nombre", "valor", "frecuencia", "unidad", "formula", "meta"],
    ejemplo: "Estratégico | Financiera | Uso eficiente de los recursos | F1 | Ingresos totales | 116.128 | Mensual | Vicepresidencia de Finanzas | Ingresos del período | 120.000",
    obligatorios: ["unidad", "formula", "meta", "frecuencia"],
  },
  cartera: {
    clave: "cartera", nombre: "Cartera de proyectos", singular: "proyecto", ruta: "cartera", bandeja: "Cartera de proyectos",
    campos: [
      C("codigo", "Código", "texto", "codigo", "^cod|codigo"),
      C("nombre", "Proyecto", "texto", "nombre", "^proyecto|nombre|iniciativa|titulo"),
      C("estado", "Estado", "texto", "estado", "^(estado|estatus|status|fase)\\b"),
      C("anio", "Horizonte (año)", "anio", "anio", "horizonte|^ano$|vigencia"),
      C("inicio", "Fecha de inicio", "fecha", "fecha", "inicio"),
      C("fin", "Fecha de fin", "fecha", "fecha_fin", "fin|cierre|culminacion"),
      C("unidad", "Unidad solicitante o dueña", "unidad", "unidad", "^vp$|^vpe$|gerencia|solicitante|sponsor|patrocin|duen|^unidad|^area$"),
      C("solicitan", "Unidades solicitantes (varias por celda)", "unidades", "unidades", "funcional|solicitan", { rol: "solicita" }),
      C("ejecutan", "Unidades que ejecutan (varias por celda)", "unidades", "unidades", "resolut|ejecut", { rol: "ejecuta" }),
      C("participan", "Unidades involucradas (varias por celda)", "unidades", "unidades", "involucr|particip|apoy", { rol: "participa" }),
      C("cantidad", "Cantidad de proyectos (si la fila resume varios)", "numero", "cantidad", "nro de proyectos|numero de proyectos|cantidad|^total$"),
      C("descripcion", "Descripción", "texto", "datos.descripcion", "descrip|alcance|objetivo"),
      C("por_estado", "Cantidad por estado (el encabezado es el estado)", "por_columna", "estado"),
    ],
    lista: ["codigo", "nombre", "estado", "anio", "unidad", "ejecutan", "participan", "cantidad"],
    ejemplo: "PRO-001 | Nuevo núcleo de pagos | En ejecución | 2026 | Vicepresidencia de Productos | Gerencia de Sistemas; Gerencia de Arquitectura | Gerencia de Riesgo | 1",
  },
  demanda: {
    clave: "demanda", nombre: "Demanda (requerimientos)", singular: "requerimiento", ruta: "cartera", bandeja: "Demanda",
    campos: [
      C("codigo", "Código o ticket", "texto", "codigo", "^cod|ticket|^id$|numero"),
      C("nombre", "Requerimiento", "texto", "nombre", "requerimiento|titulo|asunto|descripcion"),
      C("estado", "Estado", "texto", "estado", "^(estado|estatus|status)\\b"),
      C("fecha", "Fecha", "fecha", "fecha", "fecha"),
      C("unidad", "Unidad solicitante", "unidad", "unidad", "solicit|^vpe|^vp|gerencia"),
      C("resuelve", "Unidad que resuelve", "unidades", "unidades", "resolut|atiende|resuelve|asignad[oa] a", { rol: "resuelve" }),
      C("proceso", "Proceso o subproceso", "proceso", "proceso", "proceso"),
      C("cantidad", "Cantidad (si la fila resume varios)", "numero", "cantidad", "^cantidad|^total$|^totales$|nro"),
      C("por_estado", "Cantidad por estado (el encabezado es el estado)", "por_columna", "estado"),
    ],
    lista: ["nombre", "estado", "unidad", "resuelve", "proceso", "cantidad"],
    ejemplo: "Ajuste del reporte de cierre | Cerrado | Gerencia de Contabilidad | Gerencia de Desarrollos | Cierre mensual y anual | 1",
  },
  norma: {
    clave: "norma", nombre: "Normativa del cliente", singular: "norma", ruta: "normativa", bandeja: "Normativa",
    campos: [
      C("codigo", "Código", "texto", "codigo", "codigo|^cod"),
      C("nombre", "Nombre del documento", "texto", "nombre", "nombre|titulo|documento|denominacion"),
      C("tipo", "Tipo (manual, política, procedimiento…)", "texto", "tipo", "tipo"),
      C("unidad", "Unidad dueña", "unidad", "unidad", "due|responsable|unidad|area|gerencia|vicepresidencia"),
      C("fecha", "Fecha de publicación o vigencia", "fecha", "fecha", "fecha|publicac|vigencia|emision|aprobacion"),
      C("proceso", "Proceso", "proceso", "proceso", "proceso"),
      C("estado", "Estado", "texto", "estado", "estado|estatus"),
      C("version", "Versión", "texto", "datos.version", "version"),
    ],
    lista: ["codigo", "nombre", "tipo", "unidad", "fecha"],
    ejemplo: "POL-ADM-001 | Política de compras | Política | Vicepresidencia de Administración | 2023-05-10",
  },
  carga: {
    clave: "carga", nombre: "Estudios de carga", singular: "cargo estudiado", ruta: "capacidad", bandeja: "Estudios de carga",
    campos: [
      C("unidad", "Unidad", "unidad", "unidad", "unidad|area|gerencia|coordinacion"),
      C("cargo", "Cargo", "texto", "nombre", "cargo|puesto|posicion"),
      C("horas", "Horas de trabajo al mes", "numero", "valor", "horas|tiempo de ejecucion|carga"),
      C("actuales", "Personas actuales", "numero", "cantidad", "actual|existente|ocupad|dotacion"),
      C("adicionales", "Personas adicionales recomendadas", "numero", "datos.adicionales", "adicional|recomend|requerid"),
      C("nota", "Nota", "texto", "datos.nota", "nota|observ|comentario"),
    ],
    lista: ["unidad", "cargo", "horas", "actuales", "adicionales", "nota"],
    ejemplo: "Gerencia de Almacenamiento | Especialista de Base de Datos | 1.170 | 4 | 3",
    parametros: [{ clave: "horas_mes", nombre: "Horas efectivas por persona al mes" }],
  },
  referente: {
    clave: "referente", nombre: "Referentes", singular: "dato de referente", ruta: "referentes", bandeja: "Referentes",
    campos: [
      C("organizacion", "Organización", "texto", "nombre", "organizacion|empresa|referente|entidad"),
      C("sector", "Sector o tipo", "texto", "tipo", "sector|tipo|industria"),
      C("pais", "País", "texto", "datos.pais", "pais"),
      C("dato", "Dato o práctica", "texto", "datos.dato", "dato|aspecto|practica|variable|hallazgo"),
      C("valor", "Valor", "texto", "valor_texto", "valor|cifra"),
      C("fuente", "Fuente (documento o enlace)", "texto", "datos.fuente", "fuente|url|enlace|referencia"),
      C("estado", "Verificación (verificado, por verificar, descartado)", "texto", "estado", "verific|estado"),
    ],
    lista: ["organizacion", "sector", "pais", "dato", "valor", "fuente", "estado"],
    ejemplo: "Procesadora regional | Medios de pago | Colombia | Unidad de datos reporta a la presidencia | — | Informe anual 2025 | por verificar",
  },
  condicionante: {
    clave: "condicionante", nombre: "Condicionantes normativos", singular: "condicionante", ruta: "referentes", bandeja: "Condicionantes",
    campos: [
      C("texto", "Condicionante", "texto", "nombre", "condicion|requisito|obligacion|texto"),
      C("tipo", "Tipo (ley, norma del regulador, contrato…)", "texto", "tipo", "tipo"),
      C("fuente", "Base (norma, artículo)", "texto", "datos.fuente", "fuente|norma|articulo|base"),
      C("unidad", "Unidad a la que obliga", "unidad", "unidad", "unidad|area"),
      C("estado", "Aplica (sí, no, por confirmar)", "texto", "estado", "aplica|estado"),
    ],
    lista: ["texto", "tipo", "fuente", "unidad", "estado"],
    ejemplo: "La unidad de cumplimiento reporta directamente a la junta directiva | Norma del regulador | Resolución 083.18, art. 12 | Oficialía de Cumplimiento | aplica",
  },
};
export const ES_ENTIDAD = (x: string): x is Entidad => x in ENTIDADES;

export type ColumnaR = { indice: number; encabezado: string; campo: string };
export type ConfigRegistros = {
  hoja: string;
  fila_encabezado: number | null;
  columnas: ColumnaR[];
  fijos: Record<string, string>; // valor fijo para un campo en todas las filas (p. ej. horizonte 2027)
  rellenar: boolean;             // celdas vacías de texto y unidad heredan el valor de arriba
  subtotales: boolean;           // hay filas que resumen a las de abajo: se guardan como control, no como datos
};

export type HojaR = { nombre: string; oculta: boolean; filaEncabezado: number; filas: number; columnas: { indice: number; encabezado: string; muestra: string[]; sugerido: string }[] };

export type VistaR = {
  registros: number; cantidad: number; saltadas: number; subtotales: number;
  control: number | null;                       // total que declara el archivo (fila «total»)
  unidades: { reconocidas: number; sinReconocer: { texto: string; veces: number }[] };
  procesos: { reconocidos: number; sinReconocer: number };
  muestra: { fila: number | null; nombre: string; codigo: string | null; estado: string | null; cantidad: number; unidad: string | null; detalle: string }[];
  errores: { fila: number | null; campo: string; valor: string }[];
};

export const ESTADOS_REFERENTE = ["verificado", "por verificar", "descartado"] as const;
export const UNIDADES_SEPARADOR = /\r?\n|;|•|\*|\s+-\s*(?=\p{Lu})|\s*-(?=\p{Lu})/u;
