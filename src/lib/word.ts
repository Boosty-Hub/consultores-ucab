import {
  AlignmentType, BorderStyle, Document, Footer, Header, HeadingLevel, LevelFormat, Packer, PageBreak, PageNumber,
  ImageRun, Paragraph, ShadingType, Table, TableCell, TableRow, TextRun, WidthType,
} from "docx";
import { svgSeguro, type BloqueR, type EntregableR, type TablaDato } from "@/lib/informe-campos";
import { CONSOLIDADO, ESTADOS_NOTA, ESTADOS_VALIDACION, HISTORIA, VEREDICTOS, type RondaDatos } from "@/lib/validacion-campos";

/**
 * Word del informe a partir de una versión congelada, ya en su forma para el cliente (sin notas internas y con las
 * citas atribuidas por la regla del proyecto). Plantilla institucional neutra: portada, encabezado confidencial,
 * pie con quién descargó, cuándo y el id de la descarga (rastreable en la bitácora), y la huella de la versión.
 * Cuando UCAB entregue su plantilla oficial, se cambia aquí la portada, la tipografía y los colores.
 */

export type DocVersion = EntregableR & { etiqueta?: string; hash?: string; congelado_en?: string };
export type OpcionesWord = { pie: string; encabezado?: string; aviso?: string };

