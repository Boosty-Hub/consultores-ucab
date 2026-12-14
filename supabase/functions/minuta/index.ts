/// <reference lib="deno.ns" />
// Edge Function «minuta»: genera la minuta interna de una entrevista con Claude, verifica cada cita contra la
// transcripción y guarda el resultado. Responde de inmediato y trabaja en segundo plano (EdgeRuntime.waitUntil).
// Secretos: ANTHROPIC_API_KEY, MODELO_MINUTA (opcional). SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY los inyecta Supabase.
import Anthropic from "npm:@anthropic-ai/sdk@1.13.0";
import { betaZodOutputFormat } from "npm:@anthropic-ai/sdk@1.13.0/helpers/beta/zod";
import { z } from "npm:zod@4.6.7";
import { createClient } from "npm:@supabase/supabase-js@2.119.2";

const MODELO = Deno.env.get("MODELO_MINUTA") ?? "claude-opus-5-5";
const URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;

// Las dimensiones las define cada proyecto (config.dimensiones); estas son las de reserva.
const DIM_BASE = ["estrategia", "estructura", "gobernanza", "procesos", "sistemas", "talento"] as const;
const Cita = { cita: z.string(), segmento: z.number().int() };

function esquemaMinuta(dims: string[]) {
  const DIM = z.enum((dims.length ? dims : [...DIM_BASE]) as [string, ...string[]]);
  return z.object({
  resumen: z.string(),
  hallazgos: z.array(z.object({
    dimension: DIM,
    tipo: z.enum(["brecha", "duplicidad", "vacio", "cuello_botella", "tension", "fortaleza"]),
    afirmacion: z.string(),
    sensible: z.boolean(),
    ...Cita,
  })),
  actores: z.array(z.object({ rol: z.string(), relevancia: z.string(), ...Cita })),
  procesos: z.array(z.object({ nombre: z.string(), comentario: z.string(), ...Cita })),
  sistemas: z.array(z.object({ nombre: z.string(), comentario: z.string(), ...Cita })),
  fechas: z.array(z.object({ fecha_o_periodo: z.string(), contexto: z.string(), ...Cita })),
  tensiones: z.array(z.object({ tema: z.string(), descripcion: z.string(), ...Cita })),
  tono: z.array(z.object({ bloque: z.string(), semaforo: z.enum(["verde", "ambar", "rojo"]), justificacion: z.string(), ...Cita })),
  recomendaciones: z.array(z.object({ texto: z.string(), prioridad: z.enum(["inmediata", "proxima_entrevista", "diagnostico"]) })),
  pendientes: z.array(z.string()),
  preguntas_para_documentos: z.array(z.string()),
  });
}
const Minuta = esquemaMinuta([...DIM_BASE]);
type MinutaT = z.infer<typeof Minuta>;

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

function norm(s: string) {
  return s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}
function mmss(seg: number) {
  const h = Math.floor(seg / 3600), m = Math.floor((seg % 3600) / 60), s = seg % 60;
  return (h ? `${h}:${String(m).padStart(2, "0")}` : `${m}`) + `:${String(s).padStart(2, "0")}`;
}
function escaparRegex(s: string) { return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }

type Seg = { idx: number; inicio_s: number; hablante: string; texto: string };

