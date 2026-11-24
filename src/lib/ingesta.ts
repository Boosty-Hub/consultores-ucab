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
    if (typeof r.speaker_name === "string" && r.speaker_name.trim()) nombres.add(r.speaker_name.trim());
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

export const UMBRALES = { r_es_min: 0.6, ppm_min: 40, cobertura_min: 0.25, duracion_min_min: 5 };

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
