/// <reference lib="deno.ns" />
// Edge Function «sintesis»: resumen general de todas las entrevistas de un proyecto a partir de sus minutas vigentes.
// Cada tema, coincidencia o tensión debe citar los códigos de entrevista de donde sale; los códigos que no existen
// se descartan (sin fuente no hay afirmación). Responde de inmediato y trabaja en segundo plano.
// Secretos: ANTHROPIC_API_KEY, MODELO_SINTESIS (opcional). SUPABASE_URL y las claves las inyecta Supabase.
import Anthropic from "npm:@anthropic-ai/sdk@1.13.0";
import { betaZodOutputFormat } from "npm:@anthropic-ai/sdk@1.13.0/helpers/beta/zod";
import { z } from "npm:zod@4.6.7";
import { createClient } from "npm:@supabase/supabase-js@2.119.2";

const MODELO = Deno.env.get("MODELO_SINTESIS") ?? "claude-opus-5-5";
const URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const PROMPT_BASE = `Eres analista senior de un equipo de consultoría organizacional. Recibes las minutas de varias entrevistas en profundidad de un mismo proyecto y produces un resumen general para uso interno del equipo.

Reglas:
- Trabaja solo con lo que dicen las minutas. No inventes datos, cifras ni nombres.
- Cada tema, coincidencia, divergencia o tensión indica los códigos de entrevista que lo sostienen (p. ej. «ABC-E03»), tal como aparecen en el encabezado de cada minuta.
- Nunca escribas nombres de personas: refiérete al cargo, al área o al código de la entrevista.
- Distingue lo que varias entrevistas confirman (patrón) de lo que menciona una sola (señal a verificar).
- Señala los vacíos: áreas o temas del alcance sobre los que todavía no hay evidencia.
- Lenguaje sobrio e institucional, en español.`;

function esquema(dims: string[]) {
  const DIM = z.enum((dims.length ? dims : ["estrategia", "estructura", "gobernanza", "procesos", "sistemas", "talento"]) as [string, ...string[]]);
  const Codigos = z.array(z.string());
  return z.object({
    resumen_ejecutivo: z.string(),
    temas: z.array(z.object({
      titulo: z.string(),
      descripcion: z.string(),
      dimension: DIM,
      tipo: z.enum(["brecha", "duplicidad", "vacio", "cuello_botella", "tension", "fortaleza"]),
      fuerza: z.enum(["patron", "senal"]),
      entrevistas: Codigos,
    })),
    coincidencias: z.array(z.object({ texto: z.string(), entrevistas: Codigos })),
    divergencias: z.array(z.object({ tema: z.string(), posiciones: z.array(z.object({ entrevista: z.string(), postura: z.string() })) })),
    tensiones: z.array(z.object({ tema: z.string(), descripcion: z.string(), entrevistas: Codigos })),
    vacios: z.array(z.string()),
    preguntas_siguientes: z.array(z.object({ pregunta: z.string(), dirigida_a: z.string() })),
    alertas: z.array(z.string()),
  });
}
type Sintesis = z.infer<ReturnType<typeof esquema>>;

function escaparRegex(s: string) { return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }

/** Deja solo los códigos de entrevista que entraron en la síntesis y descarta lo que queda sin fuente. */
function verificar(s: Sintesis, validos: Set<string>, nombres: string[]) {
  const limpia = structuredClone(s);
  const conteo: Record<string, { total: number; conservados: number }> = {};
  const filtrar = <T extends { entrevistas: string[] }>(k: string, arr: T[]) => {
    const out = arr.map((x) => ({ ...x, entrevistas: [...new Set(x.entrevistas.map((c) => c.trim().toUpperCase()).filter((c) => validos.has(c)))] })).filter((x) => x.entrevistas.length > 0);
    conteo[k] = { total: arr.length, conservados: out.length };
    return out;
  };
  limpia.temas = filtrar("temas", limpia.temas);
  limpia.coincidencias = filtrar("coincidencias", limpia.coincidencias);
  limpia.tensiones = filtrar("tensiones", limpia.tensiones);
  limpia.divergencias = limpia.divergencias
    .map((d) => ({ ...d, posiciones: d.posiciones.map((p) => ({ ...p, entrevista: p.entrevista.trim().toUpperCase() })).filter((p) => validos.has(p.entrevista)) }))
    .filter((d) => d.posiciones.length >= 2);
  conteo.divergencias = { total: s.divergencias.length, conservados: limpia.divergencias.length };
  // Los nombres se ocultan en pantalla según el proyecto; aquí solo se avisa si aparecen.
  const texto = JSON.stringify(limpia);
  const alertas: string[] = [];
  for (const n of nombres) {
    const re = new RegExp(`(?<![\\p{L}])${escaparRegex(n)}(?![\\p{L}])`, "iu");
    if (n.length >= 3 && re.test(texto)) alertas.push("el resumen menciona nombres de personas");
  }
  return { sintesis: limpia, verificacion: { elementos: conteo, alertas: [...new Set(alertas)] } };
}

