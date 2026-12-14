"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { textoDeDocx } from "@/lib/docx";
import { formatoDe, parsearFireflies, parsearTexto, validar, validarSinHoras, type Hablante, type Validacion } from "@/lib/ingesta";
import { supa } from "@/lib/supabase/server";

async function auditar(proyectoId: string, accion: string, objeto: string, objetoId: string, detalle: Record<string, unknown> = {}) {
  const s = await supa();
  await s.schema("auditoria").rpc("registrar", { p_proyecto: proyectoId, p_accion: accion, p_objeto: objeto, p_objeto_id: objetoId, p_detalle: detalle });
}

export async function crearEntrevista(form: FormData) {
  const s = await supa();
  const proyectoId = String(form.get("proyecto_id"));
  const codigoProyecto = String(form.get("codigo_proyecto"));
  const fecha = String(form.get("fecha") ?? "");
  const { data: u } = await s.auth.getUser();
  const areaId = String(form.get("area_id") ?? "") || null;
  let areaTexto = String(form.get("area") ?? "").trim() || null;
  if (areaId) {
    const { data: a } = await s.schema("core").from("area").select("nombre").eq("id", areaId).single();
    areaTexto = a?.nombre ?? areaTexto;
  }
  const { data, error } = await s
    .schema("evidencia")
    .from("entrevista")
    .insert({
      proyecto_id: proyectoId,
      serie: String(form.get("serie") ?? "E"),
      area: areaTexto,
      area_id: areaId,
      guion_id: String(form.get("guion_id") ?? "") || null,
      nivel: String(form.get("nivel") ?? "").trim() || null,
      fecha: fecha ? new Date(fecha).toISOString() : null,
      estado: fecha ? "agendada" : "por_agendar",
      consultores: u.user ? [u.user.id] : [],
    } as never)
    .select("id, codigo")
    .single();
  if (error || !data) redirect(`/p/${codigoProyecto}/entrevistas?error=${encodeURIComponent(error?.message ?? "No se pudo crear")}`);
  await auditar(proyectoId, "crear", "entrevista", data.id, { codigo: data.codigo });
  revalidatePath(`/p/${codigoProyecto}/entrevistas`);
  redirect(`/p/${codigoProyecto}/entrevistas/${data.codigo}`);
}

export async function marcarRealizada(form: FormData) {
  const s = await supa();
  const id = String(form.get("id"));
  const ruta = String(form.get("ruta"));
  const duracion = Number(form.get("duracion_min") ?? 0) || null;
  await s.schema("evidencia").from("entrevista").update({ estado: "realizada", consentimiento: true, duracion_min: duracion } as never).eq("id", id);
  revalidatePath(ruta);
}

export type ResultadoIngesta = { ok: boolean; motivos?: string[]; metricas?: Record<string, number>; error?: string };