const LETRA = "Calibri";
const GRIS = "6B7280";
const FECHA = new Intl.DateTimeFormat("es-VE", { timeZone: "America/Caracas", day: "numeric", month: "long", year: "numeric" });
export const fechaHoraCaracas = (d: Date) => new Intl.DateTimeFormat("es-VE", { timeZone: "America/Caracas", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(d);

function enLinea(t: string, base: { size?: number; color?: string; italics?: boolean } = {}): TextRun[] {
  const out: TextRun[] = [];
  const re = /\*\*([^*]+)\*\*|\*([^*]+)\*/g;
  let i = 0, m: RegExpExecArray | null;
  while ((m = re.exec(t))) {
    if (m.index > i) out.push(new TextRun({ text: t.slice(i, m.index), ...base }));
    out.push(m[1] ? new TextRun({ text: m[1], bold: true, ...base }) : new TextRun({ text: m[2], ...base, italics: true }));
    i = m.index + m[0].length;
  }
  if (i < t.length) out.push(new TextRun({ text: t.slice(i), ...base }));
  return out;
}

/** El mismo formato mínimo que la pantalla: párrafos, listas con «- », **negritas** y *cursivas*. */
function md(texto: string): Paragraph[] {
  const out: Paragraph[] = [];
  for (const b of texto.replace(/\r/g, "").split(/\n\s*\n/).map((x) => x.trim()).filter(Boolean)) {
    const lineas = b.split("\n");
    if (lineas.every((l) => /^\s*[-•]\s+/.test(l))) {
      for (const l of lineas) out.push(new Paragraph({ numbering: { reference: "vinetas", level: 0 }, children: enLinea(l.replace(/^\s*[-•]\s+/, "")) }));
    } else {
      out.push(new Paragraph({ spacing: { after: 120 }, children: lineas.flatMap((l, j) => [...(j > 0 ? [new TextRun({ text: "", break: 1 })] : []), ...enLinea(l)]) }));
    }
  }
  return out;
}

const numero = (v: string | number) => typeof v === "number" ? v.toLocaleString("es-VE", { maximumFractionDigits: 2 }) : v;
const borde = { style: BorderStyle.SINGLE, size: 4, color: "D1D5DB" };

/** PNG de respaldo de cada organigrama (Word moderno pinta el SVG; el PNG es para visores que no lo leen). */
type Imagenes = Map<string, Buffer>;
async function imagenesDe(doc: EntregableR): Promise<Imagenes> {
  const m: Imagenes = new Map();
  const svgs = doc.secciones.flatMap((s) => s.bloques).flatMap((b) => (b.tipo === "dato" && b.tabla.dibujo && svgSeguro(b.tabla.dibujo.svg) ? [b.tabla.dibujo.svg] : []));
  if (!svgs.length) return m;
  try {
    // resvg con las fuentes incrustadas: el servidor no tiene fuentes del sistema y sin ellas el texto sale en cuadros.
    const [{ Resvg }, { GEIST_REGULAR, GEIST_SEMIBOLD }] = await Promise.all([import("@resvg/resvg-js"), import("@/lib/fuentes-png")]);
    // resvg (nativo) lee las fuentes de archivos: se escriben una vez en la carpeta temporal.
    const [{ writeFile, stat }, { tmpdir }, { join }] = await Promise.all([import("node:fs/promises"), import("node:os"), import("node:path")]);
    const fontFiles = await Promise.all([["Geist-Regular.ttf", GEIST_REGULAR], ["Geist-SemiBold.ttf", GEIST_SEMIBOLD]].map(async ([n, b64]) => {
      const f = join(tmpdir(), n);
      if (!(await stat(f).catch(() => null))) await writeFile(f, Buffer.from(b64, "base64"));
      return f;
    }));
    for (const s of svgs) if (!m.has(s)) m.set(s, Buffer.from(new Resvg(s, { fitTo: { mode: "zoom", value: 1.5 }, font: { fontFiles, loadSystemFonts: false, defaultFontFamily: "Geist", sansSerifFamily: "Geist" } }).render().asPng()));
  } catch (e) { console.error("organigrama a PNG", e); }
  return m;
}
const ANCHO_UTIL_PX = 624; // 6,5 pulgadas a 96 ppp (carta con márgenes de 1 pulgada)

function tabla(t: TablaDato, imgs: Imagenes): (Paragraph | Table)[] {
  const out: (Paragraph | Table)[] = [new Paragraph({ spacing: { before: 120, after: 60 }, children: [new TextRun({ text: t.titulo, bold: true })] })];
  const svg = t.dibujo ? svgSeguro(t.dibujo.svg) : null;
  const png = svg ? imgs.get(svg) : undefined;
  if (svg && png) {
    const [, w, h] = svg.match(/width="([\d.]+)" height="([\d.]+)"/)!.map(Number);
    const k = Math.min(1, ANCHO_UTIL_PX / w);
    out.push(new Paragraph({ spacing: { after: 120 }, children: [new ImageRun({ type: "svg", data: Buffer.from(svg), fallback: { type: "png", data: png }, transformation: { width: Math.round(w * k), height: Math.round(h * k) }, altText: { name: t.titulo, title: t.titulo, description: t.titulo } })] }));
  }
  if (t.columnas.length) {
    const celda = (v: string | number, j: number, cabeza: boolean) => new TableCell({
      shading: cabeza ? { type: ShadingType.CLEAR, color: "auto", fill: "F3F4F6" } : undefined,
      margins: { top: 40, bottom: 40, left: 80, right: 80 },
      children: [new Paragraph({ alignment: j > 0 ? AlignmentType.RIGHT : AlignmentType.LEFT, children: [new TextRun({ text: String(numero(v)), bold: cabeza, size: 18 })] })],
    });
    out.push(new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      borders: { top: borde, bottom: borde, left: borde, right: borde, insideHorizontal: borde, insideVertical: borde },
      rows: [
        new TableRow({ tableHeader: true, children: t.columnas.map((c, j) => celda(c, j, true)) }),
        ...t.filas.map((f) => new TableRow({ children: t.columnas.map((_, j) => celda(f[j] ?? "", j, false)) })),
      ],
    }));
  }
  if (t.nota) out.push(new Paragraph({ spacing: { before: 60, after: 120 }, children: [new TextRun({ text: t.nota, size: 18, color: GRIS })] }));
  return out;
}

