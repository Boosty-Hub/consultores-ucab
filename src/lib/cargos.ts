import { createHash } from "node:crypto";
import { normalizar } from "@/lib/unidades";

/**
 * Lectura genérica de descripciones de cargo. El documento se parte por etiquetas («Funciones:», «Reporta a:»…)
 * que define cada proyecto en su plantilla; nada aquí conoce a un cliente. Las secciones que no tienen campo
 * asignado se guardan aparte para no perder información.
 */
export const CAMPOS_CARGO: { campo: string; label: string; tipo: "linea" | "texto" | "lista"; etiquetas: string[] }[] = [
  { campo: "titulo", label: "Título del cargo", tipo: "linea", etiquetas: ["Título del cargo", "Nombre del cargo", "Denominación del cargo"] },
  { campo: "ubicacion", label: "Unidad (ruta)", tipo: "linea", etiquetas: ["VPE / VP / Gerencia", "VPE / VP", "Vicepresidencia", "Gerencia", "Unidad", "Ubicación", "Unidad organizativa", "Área"] },
  { campo: "coordinacion", label: "Coordinación", tipo: "linea", etiquetas: ["Coordinación"] },
  { campo: "reporta_a", label: "Reporta a", tipo: "linea", etiquetas: ["Reporta a", "Supervisor inmediato", "Jefe inmediato"] },
  { campo: "supervisa", label: "Supervisa a", tipo: "texto", etiquetas: ["Reportes", "Supervisa a", "Supervisión ejercida", "Personal a cargo"] },
  { campo: "proposito", label: "Propósito", tipo: "texto", etiquetas: ["Propósito general", "Propósito del cargo", "Misión del cargo", "Objetivo del cargo"] },
  { campo: "funciones", label: "Funciones", tipo: "lista", etiquetas: ["Funciones", "Funciones principales", "Actividades", "Responsabilidades"] },
  { campo: "comunes", label: "Responsabilidades comunes", tipo: "lista", etiquetas: ["Responsabilidades comunes", "Funciones comunes", "Resultados comunes"] },
  { campo: "resultados", label: "Resultados", tipo: "lista", etiquetas: ["Resultados", "Resultados esperados"] },
  { campo: "naturaleza", label: "Naturaleza y alcance", tipo: "texto", etiquetas: ["Naturaleza y alcance"] },
  { campo: "educacion", label: "Educación", tipo: "texto", etiquetas: ["Educación formal", "Educación", "Formación académica"] },
  { campo: "experiencia", label: "Experiencia", tipo: "texto", etiquetas: ["Experiencia"] },
  { campo: "conocimientos", label: "Conocimientos", tipo: "texto", etiquetas: ["Conocimientos"] },
  { campo: "idiomas", label: "Idiomas", tipo: "texto", etiquetas: ["Idiomas"] },
  { campo: "competencias", label: "Competencias", tipo: "texto", etiquetas: ["Competencias específicas", "Competencias"] },
];
export const IGNORAR_BASE = ["Descripción de cargo", "Página # de #"];

export type PlantillaCargo = { campos: { campo: string; etiquetas: string[] }[]; ignorar: string[] };
export const PLANTILLA_BASE: PlantillaCargo = { campos: CAMPOS_CARGO.map(({ campo, etiquetas }) => ({ campo, etiquetas })), ignorar: IGNORAR_BASE };

export type CargoLeido = {
  titulo: string | null; ubicacion: string | null; coordinacion: string | null; reporta_a: string | null; supervisa: string | null;
  proposito: string | null; funciones: string[]; comunes: string[]; resultados: string[]; naturaleza: string | null;
  perfil: Record<string, string>; otros: Record<string, string>; texto: string; huella: string;
};

const sinDigitos = (t: string) => normalizar(t).replace(/\d+/g, "#");
const vacio = (t: string | null | undefined) => !t || /^(n\s*\/?\s*a|no aplica|ninguno|-)$/i.test(t.trim());

/** Une líneas de un bloque en ítems: los numerados o con viñeta abren uno nuevo; el resto continúa el anterior. */
function aLista(lineas: string[]): string[] {
  const marca = /^\s*(?:\d{1,3}[.)-]|[•·▪\-*]|[a-z][.)])\s+/i;
  const conMarca = lineas.filter((l) => marca.test(l)).length;
  const out: string[] = [];
  for (const l of lineas) {
    const t = l.trim();
    if (!t) continue;
    if (marca.test(t) || !out.length || (!conMarca && /[.;]$/.test(out[out.length - 1]))) out.push(t.replace(marca, "").trim());
    else out[out.length - 1] += " " + t;
  }
  return out.filter((x) => x.length > 2);
}