/** Procesa un JSON ya subido a Storage: valida antes de gastar IA, descarta nombres de hablante, anonimiza y guarda segmentos. */
export async function procesarIngesta(entrevistaId: string, ruta: string, sha256: string, rutaPagina: string): Promise<ResultadoIngesta> {
  const s = await supa();
  const ev = s.schema("evidencia");
  const { data: ent } = await ev.from("entrevista").select("id, proyecto_id, codigo").eq("id", entrevistaId).single();
  if (!ent) return { ok: false, error: "Sin acceso a la entrevista." };
  const formato = formatoDe(ruta);
  if (!formato) return { ok: false, error: "Formato no admitido. Usa el JSON de Fireflies o una transcripción en .txt, .docx, .vtt o .srt." };
  const { data: blob, error: e1 } = await s.storage.from("evidencia").download(ruta);
  if (e1 || !blob) return { ok: false, error: "No se pudo leer el archivo subido." };
  let parsed: ReturnType<typeof parsearFireflies>;
  let val: Validacion;
  try {
    if (formato === "fireflies_json") {
      let json: unknown;
      try {
        json = JSON.parse(await blob.text());
      } catch {
        return { ok: false, error: "El archivo no es un JSON válido." };
      }
      parsed = parsearFireflies(json);
      val = validar(parsed.segmentos);
    } else {
      const texto = formato === "docx" ? textoDeDocx(Buffer.from(await blob.arrayBuffer())) : await blob.text();
      const t = parsearTexto(texto);
      parsed = t;
      val = t.conHoras ? validar(t.segmentos) : validarSinHoras(t.segmentos);
    }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Formato no reconocido." };
  }

  const { data: existente } = await ev.from("ingesta").select("id").eq("entrevista_id", ent.id).eq("sha256", sha256).maybeSingle();
  if (existente) return { ok: false, error: "Este mismo archivo ya se cargó para esta entrevista." };

  if (!val.ok) {
    await ev.from("ingesta").insert({ entrevista_id: ent.id, proyecto_id: ent.proyecto_id, archivo_path: ruta, sha256, formato, estado: "rechazada", validacion: val } as never);
    await ev.from("entrevista").update({ estado: "rechazada" } as never).eq("id", ent.id);
    await auditar(ent.proyecto_id, "ingesta_rechazada", "entrevista", ent.id, { motivos: val.motivos });
    revalidatePath(rutaPagina);
    return { ok: false, motivos: val.motivos, metricas: val.metricas };
  }

  // Los nombres de hablante del archivo van al diccionario del proyecto: la pantalla los oculta si el proyecto lo pide.
  // El texto se guarda tal cual (la ocultación es de presentación, no de la base).
  if (parsed.nombresDescartados.length) {
    await ev.from("diccionario_nombre").upsert(
      parsed.nombresDescartados.map((n) => ({ proyecto_id: ent.proyecto_id, termino: n, reemplazo: "[Persona]" })) as never,
      { onConflict: "proyecto_id,termino", ignoreDuplicates: true },
    );
  }

  const { data: ing, error: e2 } = await ev
    .from("ingesta")
    .insert({ entrevista_id: ent.id, proyecto_id: ent.proyecto_id, archivo_path: ruta, sha256, formato, estado: "valida", validacion: val, hablantes: parsed.hablantes } as never)
    .select("id")
    .single();
  if (e2 || !ing) return { ok: false, error: e2?.message ?? "No se pudo registrar la carga." };

  const filas = parsed.segmentos.map((sg) => ({
    ingesta_id: ing.id,
    entrevista_id: ent.id,
    proyecto_id: ent.proyecto_id,
    idx: sg.idx,
    inicio_s: sg.inicio_s,
    fin_s: sg.fin_s,
    hablante: sg.hablante,
    texto: sg.texto,
  }));
  // Reemplaza los segmentos de cargas anteriores (versión vigente = última carga válida).
  for (let i = 0; i < filas.length; i += 500) {
    const { error } = await ev.from("segmento").insert(filas.slice(i, i + 500) as never);
    if (error) return { ok: false, error: `Error guardando la transcripción: ${error.message}` };
  }
  await ev.from("entrevista").update({ estado: "por_mapear", ...(val.metricas.duracion_min ? { duracion_min: Math.round(val.metricas.duracion_min) } : {}) } as never).eq("id", ent.id);
  await auditar(ent.proyecto_id, "ingesta_valida", "entrevista", ent.id, { formato, segmentos: filas.length, nombres_descartados: parsed.nombresDescartados.length });
  revalidatePath(rutaPagina);
  return { ok: true, metricas: val.metricas };
}

