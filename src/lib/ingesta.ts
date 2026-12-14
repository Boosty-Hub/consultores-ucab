/**
 * Ingesta del JSON exportado por Fireflies: normaliza, valida antes de gastar IA y anonimiza.
 * Formato observado: [{ sentence, startTime "MM:SS" | "HH:MM:SS", endTime, speaker_name, speaker_id }].
 * `speaker_name` trae el nombre del dueño de la cuenta (dato personal y mal atribuido): se descarta.
 */

export type SegmentoCrudo = { idx: number; inicio_s: number; fin_s: number; hablante: string; texto: string };
export type Hablante = { id: string; etiqueta: string; rol: "E" | "C" | "O" | null; palabras: number; segundos: number; muestra: string[] };
export type Validacion = {
  ok: boolean;
  motivos: string[];
  metricas: { segmentos: number; palabras: number; duracion_min: number; palabras_por_min: number; cobertura_voz: number; r_es: number };
};

const ES = new Set("de la que el en y a los se del las un por con no una su para es al lo como más pero sus le ya o este sí porque esta entre cuando muy sin sobre también me hasta hay donde quien desde todo nos durante todos uno les ni contra otros ese eso ante ellos e esto mí antes algunos qué unos yo otro otras otra él tanto esa estos mucho quienes nada muchos cual poco ella estar estas algunas algo nosotros mi mis tú te ti tu tus ellas nosotras vosotros os mío mía tuyo suyo nuestro vamos tenemos entonces bueno claro digamos o sea pues".split(" "));
const EN = new Set("the of and to in is you that it he was for on are as with his they i at be this have from or one had by but not what all were we when your can said there use an each which she do how their if will up other about out many then them these so some her would make like him into time has look two more write go see number no way could people my than first water been call who oil its now find long down day did get come made may part okay yeah right".split(" "));

export function aSegundos(t: unknown): number {
  if (typeof t === "number") return Math.round(t);
  const s = String(t ?? "").trim();
  const partes = s.split(":").map((x) => Number(x));
  if (partes.some((n) => Number.isNaN(n))) return 0;
  return partes.reduce((acc, n) => acc * 60 + n, 0);
}

function palabras(t: string): string[] {
  return t.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").match(/[a-zñ]+/g) ?? [];
}

/** Parsea el JSON y devuelve segmentos ya sin nombres, hablantes con etiqueta S1..Sn y los nombres descartados (para anonimizar el texto). */
export function parsearFireflies(json: unknown): { segmentos: SegmentoCrudo[]; hablantes: Hablante[]; nombresDescartados: string[] } {
  const lista = Array.isArray(json) ? json : Array.isArray((json as { sentences?: unknown })?.sentences) ? (json as { sentences: unknown[] }).sentences : null;
  if (!lista) throw new Error("El archivo no tiene el formato de exportación de Fireflies (una lista de frases).");
  const etiquetas = new Map<string, string>();
  const nombres = new Set<string>();
  const segmentos: SegmentoCrudo[] = [];
  lista.forEach((raw, i) => {
    const r = raw as Record<string, unknown>;
    const texto = String(r.sentence ?? r.text ?? "").trim();
    if (!texto) return;
    const sid = String(r.speaker_id ?? r.speaker ?? "0");
    if (!etiquetas.has(sid)) etiquetas.set(sid, `S${etiquetas.size + 1}`);
    if (typeof r.speaker_name === "string" && r.speaker_name.trim() && !GENERICO.test(r.speaker_name.trim())) nombres.add(r.speaker_name.trim());
    const inicio = aSegundos(r.startTime ?? r.start_time);
    const fin = Math.max(inicio, aSegundos(r.endTime ?? r.end_time));
    segmentos.push({ idx: i, inicio_s: inicio, fin_s: fin, hablante: etiquetas.get(sid)!, texto });
  });
  segmentos.forEach((s, i) => (s.idx = i + 1));
  const hablantes: Hablante[] = [...etiquetas.values()].map((et) => {
    const suyos = segmentos.filter((s) => s.hablante === et);
    return {
      id: et,
      etiqueta: et,
      rol: null,
      palabras: suyos.reduce((a, s) => a + palabras(s.texto).length, 0),
      segundos: suyos.reduce((a, s) => a + (s.fin_s - s.inicio_s), 0),
      muestra: suyos.slice(0, 3).map((s) => s.texto.slice(0, 140)),
    };
  });
  return { segmentos, hablantes, nombresDescartados: [...nombres] };
}