export function leerDescripcion(textoBruto: string, plantilla: PlantillaCargo): CargoLeido {
  const ignorar = plantilla.ignorar.map(sinDigitos).filter(Boolean);
  const etiquetas = plantilla.campos.flatMap((c) => c.etiquetas.map((e) => ({ campo: c.campo, norm: normalizar(e) }))).filter((e) => e.norm.length >= 3);
  // Las líneas a ignorar con números («Página # de #») se quitan también cuando el PDF las pega a otro texto.
  const VOC: Record<string, string> = { a: "[aáà]", e: "[eéè]", i: "[iíì]", o: "[oóò]", u: "[uúüù]", n: "[nñ]" };
  const pegadas = plantilla.ignorar.filter((x) => x.includes("#")).map((x) => new RegExp(
    x.trim().split("").map((ch) => ch === "#" ? "\\d+" : /\s/.test(ch) ? "\\s+" : VOC[ch.toLowerCase()] ?? ch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join(""), "gi"));
  const crudas = textoBruto.replace(/\r/g, "").replace(/\uf0b7/g, "•").split("\n").map((l) => pegadas.reduce((t, re) => t.replace(re, " "), l).replace(/\s+$/g, ""))
    .filter((l) => { const n = sinDigitos(l); return n && !ignorar.some((x) => n === x || (x.length > 6 && n.startsWith(x) && n.length <= x.length + 4)); });
  // Un encabezado en mayúsculas partido en dos líneas («FUNCIONES COMO MIEMBRO DEL…» + «DE CUMPLIMIENTO:») se une.
  const mayus = (l: string) => /[A-ZÁÉÍÓÚÑ]{3}/.test(l) && l === l.toUpperCase();
  const lineas: string[] = [];
  for (let k = 0; k < crudas.length; k++) {
    const l = crudas[k], sig = crudas[k + 1];
    if (sig && mayus(l) && !l.includes(":") && l.trim().split(/\s+/).length >= 3 && mayus(sig) && /:\s*$/.test(sig)) { lineas.push(`${l.trim()} ${sig.trim()}`); k++; }
    else lineas.push(l);
  }

  // ¿La línea abre una sección? Compara el texto previo a «:» con las etiquetas (tolera una letra de menos al final).
  const abre = (l: string): { campo: string; resto: string } | null => {
    const i = l.indexOf(":");
    const cab = normalizar((i >= 0 ? l.slice(0, i) : l).replace(/(\p{L})[|º°¦](\p{L})/gu, "$1$2"));
    if (!cab || cab.split(" ").length > 9) return null;
    const resto = i >= 0 ? l.slice(i + 1).trim() : "";
    const hit = etiquetas.find((e) => e.norm === cab) ?? etiquetas.find((e) => e.norm.startsWith(cab) && cab.length >= Math.max(6, e.norm.length - 2));
    // Sin dos puntos solo vale como encabezado en mayúsculas («FUNCIONES»): una línea «Gerencia.» del cuerpo no abre sección.
    if (hit && (i >= 0 || (cab === hit.norm && mayus(l)))) return { campo: hit.campo, resto };
    // Encabezado en mayúsculas no previsto («PERFIL DEL CARGO:»): sección aparte.
    const crudo = (i >= 0 ? l.slice(0, i) : l).trim();
    if (i >= 0 && crudo.length >= 4 && crudo === crudo.toUpperCase() && /[A-ZÁÉÍÓÚÑ]/.test(crudo) && cab.split(" ").length <= 9) return { campo: `otro:${crudo}`, resto };
    return null;
  };

  const secciones = new Map<string, string[]>();
  let actual = "_inicio";
  for (const l of lineas) {
    const s = abre(l);
    if (s) {
      actual = secciones.has(s.campo) ? `${s.campo}#${secciones.size}` : s.campo;
      secciones.set(actual, s.resto ? [s.resto] : []);
    } else {
      if (!secciones.has(actual)) secciones.set(actual, []);
      secciones.get(actual)!.push(l);
    }
  }
  const de = (campo: string) => [...secciones.entries()].filter(([k]) => k === campo || k.startsWith(`${campo}#`)).flatMap(([, v]) => v);
  const linea = (campo: string, sep = " ") => {
    const partes = [...secciones.entries()].filter(([k]) => k === campo || k.startsWith(`${campo}#`)).map(([, v]) => v.map((x) => x.trim()).filter(Boolean).join(" ")).filter((v) => v && !vacio(v));
    const v = partes.join(sep).trim();
    return vacio(v) ? null : v.slice(0, 500);
  };
  const texto = (campo: string) => { const v = de(campo).map((x) => x.trim()).filter(Boolean).join("\n").trim(); return vacio(v) ? null : v; };

  const perfil: Record<string, string> = {};
  for (const k of ["educacion", "experiencia", "conocimientos", "idiomas", "competencias"]) { const v = texto(k); if (v) perfil[k] = v; }
  const otros: Record<string, string> = {};
  for (const [k, v] of secciones) {
    if (!k.startsWith("otro:")) continue;
    const t = v.join("\n").trim();
    if (t) otros[k.slice(5).replace(/#\d+$/, "")] = t;
  }
  const funciones = aLista(de("funciones"));
  const proposito = texto("proposito");
  const huella = createHash("sha256").update(normalizar([proposito ?? "", ...funciones].join(" "))).digest("hex").slice(0, 32);
  return {
    titulo: linea("titulo"), ubicacion: linea("ubicacion", " / "), coordinacion: linea("coordinacion"), reporta_a: linea("reporta_a"),
    supervisa: texto("supervisa"), proposito, funciones, comunes: aLista(de("comunes")), resultados: aLista(de("resultados")),
    naturaleza: texto("naturaleza"), perfil, otros, texto: lineas.join("\n").slice(0, 60_000), huella,
  };
}

/** Título a partir del nombre del archivo, cuando el documento no lo trae («DC Analista de Nómina.pdf» → «Analista de Nómina»). */
export function tituloDeArchivo(nombre: string) {
  return nombre.split("/").pop()!.replace(/\.[^.]+$/, "").replace(/^(dc|d\.c\.|descripcion de cargo|descripción de cargo)[\s_-]+/i, "").replace(/\s+/g, " ").trim();
}

/** Archivos que no son descripciones: temporales de Office («~$…»), miniaturas de Windows, carpetas de macOS. */
export function archivoIgnorado(nombre: string) {
  const base = nombre.split("/").pop() ?? nombre;
  return base.startsWith("~$") || base.startsWith("._") || /^(thumbs\.db|desktop\.ini|\.ds_store)$/i.test(base) || nombre.includes("__MACOSX/");
}