export async function guardarMapa(form: FormData) {
  const s = await supa();
  const ingestaId = String(form.get("ingesta_id"));
  const entrevistaId = String(form.get("entrevista_id"));
  const ruta = String(form.get("ruta"));
  const ev = s.schema("evidencia");
  const { data: ing } = await ev.from("ingesta").select("hablantes, proyecto_id").eq("id", ingestaId).single();
  if (!ing) return;
  const hablantes = (ing.hablantes as Hablante[]).map((h) => ({ ...h, rol: (String(form.get(`rol_${h.etiqueta}`) ?? "O") as Hablante["rol"]) }));
  await ev.from("ingesta").update({ hablantes, estado: "mapeada" } as never).eq("id", ingestaId);
  // Nombres propios que el consultor quiere ocultar en pantalla: van al diccionario del proyecto.
  const extra = String(form.get("nombres_extra") ?? "").split(/[\n,;]/).map((x) => x.trim()).filter((x) => x.length >= 3);
  if (extra.length) {
    await ev.from("diccionario_nombre").upsert(extra.map((t) => ({ proyecto_id: ing.proyecto_id, termino: t, reemplazo: "[Persona]" })) as never, { onConflict: "proyecto_id,termino", ignoreDuplicates: true });
  }
  await auditar(ing.proyecto_id, "mapa_hablantes", "entrevista", entrevistaId, { roles: hablantes.map((h) => `${h.etiqueta}:${h.rol}`) });
  revalidatePath(ruta);
}

const MSJ_SIN_IA =
  "El procesamiento con IA todavía no está activado: falta configurar la clave de la API de Anthropic en la plataforma. La transcripción quedó guardada; mientras tanto pueden escribir la minuta manual.";

/** ¿La Edge Function tiene la clave de la IA? Se pregunta antes de crear versiones, para no dejar rastros de error. */
export async function iaDisponible(funcion: "minuta" | "sintesis"): Promise<boolean> {
  const s = await supa();
  const { data, error } = await s.functions.invoke(funcion, { body: { comprobar: true } });
  return !error && !!(data as { ia?: boolean } | null)?.ia;
}

export async function generarMinuta(form: FormData) {
  const s = await supa();
  const entrevistaId = String(form.get("entrevista_id"));
  const ruta = String(form.get("ruta"));
  const manual = form.get("manual") === "1";
  const ev = s.schema("evidencia");
  const { data: ent } = await ev.from("entrevista").select("id, proyecto_id, estado").eq("id", entrevistaId).single();
  if (!ent) return;
  if (!manual && !(await iaDisponible("minuta"))) {
    await auditar(ent.proyecto_id, "minuta_ia_sin_clave", "entrevista", ent.id);
    redirect(`${ruta}?error=${encodeURIComponent(MSJ_SIN_IA)}`);
  }
  const { data: ultima } = await ev.from("minuta").select("id, version, origen, estado").eq("entrevista_id", ent.id).order("version", { ascending: false }).limit(1).maybeSingle();
  // Una minuta manual en borrador ya abierta se reutiliza: pulsar dos veces no crea versiones vacías.
  if (manual && ultima?.origen === "manual" && ultima.estado === "borrador") redirect(ruta);
  const version = (ultima?.version ?? 0) + 1;
  await ev.from("minuta").update({ estado: "reemplazada" } as never).eq("entrevista_id", ent.id).in("estado", ["borrador", "error"]);
  const vacia = { resumen: "", hallazgos: [], actores: [], procesos: [], sistemas: [], fechas: [], tensiones: [], tono: [], recomendaciones: [], pendientes: [], preguntas_para_documentos: [] };
  const { data: min, error } = await ev
    .from("minuta")
    .insert({ entrevista_id: ent.id, proyecto_id: ent.proyecto_id, version, origen: manual ? "manual" : "ia", estado: manual ? "borrador" : "procesando", contenido: manual ? vacia : {} } as never)
    .select("id")
    .single();
  if (error || !min) return;
  if (manual) {
    await ev.from("entrevista").update({ estado: "minuta_borrador" } as never).eq("id", ent.id);
  } else {
    await ev.from("entrevista").update({ estado: "en_proceso_ia" } as never).eq("id", ent.id);
    const { error: fe } = await s.functions.invoke("minuta", { body: { minuta_id: min.id } });
    if (fe) {
      let detalle = fe.message;
      try {
        const ctx = (fe as unknown as { context?: Response }).context;
        if (ctx) detalle = (await ctx.json())?.error ?? detalle;
      } catch {}
      await ev.from("minuta").update({ estado: "error", error: detalle } as never).eq("id", min.id);
      // Si la entrevista ya tenía una minuta revisada, conserva su estado.
      await ev.from("entrevista").update({ estado: ["revisada", "cerrada"].includes(ent.estado) ? ent.estado : "error_ia" } as never).eq("id", ent.id);
    }
  }
  await auditar(ent.proyecto_id, manual ? "minuta_manual" : "minuta_ia", "entrevista", ent.id, { version });
  revalidatePath(ruta);
}

