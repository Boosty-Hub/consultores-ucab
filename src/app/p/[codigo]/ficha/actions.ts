"use server";
import { revalidatePath } from "next/cache";
import { supa } from "@/lib/supabase/server";
import { auditar, mensajeError, texto, volver } from "@/lib/acciones";
import { ATRIBUCION_CITAS, BLOQUES, DIMENSIONES, ESTADOS_PROYECTO, TIPOS_PROYECTO, aClave, lineas } from "@/lib/datos";

/** Áreas del cliente (VPs, gerencias): etiquetan entrevistas y hallazgos hasta importar la estructura. */
export async function agregarArea(form: FormData) {
  const ruta = texto(form, "ruta");
  const proyectoId = texto(form, "proyecto_id");
  const codigo = texto(form, "codigo").toUpperCase().replace(/[^A-Z0-9-]/g, "");
  const nombre = texto(form, "nombre");
  if (codigo.length < 2 || nombre.length < 2) volver(ruta, "error", "Escribe código (2–12 letras o números) y nombre del área.");
  const s = await supa();
  const { count } = await s.schema("core").from("area").select("id", { count: "exact", head: true }).eq("proyecto_id", proyectoId);
  const { data, error } = await s.schema("core").from("area").insert({ proyecto_id: proyectoId, codigo, nombre, orden: (count ?? 0) + 1 }).select("id").single();
  if (error) volver(ruta, "error", error.code === "23505" ? `Ya existe el área ${codigo}.` : mensajeError(error));
  await auditar(proyectoId, "crear_area", "area", data.id, { codigo });
  revalidatePath(ruta);
  volver(ruta, "ok", `Área ${codigo} agregada.`);
}

export async function eliminarArea(form: FormData) {
  const ruta = texto(form, "ruta");
  const id = texto(form, "id");
  const s = await supa();
  const { data, error } = await s.schema("core").from("area").delete().eq("id", id).select("proyecto_id, codigo").single();
  if (error) volver(ruta, "error", mensajeError(error));
  await auditar(data.proyecto_id, "eliminar_area", "area", id, { codigo: data.codigo });
  revalidatePath(ruta);
  volver(ruta, "ok", `Área ${data.codigo} eliminada (las entrevistas y hallazgos quedan sin área).`);
}

// ───────────────────────── ficha editable (PM / socio) ─────────────────────────

const FECHA_ISO = /^\d{4}-\d{2}-\d{2}$/;