function bloque(b: BloqueR, imgs: Imagenes): (Paragraph | Table)[] {
  if (b.tipo === "nota_interna") return [];
  if (b.tipo === "texto") return [
    ...md(b.md),
    ...(b.hallazgos.length ? [new Paragraph({ spacing: { after: 160 }, children: [new TextRun({ text: `Sustento: ${b.hallazgos.map((h) => h.codigo).join(", ")}`, size: 16, color: GRIS })] })] : []),
  ];
  if (b.tipo === "hallazgo") return [
    new Paragraph({ spacing: { before: 160 }, children: [new TextRun({ text: `${b.codigo} · ${b.dimension}`, size: 16, color: GRIS })] }),
    new Paragraph({ children: [new TextRun({ text: b.titulo, bold: true })] }),
    new Paragraph({ spacing: { after: 80 }, children: enLinea(b.enunciado) }),
    ...b.citas.map((c) => new Paragraph({ indent: { left: 400 }, spacing: { after: 80 }, children: [new TextRun({ text: `«${c.texto}» `, italics: true, color: "374151" }), new TextRun({ text: `(${c.fuente})`, color: GRIS, size: 18 })] })),
    ...(b.sensible ? [new Paragraph({ children: [new TextRun({ text: "Hallazgo sensible: se presenta sin citas textuales.", size: 16, color: GRIS })] })] : []),
  ];
  return tabla(b.tabla, imgs);
}

type Hijo = Paragraph | Table;

function portadaDe(titulo: string, sub: (string | null | undefined)[], aviso?: string): Hijo[] {
  return [
    new Paragraph({ spacing: { before: 2400 }, children: [new TextRun({ text: "Consultores UCAB", size: 24, color: GRIS })] }),
    new Paragraph({ heading: HeadingLevel.TITLE, spacing: { before: 240, after: 240 }, children: [new TextRun({ text: titulo, bold: true, size: 48 })] }),
    ...sub.filter(Boolean).map((x, i) => new Paragraph({ spacing: { before: i === 1 ? 480 : 0 }, children: [new TextRun({ text: x!, size: i === 0 ? 28 : 20, color: i === 0 ? undefined : GRIS })] })),
    ...(aviso ? [new Paragraph({ spacing: { before: 480 }, children: [new TextRun({ text: aviso, bold: true, color: "92400E" })] })] : []),
    new Paragraph({ children: [new PageBreak()] }),
  ];
}

/** Índice y secciones del documento (sin portada). */
function cuerpoDe(doc: DocVersion, imgs: Imagenes): Hijo[] {
  return [
    new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun("Contenido")] }),
    ...doc.secciones.map((s) => new Paragraph({ children: [new TextRun(`${s.codigo}. ${s.titulo}`)] })),
    ...doc.secciones.flatMap((s) => [
      new Paragraph({ heading: HeadingLevel.HEADING_1, pageBreakBefore: true, children: [new TextRun(`${s.codigo}. ${s.titulo}`)] }),
      ...(s.bloques.length ? s.bloques.flatMap((b) => bloque(b, imgs)) : [new Paragraph({ children: [new TextRun({ text: "Sección sin contenido.", color: GRIS })] })]),
    ]),
    ...(doc.hash ? [new Paragraph({ spacing: { before: 480 }, children: [new TextRun({ text: `Huella de la versión (SHA-256): ${doc.hash}`, size: 14, color: GRIS })] })] : []),
  ];
}