export async function marcarRevisada(form: FormData) {
  const s = await supa();
  const minutaId = String(form.get("minuta_id"));
  const ruta = String(form.get("ruta"));
  const ev = s.schema("evidencia");
  const { data: u } = await s.auth.getUser();
  const { data: m } = await ev.from("minuta").select("id, entrevista_id, proyecto_id").eq("id", minutaId).single();
  if (!m) return;
  // Solo una minuta revisada vigente por entrevista: las anteriores pasan a reemplazadas.
  await ev.from("minuta").update({ estado: "reemplazada" } as never).eq("entrevista_id", m.entrevista_id).eq("estado", "revisada").neq("id", m.id);
  await ev.from("minuta").update({ estado: "revisada", revisada_por: u.user?.id, revisada_en: new Date().toISOString() } as never).eq("id", m.id);
  await ev.from("entrevista").update({ estado: "revisada" } as never).eq("id", m.entrevista_id);
  await auditar(m.proyecto_id, "minuta_revisada", "entrevista", m.entrevista_id, { minuta: m.id });
  revalidatePath(ruta);
}

export async function guardarResumenManual(form: FormData) {
  const s = await supa();
  const minutaId = String(form.get("minuta_id"));
  const ruta = String(form.get("ruta"));
  const ev = s.schema("evidencia");
  const { data: m } = await ev.from("minuta").select("contenido").eq("id", minutaId).single();
  if (!m) return;
  const contenido = { ...(m.contenido as object), resumen: String(form.get("resumen") ?? ""), notas_equipo: String(form.get("notas_equipo") ?? "") };
  await ev.from("minuta").update({ contenido } as never).eq("id", minutaId);
  revalidatePath(ruta);
}

// ───────────────────────── F1 · ficha y cobertura del guion ─────────────────────────

/** Área (del catálogo del proyecto) y guion vigente de la entrevista. */
export async function asignarFicha(form: FormData) {
  const s = await supa();
  const id = String(form.get("id"));
  const ruta = String(form.get("ruta"));
  const areaId = String(form.get("area_id") ?? "") || null;
  const guionId = String(form.get("guion_id") ?? "") || null;
  const nivel = String(form.get("nivel") ?? "") || null;
  let area: string | null = null;
  if (areaId) {
    const { data: a } = await s.schema("core").from("area").select("nombre").eq("id", areaId).single();
    area = a?.nombre ?? null;
  }
  const cambios: Record<string, unknown> = { area_id: areaId, guion_id: guionId, nivel };
  if (areaId) cambios.area = area; // el texto libre queda alineado con el catálogo
  const { data, error } = await s.schema("evidencia").from("entrevista").update(cambios).eq("id", id).select("proyecto_id").single();
  if (error) redirect(`${ruta}?error=${encodeURIComponent(error.message)}`);
  await auditar(data.proyecto_id, "ficha_entrevista", "entrevista", id, { area_id: areaId, guion_id: guionId, nivel });
  revalidatePath(ruta);
  redirect(`${ruta}?ok=${encodeURIComponent("Ficha de la entrevista guardada.")}`);
}