/** Verificación determinística: cada cita debe aparecer en su segmento (o en los vecinos ±2). Sin cita no hay afirmación. */
function verificar(m: MinutaT, segs: Seg[], vetado: string[], nombres: string[]) {
  const porIdx = new Map(segs.map((s) => [s.idx, s]));
  const listas = ["hallazgos", "actores", "procesos", "sistemas", "fechas", "tensiones", "tono"] as const;
  const resultado: Record<string, { total: number; verificadas: number; descartadas: string[] }> = {};
  const limpio = structuredClone(m) as MinutaT;
  for (const k of listas) {
    const arr = (limpio[k] as Array<{ cita: string; segmento: number; verificada?: boolean; inicio?: string }>);
    const descartadas: string[] = [];
    const conservadas = arr.filter((item) => {
      const c = norm(item.cita);
      if (!c) { descartadas.push("(sin cita)"); return false; }
      for (let d = -2; d <= 2; d++) {
        const s = porIdx.get(item.segmento + d);
        if (s && norm(s.texto).includes(c)) {
          item.segmento = s.idx;
          item.verificada = true;
          item.inicio = mmss(s.inicio_s);
          return true;
        }
      }
      descartadas.push(item.cita.slice(0, 80));
      return false;
    });
    resultado[k] = { total: arr.length, verificadas: conservadas.length, descartadas };
    (limpio as Record<string, unknown>)[k] = conservadas;
  }
  // Vocabulario vetado y nombres: se reemplazan y se avisa.
  let texto = JSON.stringify(limpio);
  const alertas: string[] = [];
  for (const v of vetado) {
    const re = new RegExp(escaparRegex(v), "gi");
    if (re.test(texto)) { alertas.push(`vocabulario vetado: «${v}»`); texto = texto.replace(re, "[revisar redacción]"); }
  }
  // Los nombres no se reemplazan aquí: las citas deben coincidir con la transcripción guardada. La pantalla los oculta
  // si el proyecto lo pide (config.ocultar_nombres). Solo se avisa.
  for (const n of nombres) {
    const re = new RegExp(`(?<![\\p{L}])${escaparRegex(n)}(?![\\p{L}])`, "iu");
    if (n.length >= 3 && re.test(texto)) alertas.push("la minuta menciona nombres de personas");
  }
  return { minuta: JSON.parse(texto) as MinutaT, verificacion: { citas: resultado, alertas: [...new Set(alertas)] } };
}