async function empaquetar(titulo: string, hijos: Hijo[], o: OpcionesWord): Promise<Buffer> {
  const d = new Document({
    creator: "Consultores UCAB",
    title: titulo,
    styles: {
      default: { document: { run: { font: LETRA, size: 22 } } },
      paragraphStyles: [
        { id: "Heading1", name: "Heading 1", basedOn: "Normal", next: "Normal", quickFormat: true, run: { size: 32, bold: true, font: LETRA, color: "111827" }, paragraph: { spacing: { before: 240, after: 160 }, outlineLevel: 0 } },
        { id: "Heading2", name: "Heading 2", basedOn: "Normal", next: "Normal", quickFormat: true, run: { size: 26, bold: true, font: LETRA, color: "111827" }, paragraph: { spacing: { before: 200, after: 100 }, outlineLevel: 1 } },
      ],
    },
    numbering: { config: [{ reference: "vinetas", levels: [{ level: 0, format: LevelFormat.BULLET, text: "•", alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 720, hanging: 360 } } } }] }] },
    sections: [{
      properties: { page: { size: { width: 12240, height: 15840 }, margin: { top: 1440, right: 1440, bottom: 1440, left: 1440 } } },
      headers: { default: new Header({ children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ text: o.encabezado ?? "Consultores UCAB · Confidencial", size: 16, color: GRIS })] })] }) },
      footers: { default: new Footer({ children: [
        new Paragraph({ children: [new TextRun({ text: o.pie, size: 14, color: GRIS })] }),
        new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ children: ["Página ", PageNumber.CURRENT, " de ", PageNumber.TOTAL_PAGES], size: 16, color: GRIS })] }),
      ] }) },
      children: hijos,
    }],
  });
  return Packer.toBuffer(d);
}

export async function documentoWord(doc: DocVersion, o: OpcionesWord): Promise<Buffer> {
  const fecha = doc.congelado_en ? FECHA.format(new Date(doc.congelado_en)) : null;
  return empaquetar(doc.titulo, [...portadaDe(doc.titulo, [doc.cliente, [doc.codigo, doc.etiqueta].filter(Boolean).join(" · "), fecha], o.aviso), ...cuerpoDe(doc, await imagenesDe(doc))], o);
}

const p = (text: string, extra: { bold?: boolean; size?: number; color?: string } = {}) => new Paragraph({ spacing: { after: 80 }, children: [new TextRun({ text, ...extra })] });
const h2 = (text: string) => new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun(text)] });
const fechaDe = (iso: string | null | undefined) => (iso ? FECHA.format(new Date(iso)) : "—");