/** Cobertura de las preguntas del guion en esta entrevista (marcada por el consultor). */
export async function guardarCobertura(form: FormData) {
  const s = await supa();
  const id = String(form.get("entrevista_id"));
  const proyectoId = String(form.get("proyecto_id"));
  const ruta = String(form.get("ruta"));
  const filas: { entrevista_id: string; pregunta_id: string; proyecto_id: string; estado: string; origen: string }[] = [];
  for (const [k, v] of form.entries()) {
    if (k.startsWith("cob_") && ["cubierta", "parcial", "no_cubierta"].includes(String(v))) {
      filas.push({ entrevista_id: id, pregunta_id: k.slice(4), proyecto_id: proyectoId, estado: String(v), origen: "consultor" });
    }
  }
  if (filas.length) {
    const { error } = await s.schema("evidencia").from("entrevista_cobertura").upsert(filas);
    if (error) redirect(`${ruta}?error=${encodeURIComponent(error.message)}`);
  }
  await auditar(proyectoId, "cobertura_entrevista", "entrevista", id, { marcadas: filas.length });
  revalidatePath(ruta);
  redirect(`${ruta}?ok=${encodeURIComponent(`Cobertura guardada (${filas.length} preguntas).`)}#cobertura`);
}

// ───────────────────────── Resumen general de entrevistas (síntesis transversal) ─────────────────────────

export async function generarSintesis(form: FormData) {
  const s = await supa();
  const proyectoId = String(form.get("proyecto_id"));
  const ruta = String(form.get("ruta"));
  const ev = s.schema("evidencia");
  if (!(await iaDisponible("sintesis"))) {
    await auditar(proyectoId, "sintesis_ia_sin_clave", "proyecto", proyectoId);
    redirect(`${ruta}?error=${encodeURIComponent("El resumen general con IA todavía no está activado: falta configurar la clave de la API de Anthropic en la plataforma. Mientras tanto, abajo tienen los resúmenes de cada entrevista reunidos en una sola vista.")}`);
  }
  const { data: ultima } = await ev.from("sintesis").select("version").eq("proyecto_id", proyectoId).order("version", { ascending: false }).limit(1).maybeSingle();
  const version = (ultima?.version ?? 0) + 1;
  await ev.from("sintesis").update({ estado: "reemplazada" } as never).eq("proyecto_id", proyectoId).in("estado", ["borrador", "error"]);
  const { data: sin, error } = await ev.from("sintesis").insert({ proyecto_id: proyectoId, version, estado: "procesando" } as never).select("id").single();
  if (error || !sin) redirect(`${ruta}?error=${encodeURIComponent(error?.message ?? "No se pudo iniciar el resumen general.")}`);
  const { error: fe } = await s.functions.invoke("sintesis", { body: { sintesis_id: sin.id } });
  if (fe) {
    let detalle = fe.message;
    try {
      const ctx = (fe as unknown as { context?: Response }).context;
      if (ctx) detalle = (await ctx.json())?.error ?? detalle;
    } catch {}
    await ev.from("sintesis").update({ estado: "error", error: detalle } as never).eq("id", sin.id);
  }
  await auditar(proyectoId, "sintesis_ia", "proyecto", proyectoId, { version });
  revalidatePath(ruta);
}

export async function marcarSintesisRevisada(form: FormData) {
  const s = await supa();
  const id = String(form.get("sintesis_id"));
  const ruta = String(form.get("ruta"));
  const ev = s.schema("evidencia");
  const { data: u } = await s.auth.getUser();
  const { data: x } = await ev.from("sintesis").select("id, proyecto_id").eq("id", id).single();
  if (!x) return;
  await ev.from("sintesis").update({ estado: "reemplazada" } as never).eq("proyecto_id", x.proyecto_id).eq("estado", "revisada").neq("id", x.id);
  await ev.from("sintesis").update({ estado: "revisada", revisada_por: u.user?.id, revisada_en: new Date().toISOString() } as never).eq("id", x.id);
  await auditar(x.proyecto_id, "sintesis_revisada", "proyecto", x.proyecto_id, { sintesis: x.id });
  revalidatePath(ruta);
}
