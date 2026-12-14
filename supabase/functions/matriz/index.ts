/// <reference lib="deno.ns" />
// Edge Function «matriz»: propone qué unidad ejecuta cada elemento sin hijos (normalmente subprocesos) de la fuente de
// procesos que manda, a partir de las funciones de las descripciones de cargo de las unidades que dependen de su dueño.
// Cada propuesta debe citar al menos un cargo de la unidad propuesta; lo que no cita o no existe se descarta.
// Solo propone: las asignaciones entran como «propuesta» y el equipo las confirma o descarta. Responde de inmediato.
// Secretos: ANTHROPIC_API_KEY, MODELO_MATRIZ (opcional). SUPABASE_URL y las claves las inyecta Supabase.
import Anthropic from "npm:@anthropic-ai/sdk@1.13.0";
import { betaZodOutputFormat } from "npm:@anthropic-ai/sdk@1.13.0/helpers/beta/zod";
import { z } from "npm:zod@4.6.7";
import { createClient } from "npm:@supabase/supabase-js@2.119.2";

const MODELO = Deno.env.get("MODELO_MATRIZ") ?? "claude-opus-5-5";
const URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type" };

const PROMPT = `Eres analista de procesos de un equipo de consultoría organizacional. Recibes los elementos de un macroproceso (con su dueño declarado) y las unidades candidatas que dependen de ese dueño, cada una con las funciones de sus descripciones de cargo.

Para cada elemento, indica qué unidad o unidades lo ejecutan en la práctica según esas funciones.
Reglas:
- Usa solo las unidades y cargos de la lista, con sus códigos (U…, C…). No inventes unidades.
- Cada unidad propuesta cita al menos un cargo suyo cuya función sostenga la propuesta.
- Si ninguna función sostiene un elemento, no lo asignes: déjalo fuera. Es mejor un vacío que una suposición.
- «ejecuta» es quien hace el trabajo; «participa» es quien aporta sin ser responsable de hacerlo.
- La razón, en una frase sobria en español, sin nombres de personas.`;

const Esquema = z.object({
  asignaciones: z.array(z.object({
    codigo: z.string(),
    unidades: z.array(z.object({ unidad: z.string(), rol: z.enum(["ejecuta", "participa"]), cargos: z.array(z.string()), razon: z.string() })),
  })),
});

type P = { id: string; padre_id: string | null; nivel: number; codigo: string; nombre: string; dueno_unidad_id: string | null; orden: number };
type U = { id: string; nombre: string; padre_id: string | null; activa: boolean };
type C = { id: string; titulo: string; unidad_id: string | null; funciones: string[] | null };

const norm = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const raices = (t: string) => new Set(norm(t).split(" ").filter((w) => w.length >= 4).map((w) => w.slice(0, 6)));

