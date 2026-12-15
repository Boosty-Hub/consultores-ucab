import {
  AlignmentType, BorderStyle, Document, Footer, Header, HeadingLevel, LevelFormat, Packer, PageBreak, PageNumber,
  Paragraph, ShadingType, Table, TableCell, TableRow, TextRun, WidthType,
} from "docx";
import type { BloqueR, EntregableR, TablaDato } from "@/lib/informe-campos";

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

function tabla(t: TablaDato): (Paragraph | Table)[] {
  const out: (Paragraph | Table)[] = [new Paragraph({ spacing: { before: 120, after: 60 }, children: [new TextRun({ text: t.titulo, bold: true })] })];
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

function bloque(b: BloqueR): (Paragraph | Table)[] {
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
  return tabla(b.tabla);
}

export async function documentoWord(doc: DocVersion, o: OpcionesWord): Promise<Buffer> {
  const portada = [
    new Paragraph({ spacing: { before: 2400 }, children: [new TextRun({ text: "Consultores UCAB", size: 24, color: GRIS })] }),
    new Paragraph({ heading: HeadingLevel.TITLE, spacing: { before: 240, after: 240 }, children: [new TextRun({ text: doc.titulo, bold: true, size: 48 })] }),
    ...(doc.cliente ? [new Paragraph({ children: [new TextRun({ text: doc.cliente, size: 28 })] })] : []),
    new Paragraph({ spacing: { before: 480 }, children: [new TextRun({ text: [doc.codigo, doc.etiqueta].filter(Boolean).join(" · "), size: 20, color: GRIS })] }),
    ...(doc.congelado_en ? [new Paragraph({ children: [new TextRun({ text: FECHA.format(new Date(doc.congelado_en)), size: 20, color: GRIS })] })] : []),
    ...(o.aviso ? [new Paragraph({ spacing: { before: 480 }, children: [new TextRun({ text: o.aviso, bold: true, color: "92400E" })] })] : []),
    new Paragraph({ children: [new PageBreak()] }),
  ];
  const indice = [
    new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun("Contenido")] }),
    ...doc.secciones.map((s) => new Paragraph({ children: [new TextRun(`${s.codigo}. ${s.titulo}`)] })),
  ];
  const cuerpo = doc.secciones.flatMap((s) => [
    new Paragraph({ heading: HeadingLevel.HEADING_1, pageBreakBefore: true, children: [new TextRun(`${s.codigo}. ${s.titulo}`)] }),
    ...(s.bloques.length ? s.bloques.flatMap(bloque) : [new Paragraph({ children: [new TextRun({ text: "Sección sin contenido.", color: GRIS })] })]),
  ]);
  const cierre = doc.hash ? [new Paragraph({ spacing: { before: 480 }, children: [new TextRun({ text: `Huella de la versión (SHA-256): ${doc.hash}`, size: 14, color: GRIS })] })] : [];

  const d = new Document({
    creator: "Consultores UCAB",
    title: doc.titulo,
    styles: {
      default: { document: { run: { font: LETRA, size: 22 } } },
      paragraphStyles: [
        { id: "Heading1", name: "Heading 1", basedOn: "Normal", next: "Normal", quickFormat: true, run: { size: 32, bold: true, font: LETRA, color: "111827" }, paragraph: { spacing: { before: 240, after: 160 }, outlineLevel: 0 } },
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
      children: [...portada, ...indice, ...cuerpo, ...cierre],
    }],
  });
  return Packer.toBuffer(d);
}

export function nombreArchivo(doc: DocVersion) {
  const base = `${doc.codigo} ${doc.etiqueta ?? ""} ${doc.titulo}`.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^\w.\- ]+/g, "").trim().replace(/\s+/g, "_");
  return `${base.slice(0, 120)}.docx`;
}