// ───────────── Transcripciones en texto (otras plataformas): .txt, .docx, .vtt, .srt ─────────────

export type FormatoTranscripcion = "fireflies_json" | "texto" | "docx" | "vtt" | "srt";

/** Formato según la extensión del archivo. */
export function formatoDe(nombre: string): FormatoTranscripcion | null {
  const ext = nombre.toLowerCase().split(".").pop() ?? "";
  return ({ json: "fireflies_json", txt: "texto", md: "texto", docx: "docx", vtt: "vtt", srt: "srt" } as const)[ext as "json"] ?? null;
}

const HORA = String.raw`\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d{1,3})?`;
// Etiqueta de hablante: empieza en letra, sin dos puntos ni dígitos sueltos, hasta 6 palabras.
const QUIEN = String.raw`[\p{L}][\p{L}\p{M}.'’\- ]{0,48}?(?: \d{1,2})?`;
const RE = {
  rango: new RegExp(String.raw`^(${HORA})\s*-->\s*(${HORA})`),
  vtt_voz: /^<v(?:\.[^ >]*)?\s+([^>]+)>(.*?)(?:<\/v>)?$/u,
  // [00:01:02] Nombre: texto  ·  00:01:02 - Nombre: texto
  horaQuienTexto: new RegExp(String.raw`^\[?(${HORA})\]?\s*[-–]?\s*(${QUIEN})\s*:\s+(.+)$`, "u"),
  // Nombre (00:01:02): texto  ·  Nombre 00:01 - texto
  quienHoraTexto: new RegExp(String.raw`^(${QUIEN})\s*[(\[]?(${HORA})[)\]]?\s*[:\-–]\s+(.+)$`, "u"),
  // Cabeceras sin texto: «Nombre  00:01» o «[00:01] Nombre» (Otter, Fireflies .docx, Meet)
  quienHora: new RegExp(String.raw`^(${QUIEN})\s*[(\[]?(${HORA})[)\]]?\s*:?$`, "u"),
  horaQuien: new RegExp(String.raw`^\[?(${HORA})\]?\s*[-–]?\s*(${QUIEN})\s*:?$`, "u"),
  // Nombre: texto (sin hora)
  quienTexto: new RegExp(String.raw`^(${QUIEN}):\s+(.+)$`, "u"),
  soloHora: new RegExp(String.raw`^\[?(${HORA})\]?$`),
};
const GENERICO = /^(speaker|hablante|interlocutor|orador|participante|persona|unknown|desconocido|s)\s*\d*$/i;

/** Segundos desde «HH:MM:SS(.mmm)» o «MM:SS». */
function segundosDe(t: string) {
  return aSegundos(t.replace(/[.,]\d+$/, ""));
}

/**
 * Parsea una transcripción en texto plano (exportada de Fireflies, Teams, Meet, Zoom, Otter, Word…).
 * Reconoce hablante y hora en la misma línea o como cabecera; las líneas sin marca continúan el turno anterior.
 * Los nombres de hablante se descartan (S1, S2…) y se devuelven para anonimizar el texto.
 */