async function procesar(proyectoId: string, macroId: string | null) {
  const db = createClient(URL, SERVICE, { auth: { persistSession: false } });
  const pr = db.schema("procesos");
  const { data: fuente } = await pr.from("fuente").select("id").eq("proyecto_id", proyectoId).eq("manda", true).maybeSingle();
  if (!fuente) return;
  const { data: ejec } = await db.schema("ia").from("ejecucion").insert({ proyecto_id: proyectoId, tarea: "matriz", objeto_id: fuente.id, modelo: MODELO }).select("id").single();
  let entrada = 0, salida = 0;
  try {
    const ps: P[] = [];
    for (let d = 0; d < 20000; d += 1000) {
      const { data } = await pr.from("proceso").select("id, padre_id, nivel, codigo, nombre, dueno_unidad_id, orden").eq("fuente_id", fuente.id).order("id").range(d, d + 999);
      ps.push(...((data ?? []) as P[])); if ((data ?? []).length < 1000) break;
    }
    const [{ data: us }, { data: cs }] = await Promise.all([
      db.schema("org").from("unidad").select("id, nombre, padre_id, activa").eq("proyecto_id", proyectoId),
      db.schema("org").from("cargo").select("id, titulo, unidad_id, funciones").eq("proyecto_id", proyectoId).neq("estado", "descartado").limit(5000),
    ]);
    const unidades = ((us ?? []) as U[]).filter((u) => u.activa);
    const uNombre = new Map(unidades.map((u) => [u.id, u.nombre]));
    const hijosU = new Map<string, string[]>();
    for (const u of unidades) if (u.padre_id) hijosU.set(u.padre_id, [...(hijosU.get(u.padre_id) ?? []), u.id]);
    const bajo = (id: string) => { const o = [id]; for (let i = 0; i < o.length && o.length < 500; i++) o.push(...(hijosU.get(o[i]) ?? [])); return o; };
    const cargosDe = new Map<string, C[]>();
    for (const c of (cs ?? []) as C[]) if (c.unidad_id && (c.funciones ?? []).length) cargosDe.set(c.unidad_id, [...(cargosDe.get(c.unidad_id) ?? []), c]);
    const porId = new Map(ps.map((p) => [p.id, p]));
    const hijos = new Map<string, P[]>();
    for (const p of ps) if (p.padre_id) hijos.set(p.padre_id, [...(hijos.get(p.padre_id) ?? []), p]);
    const hojas = (id: string): P[] => { const h = hijos.get(id); return h ? h.sort((a, b) => a.orden - b.orden).flatMap((x) => hojas(x.id)) : [porId.get(id)!]; };
    const dueno = (p: P) => { let c: P | undefined = p, n = 0; while (c && n++ < 5) { if (c.dueno_unidad_id) return c.dueno_unidad_id; c = c.padre_id ? porId.get(c.padre_id) : undefined; } return null; };
    const ruta = (p: P) => { const r: string[] = []; let c: P | undefined = p, n = 0; while (c && n++ < 5) { r.unshift(c.nombre); c = c.padre_id ? porId.get(c.padre_id) : undefined; } return r.join(" › "); };
    const macros = ps.filter((p) => p.nivel === 0 && (!macroId || p.id === macroId)).sort((a, b) => a.orden - b.orden);
    const client = new Anthropic();

    for (const m of macros) {
      const elems = hojas(m.id).filter((h) => dueno(h));
      if (!elems.length) continue;
      // Unidades candidatas: las que dependen de los dueños del macroproceso y tienen cargos con funciones.
      const candidatas = [...new Set(elems.flatMap((e) => bajo(dueno(e)!)))].filter((u) => cargosDe.has(u)).slice(0, 60);
      if (!candidatas.length) continue;
      const uRef = new Map(candidatas.map((u, i) => [`U${i + 1}`, u]));
      const cRef = new Map<string, C>();
      const bloques = candidatas.map((u, i) => {
        const cs = (cargosDe.get(u) ?? []).slice(0, 8);
        const lineas = cs.map((c) => { const k = `C${cRef.size + 1}`; cRef.set(k, c); return `  ${k} ${c.titulo}:\n${(c.funciones ?? []).slice(0, 12).map((f) => `    - ${f.slice(0, 220)}`).join("\n")}`; });
        return `U${i + 1} ${uNombre.get(u)}\n${lineas.join("\n")}`;
      });
      const lista = elems.map((e) => `${e.codigo} ${ruta(e)} (dueño: ${uNombre.get(dueno(e)!) ?? "?"})`).join("\n");
      const resp = await client.beta.messages.parse({
        model: MODELO, max_tokens: 16000, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default",
        output_config: { effort: "medium", format: betaZodOutputFormat(Esquema) },
        system: PROMPT,
        messages: [{ role: "user", content: `<elementos>\n${lista}\n</elementos>\n\n<unidades>\n${bloques.join("\n\n")}\n</unidades>\n\nPropón quién ejecuta cada elemento.` }],
      });
      entrada += resp.usage.input_tokens; salida += resp.usage.output_tokens;
      if (resp.stop_reason === "refusal" || !resp.parsed_output) continue;
      const porCodigo = new Map(elems.map((e) => [e.codigo, e]));
      const filas: Record<string, unknown>[] = [];
      for (const a of resp.parsed_output.asignaciones) {
        const e = porCodigo.get(a.codigo.trim());
        if (!e) continue;
        const validas = new Set(bajo(dueno(e)!));
        for (const x of a.unidades) {
          const u = uRef.get(x.unidad.trim());
          if (!u || !validas.has(u)) continue;
          const citados = x.cargos.map((k) => cRef.get(k.trim())).filter((c): c is C => !!c && c.unidad_id === u);
          if (!citados.length) continue; // sin cita no hay propuesta
          const q = raices(`${e.nombre}`);
          const evidencia = citados.slice(0, 3).map((c) => {
            const mejor = (c.funciones ?? []).map((f) => ({ f, p: [...raices(f)].filter((w) => q.has(w)).length })).sort((a, b) => b.p - a.p)[0];
            return { cargo_id: c.id, titulo: c.titulo, texto: (mejor?.f ?? "").slice(0, 400) };
          });
          filas.push({ proyecto_id: proyectoId, proceso_id: e.id, unidad_id: u, rol: x.rol, origen: "ia", estado: "propuesta", evidencia, motivo: x.razon.slice(0, 1000) });
        }
      }
      const ids = elems.map((e) => e.id);
      for (let i = 0; i < ids.length; i += 200) await pr.from("asignacion").delete().in("proceso_id", ids.slice(i, i + 200)).eq("origen", "ia").eq("estado", "propuesta");
      if (filas.length) await pr.from("asignacion").upsert(filas, { onConflict: "proceso_id,unidad_id,rol", ignoreDuplicates: true });
    }
    await db.schema("ia").from("ejecucion").update({ estado: "ok", tokens_entrada: entrada, tokens_salida: salida, terminado_en: new Date().toISOString() }).eq("id", ejec?.id);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await db.schema("ia").from("ejecucion").update({ estado: "error", error: msg.slice(0, 500), tokens_entrada: entrada, tokens_salida: salida, terminado_en: new Date().toISOString() }).eq("id", ejec?.id);
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const { proyecto_id, macro_id, comprobar } = await req.json();
    if (comprobar) return new Response(JSON.stringify({ ia: !!Deno.env.get("ANTHROPIC_API_KEY") }), { status: 200, headers: { ...cors, "Content-Type": "application/json" } });
    if (!proyecto_id) return new Response(JSON.stringify({ error: "proyecto_id requerido" }), { status: 400, headers: cors });
    // Solo quien puede escribir en la matriz del proyecto (la RLS lo decide con su sesión).
    const usuario = createClient(URL, ANON, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } }, auth: { persistSession: false } });
    const { data: puede } = await usuario.schema("core").rpc("lee_evidencia", { p_proyecto: proyecto_id });
    if (!puede) return new Response(JSON.stringify({ error: "sin acceso" }), { status: 403, headers: cors });
    if (!Deno.env.get("ANTHROPIC_API_KEY")) return new Response(JSON.stringify({ error: "Falta ANTHROPIC_API_KEY en los secretos" }), { status: 503, headers: cors });
    // @ts-ignore EdgeRuntime existe en Supabase
    EdgeRuntime.waitUntil(procesar(proyecto_id, macro_id ?? null));
    return new Response(JSON.stringify({ ok: true }), { status: 202, headers: { ...cors, "Content-Type": "application/json" } });
  } catch (e) {
    return new Response(JSON.stringify({ error: String(e) }), { status: 500, headers: cors });
  }
});
