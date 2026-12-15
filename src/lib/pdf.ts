import { PDFDocument, StandardFonts, degrees, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import type { BloqueR, Dibujo, TablaDato } from "@/lib/informe-campos";
import { CAJA } from "@/lib/organigrama";
import { CONSOLIDADO, ESTADOS_NOTA, ESTADOS_VALIDACION, HISTORIA, VEREDICTOS, type RondaDatos } from "@/lib/validacion-campos";
import type { DocVersion } from "@/lib/word";

/**
 * PDF del informe, del acta y del paquete para Presidencia, armado en el servidor sin navegador (Netlify no trae
 * Chromium): texto real, seleccionable y buscable. Cada descarga lleva su marca según el estado (spec-portal §4.4)
 * y un pie con quién, cuándo y el id de la descarga. Fuentes estándar de PDF (Helvetica): no hay archivos que empaquetar.
 */

export type OpcionesPdf = { pie: string; marca?: string; encabezado?: string; aviso?: string };

const ANCHO = 612, ALTO = 792, IZQ = 64, DER = 64, ARRIBA = 72, ABAJO = 78;
const UTIL = ANCHO - IZQ - DER;
const NEGRO = rgb(0.07, 0.09, 0.15), GRIS = rgb(0.42, 0.45, 0.5), LINEA = rgb(0.82, 0.84, 0.86), FONDO = rgb(0.95, 0.96, 0.97), AMBAR = rgb(0.57, 0.25, 0.05);
const FECHA = new Intl.DateTimeFormat("es-VE", { timeZone: "America/Caracas", day: "numeric", month: "long", year: "numeric" });
const fechaDe = (iso: string | null | undefined) => (iso ? FECHA.format(new Date(iso)) : "—");

// Las fuentes estándar codifican WinAnsi: lo que no entra se cambia por un equivalente o por su letra base.
const EXTRA = new Set("€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ");
const CAMBIOS: Record<string, string> = { "→": "->", "←": "<-", "≥": ">=", "≤": "<=", "≠": "!=", "✓": "v", "✔": "v", "✗": "x", " ": " ", " ": " ", " ": " ", "‑": "-", "−": "-" };
function limpio(t: string): string {
  let out = "";
  for (const ch of t.replace(/\r/g, "")) {
    const c = ch.codePointAt(0)!;
    if (ch === "\n" || (c >= 0x20 && c <= 0x7e) || (c >= 0xa0 && c <= 0xff) || EXTRA.has(ch)) out += ch;
    else if (CAMBIOS[ch]) out += CAMBIOS[ch];
    else { const b = ch.normalize("NFD")[0]; out += b && b.codePointAt(0)! < 0x100 ? b : "?"; }
  }
  return out;
}

type Run = { t: string; b?: boolean; i?: boolean };
type Estilo = { size?: number; color?: ReturnType<typeof rgb>; indent?: number; despues?: number; antes?: number; alinear?: "izq" | "der" };

class Lienzo {
  doc!: PDFDocument;
  f!: { r: PDFFont; b: PDFFont; i: PDFFont; bi: PDFFont };
  page!: PDFPage;
  y = 0;

  static async crear(titulo: string) {
    const l = new Lienzo();
    l.doc = await PDFDocument.create();
    l.doc.setTitle(limpio(titulo)); l.doc.setCreator("Consultores UCAB"); l.doc.setProducer("Consultores UCAB");
    l.f = { r: await l.doc.embedFont(StandardFonts.Helvetica), b: await l.doc.embedFont(StandardFonts.HelveticaBold), i: await l.doc.embedFont(StandardFonts.HelveticaOblique), bi: await l.doc.embedFont(StandardFonts.HelveticaBoldOblique) };
    l.nueva();
    return l;
  }
  fuente(r: Run) { return r.b && r.i ? this.f.bi : r.b ? this.f.b : r.i ? this.f.i : this.f.r; }
  nueva() { this.page = this.doc.addPage([ANCHO, ALTO]); this.y = ALTO - ARRIBA; }
  asegurar(h: number) { if (this.y - h < ABAJO) this.nueva(); }
  espacio(h: number) { this.y -= h; }

  /** Parte runs en líneas que caben en `ancho`. Cada línea es una lista de trozos con su fuente. */
  lineas(runs: Run[], size: number, ancho: number): { t: string; f: PDFFont; w: number }[][] {
    const out: { t: string; f: PDFFont; w: number }[][] = [];
    let linea: { t: string; f: PDFFont; w: number }[] = [], w = 0;
    const cerrar = () => { while (linea.length && !linea[linea.length - 1].t.trim()) { w -= linea.pop()!.w; } out.push(linea); linea = []; w = 0; };
    for (const r of runs) {
      const f = this.fuente(r);
      for (const parte of limpio(r.t).split(/(\n|\s+)/)) {
        if (!parte) continue;
        if (parte === "\n") { cerrar(); continue; }
        if (/^\s+$/.test(parte)) { if (linea.length) { const ws = f.widthOfTextAtSize(" ", size); linea.push({ t: " ", f, w: ws }); w += ws; } continue; }
        let palabra = parte, pw = f.widthOfTextAtSize(palabra, size);
        while (pw > ancho) {
          // Palabra más larga que la línea (hashes, rutas): se corta por caracteres.
          let k = palabra.length;
          while (k > 1 && f.widthOfTextAtSize(palabra.slice(0, k), size) > ancho - w) k--;
          if (k <= 1 && linea.length) { cerrar(); continue; }
          linea.push({ t: palabra.slice(0, k), f, w: f.widthOfTextAtSize(palabra.slice(0, k), size) }); cerrar();
          palabra = palabra.slice(k); pw = f.widthOfTextAtSize(palabra, size);
        }
        if (w + pw > ancho && linea.length) cerrar();
        linea.push({ t: palabra, f, w: pw }); w += pw;
      }
    }
    if (linea.length) cerrar();
    return out;
  }

  texto(runs: Run[] | string, e: Estilo = {}) {
    const size = e.size ?? 10.5, lh = size * 1.38, ind = e.indent ?? 0;
    const rs = typeof runs === "string" ? [{ t: runs }] : runs;
    if (e.antes) this.espacio(e.antes);
    for (const l of this.lineas(rs, size, UTIL - ind)) {
      this.asegurar(lh);
      const total = l.reduce((a, x) => a + x.w, 0);
      let x = IZQ + ind + (e.alinear === "der" ? UTIL - ind - total : 0);
      for (const seg of l) { this.page.drawText(seg.t, { x, y: this.y - size, size, font: seg.f, color: e.color ?? NEGRO }); x += seg.w; }
      this.y -= lh;
    }
    this.espacio(e.despues ?? 4);
  }

  titulo(t: string, nivel: 1 | 2, nuevaPagina = false) {
    if (nuevaPagina) this.nueva();
    const size = nivel === 1 ? 17 : 13;
    this.asegurar(size * 3);
    this.texto([{ t, b: true }], { size, antes: nivel === 1 ? 4 : 10, despues: nivel === 1 ? 10 : 6 });
  }

  raya() { this.asegurar(8); this.page.drawLine({ start: { x: IZQ, y: this.y }, end: { x: ANCHO - DER, y: this.y }, thickness: 0.6, color: LINEA }); this.espacio(8); }

  tabla(columnas: string[], filas: (string | number)[][], derecha = true) {
    const size = 8.5, lh = size * 1.3, pad = 4;
    const celdas = (fila: (string | number)[]) => fila.map((v) => typeof v === "number" ? v.toLocaleString("es-VE", { maximumFractionDigits: 2 }) : String(v ?? ""));
    const todas = [columnas, ...filas.map(celdas)];
    // Ancho natural de cada columna (con tope), repartido en el ancho útil.
    const natural = columnas.map((_, j) => Math.min(Math.max(...todas.map((f, i) => (i === 0 ? this.f.b : this.f.r).widthOfTextAtSize(limpio(f[j] ?? ""), size))) + pad * 2, 220));
    const suma = natural.reduce((a, x) => a + x, 0);
    const anchos = natural.map((x) => Math.max(36, (x / suma) * UTIL));
    const escala = UTIL / anchos.reduce((a, x) => a + x, 0);
    const W = anchos.map((x) => x * escala);
    const dibujarFila = (fila: string[], cabeza: boolean) => {
      const ls = fila.map((v, j) => this.lineas([{ t: v, b: cabeza }], size, W[j] - pad * 2));
      const h = Math.max(...ls.map((x) => x.length), 1) * lh + pad * 2;
      if (this.y - h < ABAJO) { this.nueva(); if (!cabeza) dibujarFila(columnas, true); }
      let x = IZQ;
      if (cabeza) this.page.drawRectangle({ x: IZQ, y: this.y - h, width: UTIL, height: h, color: FONDO });
      ls.forEach((lineas, j) => {
        lineas.forEach((l, k) => {
          const total = l.reduce((a, s) => a + s.w, 0);
          let xx = j > 0 && derecha ? x + W[j] - pad - total : x + pad;
          for (const s of l) { this.page.drawText(s.t, { x: xx, y: this.y - pad - size - k * lh, size, font: s.f, color: NEGRO }); xx += s.w; }
        });
        x += W[j];
      });
      this.page.drawLine({ start: { x: IZQ, y: this.y - h }, end: { x: ANCHO - DER, y: this.y - h }, thickness: 0.5, color: LINEA });
      this.y -= h;
    };
    dibujarFila(columnas, true);
    for (const f of filas) dibujarFila(celdas(f), false);
    this.espacio(6);
  }

  /** Encabezado, pie, número de página y marca diagonal en todas las páginas. */
  async cerrar(o: OpcionesPdf, conPortada: boolean): Promise<Uint8Array> {
    const pages = this.doc.getPages();
    const marca = o.marca ? limpio(o.marca) : null;
    pages.forEach((pg, i) => {
      if (marca) {
        const a = (35 * Math.PI) / 180, size = Math.min(46, (ANCHO * 0.78) / (this.f.b.widthOfTextAtSize(marca, 1) * Math.cos(a))), w = this.f.b.widthOfTextAtSize(marca, size);
        pg.drawText(marca, { x: ANCHO / 2 - (w / 2) * Math.cos(a) + (size / 3) * Math.sin(a), y: ALTO / 2 - (w / 2) * Math.sin(a) - (size / 3) * Math.cos(a), size, font: this.f.b, color: rgb(0.6, 0.6, 0.6), opacity: 0.16, rotate: degrees(35) });
      }
      if (conPortada && i === 0) return;
      const enc = limpio(o.encabezado ?? "Consultores UCAB · Confidencial");
      pg.drawText(enc, { x: ANCHO - DER - this.f.r.widthOfTextAtSize(enc, 7.5), y: ALTO - 40, size: 7.5, font: this.f.r, color: GRIS });
      const num = `Página ${i + 1} de ${pages.length}`;
      const lineas = this.lineas([{ t: o.pie }], 6.8, UTIL - 70);
      lineas.slice(0, 3).forEach((l, k) => { let x = IZQ; for (const s of l) { pg.drawText(s.t, { x, y: 50 - k * 9, size: 6.8, font: s.f, color: GRIS }); x += s.w; } });
      pg.drawText(num, { x: ANCHO - DER - this.f.r.widthOfTextAtSize(num, 7.5), y: 50, size: 7.5, font: this.f.r, color: GRIS });
    });
    return this.doc.save();
  }
}

function enLinea(t: string, base: Partial<Run> = {}): Run[] {
  const out: Run[] = [];
  const re = /\*\*([^*]+)\*\*|\*([^*]+)\*/g;
  let i = 0, m: RegExpExecArray | null;
  while ((m = re.exec(t))) {
    if (m.index > i) out.push({ ...base, t: t.slice(i, m.index) });
    out.push(m[1] ? { ...base, t: m[1], b: true } : { ...base, t: m[2], i: true });
    i = m.index + m[0].length;
  }
  if (i < t.length) out.push({ ...base, t: t.slice(i) });
  return out;
}

function md(l: Lienzo, texto: string, e: Estilo = {}) {
  for (const b of texto.replace(/\r/g, "").split(/\n\s*\n/).map((x) => x.trim()).filter(Boolean)) {
    const lineas = b.split("\n");
    if (lineas.every((x) => /^\s*[-•]\s+/.test(x))) {
      for (const x of lineas) {
        const size = e.size ?? 10.5;
        l.asegurar(size * 1.38);
        l.page.drawText("•", { x: IZQ + (e.indent ?? 0) + 4, y: l.y - size, size, font: l.f.r, color: NEGRO });
        l.texto(enLinea(x.replace(/^\s*[-•]\s+/, "")), { ...e, indent: (e.indent ?? 0) + 14, despues: 2 });
      }
      l.espacio(4);
    } else l.texto(enLinea(lineas.join("\n")), { ...e, despues: 7 });
  }
}

const hex = (h: string) => rgb(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255);

/** Escala para que el organigrama quepa a lo ancho y en una página (con su título y su leyenda). */
function escalaOrganigrama(d: Dibujo, alto = ALTO - ARRIBA - ABAJO - 60) {
  const k = Math.min(1, UTIL / Math.max(d.w, 1), alto / Math.max(d.h + 10, 1));
  return { k, h: (d.h + 10) * k };
}

/** Organigrama con texto real: cajas, conectores y marcas a la escala que quepa en el ancho (y en una página). */
function organigrama(l: Lienzo, d: Dibujo, alto?: number) {
  const { w: W, h: H } = CAJA;
  const { k, h } = escalaOrganigrama(d, alto);
  let x = IZQ;
  for (const it of d.leyenda) {
    const t = limpio(it.nombre), tw = l.f.r.widthOfTextAtSize(t, 7.5) + 18;
    if (x + tw > ANCHO - DER) { x = IZQ; l.espacio(11); l.asegurar(14); }
    l.page.drawRectangle({ x, y: l.y - 8, width: 7, height: 7, color: hex(it.color) });
    l.page.drawText(t, { x: x + 10, y: l.y - 7.5, size: 7.5, font: l.f.r, color: GRIS });
    x += tw;
  }
  l.espacio(16);
  l.asegurar(h);
  const x0 = IZQ + (UTIL - d.w * k) / 2, y0 = l.y - 8 * k;
  const X = (v: number) => x0 + v * k, Y = (v: number) => y0 - v * k;
  if (d.trazos) l.page.drawSvgPath(d.trazos, { x: x0, y: y0, scale: k, borderColor: rgb(0.6, 0.66, 0.72), borderWidth: 1.2 });
  for (const c of d.cajas) {
    l.page.drawRectangle({ x: X(c.x), y: Y(c.y + H), width: W * k, height: H * k, color: rgb(1, 1, 1), borderColor: c.marca ? hex(c.marca.color) : rgb(0.85, 0.88, 0.91), borderWidth: c.marca ? 1.4 : 0.6 });
    l.page.drawRectangle({ x: X(c.x), y: Y(c.y + H - 6), width: 4 * k, height: (H - 12) * k, color: hex(c.color) });
    l.page.drawText(limpio(c.tipo), { x: X(c.x + 12), y: Y(c.y + 15), size: 9.5 * k, font: l.f.r, color: GRIS });
    c.lineas.forEach((t, i) => l.page.drawText(limpio(t), { x: X(c.x + 12), y: Y(c.y + 30 + i * 13), size: 11 * k, font: l.f.b, color: NEGRO }));
    if (c.marca) {
      const t = limpio(c.marca.etiqueta), aw = l.f.b.widthOfTextAtSize(t, 9) + 10;
      l.page.drawRectangle({ x: X(c.x + W - aw - 6), y: Y(c.y + 7), width: aw * k, height: 15 * k, color: hex(c.marca.color) });
      l.page.drawText(t, { x: X(c.x + W - aw - 1), y: Y(c.y + 3), size: 9 * k, font: l.f.b, color: c.marca.texto ? hex(c.marca.texto) : rgb(1, 1, 1) });
    }
    if (c.hijos > 0 && !c.abierta) {
      const t = `+${c.hijos}`, tw = l.f.r.widthOfTextAtSize(t, 10) + 12;
      l.page.drawRectangle({ x: X(c.x + W / 2 - tw / 2), y: Y(c.y + H + 8), width: tw * k, height: 16 * k, color: rgb(1, 1, 1), borderColor: rgb(0.6, 0.66, 0.72), borderWidth: 0.6 });
      l.page.drawText(t, { x: X(c.x + W / 2 - tw / 2 + 6), y: Y(c.y + H + 4), size: 10 * k, font: l.f.r, color: NEGRO });
    }
  }
  l.espacio(h + 6);
}

function tablaDato(l: Lienzo, t: TablaDato) {
  // Título, leyenda y organigrama van juntos. Si en lo que queda de la página cabe casi al mismo tamaño (85 %),
  // se ajusta a ese espacio; si no, empiezan en la siguiente. Es vectorial: se puede ampliar en pantalla.
  let alto: number | undefined;
  if (t.dibujo) {
    const queda = l.y - ABAJO - 60;
    if (escalaOrganigrama(t.dibujo).h > queda && queda > 0 && escalaOrganigrama(t.dibujo, queda).k >= escalaOrganigrama(t.dibujo).k * 0.85) alto = queda;
    else l.asegurar(escalaOrganigrama(t.dibujo).h + 50);
  }
  l.texto([{ t: t.titulo, b: true }], { size: 10, antes: 4, despues: 4 });
  if (t.dibujo) organigrama(l, t.dibujo, alto);
  if (t.columnas.length) l.tabla(t.columnas, t.filas);
  if (t.nota) l.texto(t.nota, { size: 8.5, color: GRIS, despues: 8 });
}

function bloque(l: Lienzo, b: BloqueR) {
  if (b.tipo === "nota_interna") return;
  if (b.tipo === "texto") {
    md(l, b.md);
    if (b.hallazgos.length) l.texto(`Sustento: ${b.hallazgos.map((h) => h.codigo).join(", ")}`, { size: 8, color: GRIS, despues: 8 });
    return;
  }
  if (b.tipo === "hallazgo") {
    l.texto(`${b.codigo} · ${b.dimension}`, { size: 8, color: GRIS, antes: 4, despues: 1 });
    l.texto([{ t: b.titulo, b: true }], { despues: 2 });
    l.texto(enLinea(b.enunciado), { despues: 4 });
    for (const c of b.citas) l.texto([{ t: `«${c.texto}» `, i: true }, { t: `(${c.fuente})` }], { size: 9.5, indent: 16, color: rgb(0.22, 0.25, 0.32), despues: 4 });
    if (b.sensible) l.texto("Hallazgo sensible: se presenta sin citas textuales.", { size: 8, color: GRIS, despues: 6 });
    l.espacio(4);
    return;
  }
  tablaDato(l, b.tabla);
}

function portada(l: Lienzo, titulo: string, lineas: (string | null | undefined)[], aviso?: string) {
  l.y = ALTO - 230;
  l.texto("Consultores UCAB", { size: 12, color: GRIS, despues: 14 });
  l.texto([{ t: titulo, b: true }], { size: 26, despues: 16 });
  lineas.filter(Boolean).forEach((x, i) => l.texto(x!, { size: i === 0 ? 14 : 10.5, color: i === 0 ? NEGRO : GRIS, antes: i === 1 ? 24 : 0, despues: 4 }));
  if (aviso) l.texto([{ t: aviso, b: true }], { color: AMBAR, antes: 24 });
}

function cuerpo(l: Lienzo, doc: DocVersion) {
  l.titulo("Contenido", 1, true);
  for (const s of doc.secciones) l.texto(`${s.codigo}. ${s.titulo}`, { despues: 2 });
  for (const s of doc.secciones) {
    l.titulo(`${s.codigo}. ${s.titulo}`, 1, true);
    if (!s.bloques.length) l.texto("Sección sin contenido.", { color: GRIS });
    for (const b of s.bloques) bloque(l, b);
  }
  if (doc.hash) { l.espacio(16); l.raya(); l.texto(`Huella de la versión (SHA-256): ${doc.hash}`, { size: 7.5, color: GRIS }); }
}

export async function informePdf(doc: DocVersion, o: OpcionesPdf): Promise<Uint8Array> {
  const l = await Lienzo.crear(doc.titulo);
  portada(l, doc.titulo, [doc.cliente, [doc.codigo, doc.etiqueta].filter(Boolean).join(" · "), doc.congelado_en ? fechaDe(doc.congelado_en) : null], o.aviso);
  cuerpo(l, doc);
  return l.cerrar(o, true);
}

/** Acta de validación (y, con `conDocumento`, el paquete para Presidencia: acta + resumen + entregable validado). */
export async function actaPdf(d: RondaDatos, conDocumento: boolean, o: OpcionesPdf): Promise<Uint8Array> {
  const vf = d.version_final ?? d.version;
  const secs = d.documento.secciones.filter((s) => d.ronda.secciones.includes(s.codigo));
  const enviado = (e: string) => e === "enviada" || e === "confirmada";
  const l = await Lienzo.crear(conDocumento ? `Paquete para Presidencia · ${d.entregable.titulo}` : `Acta de validación · ${d.entregable.titulo}`);
  portada(l, conDocumento ? "Paquete para Presidencia" : "Acta de validación", [d.entregable.titulo, d.proyecto.cliente, `${d.entregable.codigo} · ${vf.etiqueta}`, d.ronda.cerrada_en ? fechaDe(d.ronda.cerrada_en) : null], o.aviso);

  l.titulo("Acta de validación", 1, true);
  l.texto(`${d.entregable.codigo} · ${d.entregable.titulo} · ronda ${d.ronda.numero}`, { despues: 2 });
  l.texto(`Versión revisada: ${d.version.etiqueta}${d.version_final && d.version_final.id !== d.version.id ? ` · versión final: ${d.version_final.etiqueta}` : ""}`, { despues: 2 });
  l.texto(`Abierta el ${fechaDe(d.ronda.abierta_en)}${d.ronda.cerrada_en ? ` · cerrada el ${fechaDe(d.ronda.cerrada_en)}` : ""}`, { despues: 2 });
  l.texto(`Huella SHA-256 de la versión ${vf.etiqueta}: ${vf.hash}`, { size: 7.5, color: GRIS, despues: 8 });
  if (d.ronda.estado === "cerrada" && d.ronda.resultado === "validada") l.texto([{ t: `El comité directivo valida el entregable en su versión ${vf.etiqueta} para su presentación a Presidencia.`, b: true }], { despues: 8 });
  if (d.ronda.estado === "cerrada" && d.ronda.resultado === "validada") l.texto("La confirmación con sesión reciente deja constancia electrónica de aceptación (quién y cuándo). No es una firma electrónica certificada; si se requiere firma con valor legal, el acta se firma aparte.", { size: 8, color: GRIS, despues: 8 });
  if (d.ronda.estado === "cerrada" && d.ronda.resultado === "no_validada") l.texto([{ t: "La ronda cerró sin validar el entregable: las secciones no validadas se rehacen y vuelven a una ronda nueva.", b: true }], { despues: 8 });
  if (d.ronda.estado !== "cerrada") l.texto([{ t: "Borrador del acta: la ronda no ha cerrado.", b: true }], { color: AMBAR, despues: 8 });

  l.titulo("Integrantes", 2);
  for (const x of d.integrantes) l.texto(`${x.nombre} · ${ESTADOS_VALIDACION[x.estado].label}${x.enviada_en ? ` · envió el ${fechaDe(x.enviada_en)}` : ""}${x.confirmada_en ? ` · confirmó el ${fechaDe(x.confirmada_en)}` : ""}`, { despues: 2 });

  l.titulo("Veredictos por sección", 2);
  l.tabla(["Sección", ...d.integrantes.map((x) => x.nombre), "Consolidado", "Notas"], secs.map((s) => [
    `${s.codigo}. ${s.titulo}`,
    ...d.integrantes.map((x) => { const v = enviado(x.estado) ? x.veredictos[s.codigo] : undefined; return v ? VEREDICTOS[v].corto : "—"; }),
    CONSOLIDADO[d.consolidado[s.codigo] ?? "en_validacion"].label,
    d.notas.filter((n) => n.seccion === s.codigo && n.estado !== "borrador").length,
  ]), false);

  l.titulo("Notas y respuestas", 2);
  const publicadas = d.notas.filter((n) => n.estado !== "borrador");
  if (!publicadas.length) l.texto("Sin notas.", { color: GRIS });
  for (const s of secs) {
    const ns = publicadas.filter((n) => n.seccion === s.codigo);
    if (!ns.length) continue;
    l.texto([{ t: `${s.codigo}. ${s.titulo}`, b: true }], { antes: 4, despues: 3 });
    for (const n of ns) {
      l.texto(`${n.autor} · ${ESTADOS_NOTA[n.estado].label}${n.tipo === "consulta" ? " · consulta" : ""} · sobre ${n.version}`, { size: 8, color: GRIS, despues: 1 });
      if (n.ancla_texto) l.texto([{ t: `«${n.ancla_texto}»`, i: true }], { size: 8.5, color: GRIS, indent: 12, despues: 1 });
      l.texto(n.texto, { size: 10, despues: 2 });
      if (n.respuesta) l.texto([{ t: "Respuesta de UCAB: ", b: true }, { t: n.respuesta }], { size: 9.5, indent: 12, despues: 6 });
    }
  }
  if (d.ronda.resumen) { l.titulo("Resumen ejecutivo", 2); md(l, d.ronda.resumen); }
  l.titulo("Historial", 2);
  for (const h of d.historia) l.texto(`${fechaDe(h.en)} · ${h.actor ?? "—"} ${HISTORIA[h.accion] ?? h.accion}${typeof h.detalle.version === "string" ? ` ${h.detalle.version}` : ""}`, { size: 8.5, despues: 1 });

  if (conDocumento) cuerpo(l, { ...(d.documento_final ?? d.documento), etiqueta: vf.etiqueta, hash: vf.hash, congelado_en: vf.congelado_en });
  return l.cerrar(o, true);
}

export function nombrePdf(base: string) {
  return `${base.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^\w.\- ]+/g, "").trim().replace(/\s+/g, "_").slice(0, 120)}.pdf`;
}

export function respuestaPdf(bytes: Uint8Array, nombre: string) {
  return new Response(bytes as unknown as BodyInit, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(nombrePdf(nombre))}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

const DIA = new Intl.DateTimeFormat("es-VE", { timeZone: "America/Caracas", day: "2-digit", month: "2-digit", year: "numeric" });
const MOMENTO = new Intl.DateTimeFormat("es-VE", { timeZone: "America/Caracas", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

/** Pie de cada página (spec-portal §4.4): confidencialidad, estado, versión, quién descargó, cuándo y el id de la bitácora. */
export function piePdf(o: { interno?: boolean; cliente: string | null; etiqueta: string; validadaEn?: string | null; quien: string | null; id: number | string }) {
  return [
    o.interno ? "Uso interno" : "Confidencial",
    o.validadaEn ? `Versión validada por el comité directivo el ${DIA.format(new Date(o.validadaEn))}` : null,
    o.cliente ? `Preparado para ${o.cliente} por Consultores UCAB` : "Consultores UCAB",
    o.etiqueta,
    `Descargado por ${o.quien ?? "—"} el ${MOMENTO.format(new Date())}`,
    `ID ${o.id}`,
  ].filter(Boolean).join(" · ");
}