export function parsearTexto(texto: string): { segmentos: SegmentoCrudo[]; hablantes: Hablante[]; nombresDescartados: string[]; conHoras: boolean } {
  const lineas = texto.replace(/^﻿/, "").replace(/\r\n?/g, "\n").split("\n").map((l) => l.trim());
  type Turno = { quien: string | null; inicio: number | null; fin: number | null; partes: string[] };
  const turnos: Turno[] = [];
  let actual: Turno | null = null;
  let horaPendiente: { inicio: number; fin: number | null } | null = null;
  const abrir = (quien: string | null, inicio: number | null, fin: number | null = null) => {
    actual = { quien, inicio, fin, partes: [] };
    turnos.push(actual);
    return actual;
  };
  // Primera pasada: una etiqueta solo cuenta como hablante si se repite (evita tomar «Los procesos son tres: …» por un nombre).
  const frecuencia = new Map<string, number>();
  const candidata = (l: string): string | null => {
    const m = l.match(RE.horaQuienTexto) ?? l.match(RE.horaQuien);
    if (m) return m[2].trim();
    const n = l.match(RE.quienHoraTexto) ?? l.match(RE.quienHora) ?? l.match(RE.quienTexto);
    return n ? n[1].trim() : null;
  };
  for (const l of lineas) {
    const c = candidata(l);
    if (c) frecuencia.set(c.toLowerCase(), (frecuencia.get(c.toLowerCase()) ?? 0) + 1);
  }
  // Un nombre propio («Ana Pérez») necesita una aparición menos que una etiqueta cualquiera.
  const nombrePropio = (q: string) => { const w = q.split(/\s+/); return w.length <= 4 && w.every((x) => /^\p{Lu}/u.test(x)); };
  const esHablante = (q: string, minimo: number) => {
    const n = frecuencia.get(q.toLowerCase()) ?? 0;
    return q.split(/\s+/).length <= 6 && (GENERICO.test(q) || n >= minimo || (nombrePropio(q) && n >= minimo - 1));
  };

  for (const l of lineas) {
    if (!l || l === "WEBVTT" || /^NOTE\b/.test(l) || /^\d+$/.test(l)) continue; // índices de SRT y cabeceras de VTT
    let m: RegExpMatchArray | null;
    if ((m = l.match(RE.rango))) { horaPendiente = { inicio: segundosDe(m[1]), fin: segundosDe(m[2]) }; continue; }
    if ((m = l.match(RE.vtt_voz))) {
      abrir(m[1].trim(), horaPendiente?.inicio ?? null, horaPendiente?.fin ?? null).partes.push(m[2].trim());
      horaPendiente = null;
      continue;
    }
    if ((m = l.match(RE.horaQuienTexto)) && esHablante(m[2].trim(), 2)) { abrir(m[2].trim(), segundosDe(m[1])).partes.push(m[3]); continue; }
    if ((m = l.match(RE.quienHoraTexto)) && esHablante(m[1].trim(), 2)) { abrir(m[1].trim(), segundosDe(m[2])).partes.push(m[3]); continue; }
    if ((m = l.match(RE.quienHora)) && esHablante(m[1].trim(), 2)) { abrir(m[1].trim(), segundosDe(m[2])); continue; }
    if ((m = l.match(RE.horaQuien)) && esHablante(m[2].trim(), 2)) { abrir(m[2].trim(), segundosDe(m[1])); continue; }
    if ((m = l.match(RE.soloHora))) { horaPendiente = { inicio: segundosDe(m[1]), fin: null }; continue; }
    if ((m = l.match(RE.quienTexto)) && esHablante(m[1].trim(), horaPendiente ? 2 : 3)) {
      abrir(m[1].trim(), horaPendiente?.inicio ?? null, horaPendiente?.fin ?? null).partes.push(m[2]);
      horaPendiente = null;
      continue;
    }
    // Texto suelto: continúa el turno abierto (o abre uno sin hablante). En SRT/VTT cada bloque es un turno nuevo.
    const t: Turno = (horaPendiente || !actual) ? abrir((actual as Turno | null)?.quien ?? null, horaPendiente?.inicio ?? null, horaPendiente?.fin ?? null) : (actual as Turno);
    horaPendiente = null;
    t.partes.push(l.replace(/<[^>]+>/g, ""));
  }
  const utiles = turnos.filter((t) => t.partes.join(" ").trim());
  const conHoras = utiles.some((t) => t.inicio !== null && t.inicio > 0);
  const etiquetas = new Map<string, string>();
  const nombres = new Set<string>();
  const segmentos: SegmentoCrudo[] = utiles.map((t, i) => {
    const clave = (t.quien ?? "?").toLowerCase();
    if (!etiquetas.has(clave)) etiquetas.set(clave, `S${etiquetas.size + 1}`);
    if (t.quien && !GENERICO.test(t.quien)) nombres.add(t.quien);
    const inicio = conHoras ? (t.inicio ?? 0) : 0;
    const siguiente = utiles[i + 1]?.inicio;
    const fin = conHoras ? Math.max(inicio, t.fin ?? siguiente ?? inicio) : 0;
    return { idx: i + 1, inicio_s: inicio, fin_s: fin, hablante: etiquetas.get(clave)!, texto: t.partes.join(" ").replace(/\s+/g, " ").trim() };
  });
  const hablantes: Hablante[] = [...etiquetas.values()].map((et) => {
    const suyos = segmentos.filter((s) => s.hablante === et);
    return {
      id: et, etiqueta: et, rol: null,
      palabras: suyos.reduce((a, s) => a + palabras(s.texto).length, 0),
      segundos: suyos.reduce((a, s) => a + (s.fin_s - s.inicio_s), 0),
      muestra: suyos.slice(0, 3).map((s) => s.texto.slice(0, 140)),
    };
  });
  return { segmentos, hablantes, nombresDescartados: [...nombres], conHoras };
}