/** Acta de validación y, si se pide, el paquete para Presidencia: acta + resumen ejecutivo + entregable en la versión validada. */
export async function actaWord(d: RondaDatos, conDocumento: boolean, o: OpcionesWord): Promise<Buffer> {
  const vf = d.version_final ?? d.version;
  const secs = d.documento.secciones.filter((s) => d.ronda.secciones.includes(s.codigo));
  const celda = (t: string, cabeza = false) => new TableCell({ shading: cabeza ? { type: ShadingType.CLEAR, color: "auto", fill: "F3F4F6" } : undefined, margins: { top: 40, bottom: 40, left: 80, right: 80 }, children: [new Paragraph({ children: [new TextRun({ text: t, bold: cabeza, size: 18 })] })] });
  const enviado = (e: string) => e === "enviada" || e === "confirmada";
  const acta: Hijo[] = [
    new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun("Acta de validación")] }),
    p(`${d.entregable.codigo} · ${d.entregable.titulo} · ronda ${d.ronda.numero}`),
    p(`Versión revisada: ${d.version.etiqueta}${d.version_final && d.version_final.id !== d.version.id ? ` · versión final: ${d.version_final.etiqueta}` : ""}`),
    p(`Abierta el ${fechaDe(d.ronda.abierta_en)}${d.ronda.cerrada_en ? ` · cerrada el ${fechaDe(d.ronda.cerrada_en)}` : ""}`),
    p(`Huella SHA-256 de la versión ${vf.etiqueta}: ${vf.hash}`, { size: 16, color: GRIS }),
    ...(d.ronda.estado === "cerrada" && d.ronda.resultado === "validada" ? [p(`El comité directivo valida el entregable en su versión ${vf.etiqueta} para su presentación a Presidencia.`, { bold: true })] : []),
    ...(d.ronda.estado === "cerrada" && d.ronda.resultado === "no_validada" ? [p("La ronda cerró sin validar el entregable.", { bold: true })] : []),
    ...(d.ronda.estado !== "cerrada" ? [p("Borrador del acta: la ronda no ha cerrado.", { bold: true, color: "92400E" })] : []),
    h2("Integrantes"),
    ...d.integrantes.map((x) => p(`${x.nombre} · ${ESTADOS_VALIDACION[x.estado].label}${x.enviada_en ? ` · envió el ${fechaDe(x.enviada_en)}` : ""}${x.confirmada_en ? ` · confirmó el ${fechaDe(x.confirmada_en)}` : ""}`)),
    h2("Veredictos por sección"),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      borders: { top: borde, bottom: borde, left: borde, right: borde, insideHorizontal: borde, insideVertical: borde },
      rows: [
        new TableRow({ tableHeader: true, children: [celda("Sección", true), ...d.integrantes.map((x) => celda(x.nombre.split(" ")[0], true)), celda("Consolidado", true), celda("Notas", true)] }),
        ...secs.map((s) => new TableRow({ children: [
          celda(`${s.codigo}. ${s.titulo}`),
          ...d.integrantes.map((x) => { const v = enviado(x.estado) ? x.veredictos[s.codigo] : undefined; return celda(v ? VEREDICTOS[v].corto : "—"); }),
          celda(CONSOLIDADO[d.consolidado[s.codigo] ?? "en_validacion"].label),
          celda(String(d.notas.filter((n) => n.seccion === s.codigo && n.estado !== "borrador").length)),
        ] })),
      ],
    }),
    h2("Notas y respuestas"),
    ...secs.flatMap((s) => {
      const ns = d.notas.filter((n) => n.seccion === s.codigo && n.estado !== "borrador");
      return ns.length ? [p(`${s.codigo}. ${s.titulo}`, { bold: true }), ...ns.flatMap((n) => [
        p(`${n.autor} · ${ESTADOS_NOTA[n.estado].label}${n.tipo === "consulta" ? " · consulta" : ""} · sobre ${n.version}`, { size: 16, color: GRIS }),
        ...(n.ancla_texto ? [new Paragraph({ indent: { left: 400 }, children: [new TextRun({ text: `«${n.ancla_texto}»`, italics: true, size: 18, color: GRIS })] })] : []),
        p(n.texto),
        ...(n.respuesta ? [new Paragraph({ indent: { left: 400 }, spacing: { after: 120 }, children: [new TextRun({ text: `Respuesta de UCAB: ${n.respuesta}`, size: 20 })] })] : []),
      ])] : [];
    }),
    ...(d.ronda.resumen ? [h2("Resumen ejecutivo"), ...md(d.ronda.resumen)] : []),
    h2("Historial"),
    ...d.historia.map((x) => p(`${fechaDe(x.en)} · ${x.actor ?? "—"} ${HISTORIA[x.accion] ?? x.accion}${typeof x.detalle.version === "string" ? ` ${x.detalle.version}` : ""}`, { size: 18 })),
    p("La confirmación con sesión reciente deja constancia electrónica de aceptación (quién y cuándo). No es una firma electrónica certificada.", { size: 16, color: GRIS }),
  ];
  const doc = { ...(d.documento_final ?? d.documento), etiqueta: vf.etiqueta, hash: vf.hash, congelado_en: vf.congelado_en };
  const titulo = conDocumento ? `Paquete para Presidencia · ${d.entregable.titulo}` : `Acta de validación · ${d.entregable.titulo}`;
  return empaquetar(titulo, [
    ...portadaDe(conDocumento ? "Paquete para Presidencia" : "Acta de validación", [d.entregable.titulo, d.proyecto.cliente, `${d.entregable.codigo} · ${vf.etiqueta}`]),
    ...acta,
    ...(conDocumento ? [new Paragraph({ children: [new PageBreak()] }), ...cuerpoDe(doc, await imagenesDe(doc))] : []),
  ], o);
}

export function nombreArchivo(doc: DocVersion) {
  const base = `${doc.codigo} ${doc.etiqueta ?? ""} ${doc.titulo}`.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^\w.\- ]+/g, "").trim().replace(/\s+/g, "_");
  return `${base.slice(0, 120)}.docx`;
}