export async function editarFicha(form: FormData) {
  const ruta = texto(form, "ruta");
  const id = texto(form, "proyecto_id");
  const s = await supa();
  const { data: actual } = await s.schema("core").from("proyecto").select("config").eq("id", id).single();
  const config = { ...((actual?.config ?? {}) as Record<string, unknown>) };

  const dims = form.getAll("dimensiones").map(String).filter((d) => d in DIMENSIONES || d.length > 0);
  const etiquetas: Record<string, string> = { ...((config.etiquetas_dimension ?? {}) as Record<string, string>) };
  for (const extra of texto(form, "dimensiones_extra").split(",").map((x) => x.trim()).filter(Boolean)) {
    const k = aClave(extra);
    if (k && !dims.includes(k)) { dims.push(k); etiquetas[k] = extra; }
  }
  if (!dims.length) volver(ruta, "error", "Debe quedar al menos una dimensión.");
  // No se puede quitar una dimensión que ya usan hallazgos.
  const { data: usadas } = await s.schema("evidencia").from("hallazgo").select("dimension").eq("proyecto_id", id);
  const huerfanas = [...new Set((usadas ?? []).map((h) => h.dimension))].filter((d) => !dims.includes(d));
  if (huerfanas.length) volver(ruta, "error", `No se puede quitar ${huerfanas.join(", ")}: hay hallazgos en esa dimensión. Reclasifícalos primero.`);

  const pausas = lineas(texto(form, "pausas")).map((l) => {
    // Toma las dos fechas de la línea, sea cual sea el separador («a», «al», «–», «→»).
    const [desde = "", hasta = ""] = l.match(/\d{4}-\d{2}-\d{2}/g) ?? [];
    return { desde, hasta };
  });
  if (pausas.some((x) => !FECHA_ISO.test(x.desde) || !FECHA_ISO.test(x.hasta) || x.hasta < x.desde)) {
    volver(ruta, "error", "Escribe cada pausa en una línea como AAAA-MM-DD a AAAA-MM-DD.");
  }
  const bloques: Record<string, string> = {};
  for (const b of Object.keys(BLOQUES)) {
    const v = texto(form, `bloque_${b}`);
    if (v && v !== BLOQUES[b]) bloques[b] = v;
  }
  const atribucion = texto(form, "atribucion");
  const inicio = texto(form, "inicio");
  const fin = texto(form, "fin");
  const estado = texto(form, "estado");
  Object.assign(config, {
    dimensiones: dims,
    etiquetas_dimension: Object.fromEntries(Object.entries(etiquetas).filter(([k]) => dims.includes(k))),
    atribucion_citas: atribucion in ATRIBUCION_CITAS ? atribucion : config.atribucion_citas,
    ia_habilitada: form.get("ia") === "on",
    ocultar_nombres: form.get("ocultar_nombres") === "on",
    pausas,
    bloques,
  });
  const { error } = await s.schema("core").from("proyecto").update({
    nombre: texto(form, "nombre"),
    objetivo: texto(form, "objetivo") || null,
    tipo: form.getAll("tipo").map(String).filter((t) => t in TIPOS_PROYECTO),
    inicio: FECHA_ISO.test(inicio) ? inicio : null,
    fin: FECHA_ISO.test(fin) ? fin : null,
    estado: estado in ESTADOS_PROYECTO ? estado : undefined,
    alcance: lineas(texto(form, "alcance")),
    fuera_alcance: lineas(texto(form, "fuera_alcance")),
    reglas_discurso: lineas(texto(form, "reglas_discurso")),
    vocabulario_vetado: texto(form, "vocabulario_vetado").split(/[,\n]/).map((x) => x.trim()).filter(Boolean),
    config,
  }).eq("id", id);
  if (error) volver(ruta, "error", mensajeError(error));
  // Nombres a ocultar: la lista del formulario reemplaza al diccionario del proyecto.
  if (form.has("nombres_ocultos")) {
    const ev = s.schema("evidencia");
    const quiero = [...new Set(lineas(texto(form, "nombres_ocultos")).filter((x) => x.length >= 3))];
    const { data: hay } = await ev.from("diccionario_nombre").select("id, termino").eq("proyecto_id", id);
    const sobran = (hay ?? []).filter((h) => !quiero.some((q) => q.toLowerCase() === h.termino.toLowerCase())).map((h) => h.id);
    if (sobran.length) await ev.from("diccionario_nombre").delete().in("id", sobran);
    const nuevos = quiero.filter((q) => !(hay ?? []).some((h) => h.termino.toLowerCase() === q.toLowerCase()));
    if (nuevos.length) await ev.from("diccionario_nombre").insert(nuevos.map((t) => ({ proyecto_id: id, termino: t, reemplazo: "[Persona]" })) as never);
  }
  await auditar(id, "editar_ficha", "proyecto", id);
  revalidatePath(ruta);
  volver(ruta, "ok", "Ficha guardada. Si cambiaste pausas o fechas, regenera las semanas en Calendario.");
}

export async function copiarPlantillas(form: FormData) {
  const ruta = texto(form, "ruta");
  const destino = texto(form, "proyecto_id");
  const origen = texto(form, "origen_id");
  const que = form.getAll("copiar").map(String);
  if (!origen || !que.length) volver(ruta, "error", "Elige el proyecto de origen y qué copiar.");
  const s = await supa();
  const { data, error } = await s.schema("core").rpc("copiar_plantillas", { p_origen: origen, p_destino: destino, p_que: que });
  if (error) volver(ruta, "error", mensajeError(error));
  revalidatePath(ruta);
  const r = data as Record<string, number | boolean>;
  volver(ruta, "ok", "Copiado: " + Object.entries(r).map(([k, v]) => `${k.replace("_", " ")} ${v === true ? "✓" : v}`).join(", ") + ".");
}