export const UMBRALES = { r_es_min: 0.6, ppm_min: 40, cobertura_min: 0.25, duracion_min_min: 5, palabras_min_sin_horas: 800 };

/** Validación para transcripciones sin marcas de tiempo: solo idioma y extensión mínima. */
export function validarSinHoras(segmentos: SegmentoCrudo[]): Validacion {
  const v = validar(segmentos);
  const motivos = v.motivos.filter((m) => m.includes("español") || m.includes("no tiene frases"));
  if (v.metricas.palabras < UMBRALES.palabras_min_sin_horas)
    motivos.push(`La transcripción tiene solo ${v.metricas.palabras} palabras. Verifica que sea el archivo completo.`);
  return { ok: motivos.length === 0, motivos, metricas: { ...v.metricas, duracion_min: 0, palabras_por_min: 0, cobertura_voz: 0 } };
}

export function validar(segmentos: SegmentoCrudo[]): Validacion {
  const todas = segmentos.flatMap((s) => palabras(s.texto));
  const es = todas.filter((w) => ES.has(w)).length;
  const en = todas.filter((w) => EN.has(w)).length;
  const r_es = es + en === 0 ? 0 : es / (es + en);
  const fin = segmentos.reduce((m, s) => Math.max(m, s.fin_s), 0);
  const ini = segmentos.reduce((m, s) => Math.min(m, s.inicio_s), Number.MAX_SAFE_INTEGER);
  const duracion = Math.max(0, fin - (Number.isFinite(ini) ? ini : 0));
  const voz = segmentos.reduce((a, s) => a + Math.max(0, s.fin_s - s.inicio_s), 0);
  const duracion_min = duracion / 60;
  const ppm = duracion_min > 0 ? todas.length / duracion_min : 0;
  const cobertura = duracion > 0 ? Math.min(1, voz / duracion) : 0;
  const motivos: string[] = [];
  if (segmentos.length === 0) motivos.push("El archivo no tiene frases.");
  if (r_es < UMBRALES.r_es_min)
    motivos.push(`La transcripción no parece estar en español (índice ${r_es.toFixed(2)}). Configura Fireflies en español y vuelve a exportar.`);
  if (duracion_min >= 1 && ppm < UMBRALES.ppm_min)
    motivos.push(`Muy pocas palabras por minuto (${ppm.toFixed(1)}). La transcripción parece incompleta: revisa la grabación o vuelve a exportar.`);
  if (duracion_min >= 1 && cobertura < UMBRALES.cobertura_min)
    motivos.push(`Solo hay voz transcrita en el ${(cobertura * 100).toFixed(0)} % del tiempo. Falta la mayor parte de la conversación.`);
  if (duracion_min < UMBRALES.duracion_min_min) motivos.push(`La grabación dura ${duracion_min.toFixed(1)} minutos. Verifica que sea el archivo correcto.`);
  return {
    ok: motivos.length === 0,
    motivos,
    metricas: {
      segmentos: segmentos.length,
      palabras: todas.length,
      duracion_min: Number(duracion_min.toFixed(1)),
      palabras_por_min: Number(ppm.toFixed(1)),
      cobertura_voz: Number(cobertura.toFixed(3)),
      r_es: Number(r_es.toFixed(3)),
    },
  };
}

function escaparRegex(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Reemplaza nombres conocidos (nombre completo y cada parte de 3+ letras) por su reemplazo. */
export function anonimizar(texto: string, terminos: { termino: string; reemplazo: string }[]): string {
  let out = texto;
  const expandidos: { termino: string; reemplazo: string }[] = [];
  for (const t of terminos) {
    expandidos.push(t);
    for (const parte of t.termino.split(/\s+/)) if (parte.length >= 4) expandidos.push({ termino: parte, reemplazo: t.reemplazo });
  }
  expandidos.sort((a, b) => b.termino.length - a.termino.length);
  for (const { termino, reemplazo } of expandidos) {
    out = out.replace(new RegExp(`(?<![\\p{L}])${escaparRegex(termino)}(?![\\p{L}])`, "giu"), reemplazo);
  }
  return out;
}

export function mmss(seg: number): string {
  const h = Math.floor(seg / 3600), m = Math.floor((seg % 3600) / 60), s = seg % 60;
  return (h ? `${h}:${String(m).padStart(2, "0")}` : `${m}`) + `:${String(s).padStart(2, "0")}`;
}