async function procesar(minutaId: string) {
  const db = createClient(URL, SERVICE, { auth: { persistSession: false } });
  const ev = db.schema("evidencia");
  const { data: min } = await ev.from("minuta").select("id, entrevista_id, proyecto_id, version").eq("id", minutaId).single();
  if (!min) return;
  const { data: ejec } = await db.schema("ia").from("ejecucion").insert({ proyecto_id: min.proyecto_id, tarea: "minuta", objeto_id: min.id, modelo: MODELO }).select("id").single();
  try {
    const [{ data: ent }, { data: proy }, { data: dic }, { data: plantilla }, { data: ing }] = await Promise.all([
      ev.from("entrevista").select("codigo, area, nivel, serie").eq("id", min.entrevista_id).single(),
      db.schema("core").from("proyecto").select("nombre, objetivo, alcance, fuera_alcance, reglas_discurso, vocabulario_vetado, config").eq("id", min.proyecto_id).single(),
      ev.from("diccionario_nombre").select("termino").eq("proyecto_id", min.proyecto_id),
      db.schema("ia").from("plantilla_prompt").select("texto, version").eq("clave", "minuta").eq("activa", true).or(`proyecto_id.eq.${min.proyecto_id},proyecto_id.is.null`).order("proyecto_id", { nullsFirst: false }).limit(1).single(),
      ev.from("ingesta").select("id, hablantes").eq("entrevista_id", min.entrevista_id).eq("estado", "mapeada").order("creado_en", { ascending: false }).limit(1).single(),
    ]);
    if (!ing) throw new Error("No hay una transcripción con hablantes mapeados.");
    // Solo los segmentos de la carga vigente (las cargas anteriores quedan como historial).
    const { data: segs } = await ev.from("segmento").select("idx, inicio_s, hablante, texto").eq("ingesta_id", ing.id).order("idx").limit(5000);
    if (!ent || !proy || !segs?.length || !plantilla) throw new Error("Faltan datos de la entrevista (transcripción, proyecto o plantilla).");
    const roles = new Map<string, string>(((ing?.hablantes ?? []) as Array<{ etiqueta: string; rol: string | null }>).map((h) => [h.etiqueta, h.rol ?? "O"]));
    const nombreRol: Record<string, string> = { E: "Entrevistado", C: "Consultor", O: "Otro" };
    const transcripcion = (segs as Seg[]).map((s) => `[#${s.idx} ${mmss(s.inicio_s)} ${s.hablante}/${nombreRol[roles.get(s.hablante) ?? "O"]}] ${s.texto}`).join("\n");
    const contexto = [
      `Proyecto: ${proy.nombre}. Objetivo: ${proy.objetivo ?? ""}`,
      `Alcance:\n- ${(proy.alcance ?? []).join("\n- ")}`,
      `Fuera de alcance:\n- ${(proy.fuera_alcance ?? []).join("\n- ")}`,
      `Reglas de discurso:\n- ${(proy.reglas_discurso ?? []).join("\n- ")}`,
      `Dimensiones del diagnóstico: ${((proy.config as { dimensiones?: string[] })?.dimensiones ?? []).join(", ")}`,
      `Entrevista ${ent.codigo} · área: ${ent.area ?? "sin indicar"} · nivel: ${ent.nivel ?? "sin indicar"}`,
    ].join("\n\n");

    const client = new Anthropic();
    const resp = await client.beta.messages.parse({
      model: MODELO,
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "medium", format: betaZodOutputFormat(esquemaMinuta(((proy.config as { dimensiones?: string[] })?.dimensiones ?? []).filter(Boolean))) },
      system: plantilla.texto,
      messages: [{
        role: "user",
        content: `${contexto}\n\n<transcripcion>\n${transcripcion}\n</transcripcion>\n\nGenera la minuta. En cada elemento con cita, «segmento» es el número que aparece tras «#».`,
      }],
    });
    if (resp.stop_reason === "refusal") throw new Error("El modelo declinó procesar esta transcripción. Hagan la minuta manual.");
    if (resp.stop_reason === "max_tokens") throw new Error("La minuta quedó truncada por longitud. Reintenten.");
    const parsed = resp.parsed_output;
    if (!parsed) throw new Error("La respuesta no cumplió el formato de minuta.");

    const vetado = (proy.vocabulario_vetado ?? []) as string[];
    const nombres = ((dic ?? []) as Array<{ termino: string }>).map((d) => d.termino);
    const { minuta, verificacion } = verificar(parsed, segs as Seg[], vetado, nombres);

    await ev.from("minuta").update({ estado: "borrador", contenido: minuta, verificacion, modelo: resp.model, prompt_version: plantilla.version, error: null }).eq("id", min.id);
    await ev.from("entrevista").update({ estado: "minuta_borrador" }).eq("id", min.entrevista_id);
    await db.schema("ia").from("ejecucion").update({ estado: "ok", tokens_entrada: resp.usage.input_tokens, tokens_salida: resp.usage.output_tokens, terminado_en: new Date().toISOString() }).eq("id", ejec?.id);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await ev.from("minuta").update({ estado: "error", error: msg.slice(0, 500) }).eq("id", min.id);
    await ev.from("entrevista").update({ estado: "error_ia" }).eq("id", min.entrevista_id);
    await db.schema("ia").from("ejecucion").update({ estado: "error", error: msg.slice(0, 500), terminado_en: new Date().toISOString() }).eq("id", ejec?.id);
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const { minuta_id, comprobar } = await req.json();
    // Consulta sin efectos: ¿está configurada la IA? La plataforma pregunta antes de crear una versión de minuta.
    if (comprobar) return new Response(JSON.stringify({ ia: !!Deno.env.get("ANTHROPIC_API_KEY") }), { status: 200, headers: { ...cors, "Content-Type": "application/json" } });
    if (!minuta_id) return new Response(JSON.stringify({ error: "minuta_id requerido" }), { status: 400, headers: cors });
    // Autorización: el usuario debe poder leer la minuta con su propia sesión (RLS).
    const usuario = createClient(URL, ANON, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } }, auth: { persistSession: false } });
    const { data } = await usuario.schema("evidencia").from("minuta").select("id, estado").eq("id", minuta_id).maybeSingle();
    if (!data) return new Response(JSON.stringify({ error: "sin acceso" }), { status: 403, headers: cors });
    if (!Deno.env.get("ANTHROPIC_API_KEY")) return new Response(JSON.stringify({ error: "Falta ANTHROPIC_API_KEY en los secretos" }), { status: 503, headers: cors });
    // @ts-ignore EdgeRuntime existe en Supabase
    EdgeRuntime.waitUntil(procesar(minuta_id));
    return new Response(JSON.stringify({ ok: true }), { status: 202, headers: { ...cors, "Content-Type": "application/json" } });
  } catch (e) {
    return new Response(JSON.stringify({ error: String(e) }), { status: 500, headers: cors });
  }
});