type Min = { entrevista_id: string; version: number; estado: string; origen: string; contenido: Record<string, unknown> };

function minutaComoTexto(cab: string, c: Record<string, unknown>) {
  const l: string[] = [cab];
  const lista = (t: string, xs: unknown, f: (x: Record<string, unknown>) => string) => {
    if (Array.isArray(xs) && xs.length) l.push(`${t}:`, ...xs.map((x) => `- ${f(x as Record<string, unknown>)}`));
  };
  if (c.resumen) l.push(`Resumen: ${c.resumen}`);
  if (c.notas_equipo) l.push(`Lectura del equipo: ${c.notas_equipo}`);
  lista("Hallazgos", c.hallazgos, (x) => `[${x.dimension}/${x.tipo}] ${x.afirmacion}`);
  lista("Procesos", c.procesos, (x) => `${x.nombre}: ${x.comentario}`);
  lista("Sistemas", c.sistemas, (x) => `${x.nombre}: ${x.comentario}`);
  lista("Tensiones", c.tensiones, (x) => `${x.tema}: ${x.descripcion}`);
  lista("Actores", c.actores, (x) => `${x.rol}: ${x.relevancia}`);
  lista("Pendientes", c.pendientes, (x) => String(x));
  return l.join("\n");
}

async function procesar(sintesisId: string) {
  const db = createClient(URL, SERVICE, { auth: { persistSession: false } });
  const ev = db.schema("evidencia");
  const { data: sin } = await ev.from("sintesis").select("id, proyecto_id").eq("id", sintesisId).single();
  if (!sin) return;
  const { data: ejec } = await db.schema("ia").from("ejecucion").insert({ proyecto_id: sin.proyecto_id, tarea: "sintesis", objeto_id: sin.id, modelo: MODELO }).select("id").single();
  try {
    const [{ data: proy }, { data: ents }, { data: mins }, { data: dic }, { data: plantilla }] = await Promise.all([
      db.schema("core").from("proyecto").select("nombre, objetivo, alcance, fuera_alcance, reglas_discurso, config").eq("id", sin.proyecto_id).single(),
      ev.from("entrevista").select("id, codigo, area, nivel, estado").eq("proyecto_id", sin.proyecto_id).neq("estado", "cancelada").order("codigo"),
      ev.from("minuta").select("entrevista_id, version, estado, origen, contenido").eq("proyecto_id", sin.proyecto_id).in("estado", ["revisada", "borrador"]).order("version", { ascending: false }),
      ev.from("diccionario_nombre").select("termino").eq("proyecto_id", sin.proyecto_id),
      db.schema("ia").from("plantilla_prompt").select("texto, version").eq("clave", "sintesis").eq("activa", true).or(`proyecto_id.eq.${sin.proyecto_id},proyecto_id.is.null`).order("proyecto_id", { nullsFirst: false }).limit(1).maybeSingle(),
    ]);
    if (!proy) throw new Error("No se encontró el proyecto.");
    // Minuta vigente por entrevista: la revisada más reciente; si no hay, el borrador más reciente.
    const vigente = new Map<string, Min>();
    for (const m of (mins ?? []) as Min[]) {
      const ya = vigente.get(m.entrevista_id);
      if (!ya || (ya.estado !== "revisada" && m.estado === "revisada")) vigente.set(m.entrevista_id, m);
    }
    const insumos = (ents ?? []).filter((e) => vigente.has(e.id)).map((e) => ({ e, m: vigente.get(e.id)! }))
      .filter(({ m }) => String(m.contenido?.resumen ?? "").trim() || (Array.isArray(m.contenido?.hallazgos) && (m.contenido.hallazgos as unknown[]).length));
    if (insumos.length < 2) throw new Error("Hacen falta al menos dos entrevistas con minuta para un resumen general.");
    const sinMinuta = (ents ?? []).filter((e) => !vigente.has(e.id)).map((e) => `${e.codigo} (${e.area ?? "área sin indicar"}, ${e.estado})`);
    const dims = ((proy.config as { dimensiones?: string[] })?.dimensiones ?? []).filter(Boolean);
    const contexto = [
      `Proyecto: ${proy.nombre}. Objetivo: ${proy.objetivo ?? ""}`,
      `Alcance:\n- ${(proy.alcance ?? []).join("\n- ")}`,
      `Fuera de alcance:\n- ${(proy.fuera_alcance ?? []).join("\n- ")}`,
      `Reglas de discurso:\n- ${(proy.reglas_discurso ?? []).join("\n- ")}`,
      `Dimensiones del diagnóstico: ${dims.join(", ")}`,
      sinMinuta.length ? `Entrevistas del plan todavía sin minuta: ${sinMinuta.join("; ")}` : "",
    ].filter(Boolean).join("\n\n");
    const cuerpo = insumos.map(({ e, m }) => minutaComoTexto(`### ${e.codigo} · área: ${e.area ?? "sin indicar"} · nivel: ${e.nivel ?? "sin indicar"} · minuta v${m.version} (${m.estado}, ${m.origen})`, m.contenido)).join("\n\n");

    const client = new Anthropic();
    const resp = await client.beta.messages.parse({
      model: MODELO,
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "medium", format: betaZodOutputFormat(esquema(dims)) },
      system: plantilla?.texto ?? PROMPT_BASE,
      messages: [{ role: "user", content: `${contexto}\n\n<minutas>\n${cuerpo}\n</minutas>\n\nGenera el resumen general de las entrevistas.` }],
    });
    if (resp.stop_reason === "refusal") throw new Error("El modelo declinó procesar las minutas.");
    if (resp.stop_reason === "max_tokens") throw new Error("El resumen quedó truncado por longitud. Reintenten.");
    if (!resp.parsed_output) throw new Error("La respuesta no cumplió el formato del resumen general.");

    const validos = new Set(insumos.map(({ e }) => e.codigo.toUpperCase()));
    const nombres = ((dic ?? []) as Array<{ termino: string }>).map((d) => d.termino);
    const { sintesis, verificacion } = verificar(resp.parsed_output, validos, nombres);
    await ev.from("sintesis").update({
      estado: "borrador", contenido: sintesis, verificacion, modelo: resp.model, error: null,
      insumos: insumos.map(({ e, m }) => ({ codigo: e.codigo, version: m.version, estado: m.estado })),
    }).eq("id", sin.id);
    await db.schema("ia").from("ejecucion").update({ estado: "ok", tokens_entrada: resp.usage.input_tokens, tokens_salida: resp.usage.output_tokens, terminado_en: new Date().toISOString() }).eq("id", ejec?.id);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await ev.from("sintesis").update({ estado: "error", error: msg.slice(0, 500) }).eq("id", sin.id);
    await db.schema("ia").from("ejecucion").update({ estado: "error", error: msg.slice(0, 500), terminado_en: new Date().toISOString() }).eq("id", ejec?.id);
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const { sintesis_id, comprobar } = await req.json();
    if (comprobar) return new Response(JSON.stringify({ ia: !!Deno.env.get("ANTHROPIC_API_KEY") }), { status: 200, headers: { ...cors, "Content-Type": "application/json" } });
    if (!sintesis_id) return new Response(JSON.stringify({ error: "sintesis_id requerido" }), { status: 400, headers: cors });
    const usuario = createClient(URL, ANON, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } }, auth: { persistSession: false } });
    const { data } = await usuario.schema("evidencia").from("sintesis").select("id").eq("id", sintesis_id).maybeSingle();
    if (!data) return new Response(JSON.stringify({ error: "sin acceso" }), { status: 403, headers: cors });
    if (!Deno.env.get("ANTHROPIC_API_KEY")) return new Response(JSON.stringify({ error: "Falta ANTHROPIC_API_KEY en los secretos" }), { status: 503, headers: cors });
    // @ts-ignore EdgeRuntime existe en Supabase
    EdgeRuntime.waitUntil(procesar(sintesis_id));
    return new Response(JSON.stringify({ ok: true }), { status: 202, headers: { ...cors, "Content-Type": "application/json" } });
  } catch (e) {
    return new Response(JSON.stringify({ error: String(e) }), { status: 500, headers: cors });
  }
});
