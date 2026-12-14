"use server";
import { redirect } from "next/navigation";
import { supa } from "@/lib/supabase/server";
import { requerirSocio } from "@/lib/sesion";
import { auditar, mensajeError, texto, volver } from "@/lib/acciones";
import { ATRIBUCION_CITAS, DIMENSIONES, TIPOS_PROYECTO, aClave } from "@/lib/datos";

const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const RUTA = "/proyectos/nuevo";

export async function crearProyecto(form: FormData) {
  const yo = await requerirSocio();
  const s = await supa();
  const codigo = texto(form, "codigo").toUpperCase();
  const nombre = texto(form, "nombre");
  const inicio = texto(form, "inicio");
  const fin = texto(form, "fin");
  if (!/^[A-Z0-9]{2,8}$/.test(codigo)) volver(RUTA, "error", "El código debe tener de 2 a 8 letras o números (p. ej. CCC).");
  if (nombre.length < 3) volver(RUTA, "error", "Escribe el nombre del proyecto.");
  if (!FECHA.test(inicio) || !FECHA.test(fin) || fin < inicio) volver(RUTA, "error", "Revisa las fechas de inicio y fin.");

  // Dimensiones: las del catálogo marcadas + las propias del proyecto.
  const dims = form.getAll("dimensiones").map(String).filter((d) => d in DIMENSIONES);
  const etiquetas: Record<string, string> = {};
  for (const extra of texto(form, "dimensiones_extra").split(",").map((x) => x.trim()).filter(Boolean)) {
    const k = aClave(extra);
    if (k && !dims.includes(k)) { dims.push(k); etiquetas[k] = extra; }
  }
  if (!dims.length) volver(RUTA, "error", "Marca al menos una dimensión de análisis.");

  const pausas = [1, 2].map((i) => ({ desde: texto(form, `pausa_desde_${i}`), hasta: texto(form, `pausa_hasta_${i}`) }))
    .filter((x) => FECHA.test(x.desde) && FECHA.test(x.hasta) && x.hasta >= x.desde);
  const atribucion = texto(form, "atribucion");

  // Cliente: existente o nuevo.
  let clienteId = texto(form, "cliente_id");
  if (!clienteId || clienteId === "nuevo") {
    const nombreCliente = texto(form, "cliente_nombre");
    if (nombreCliente.length < 2) volver(RUTA, "error", "Elige un cliente o escribe el nombre del cliente nuevo.");
    const { data: mf } = await s.schema("core").from("miembro_firma").select("firma_id").eq("perfil_id", yo.id).single();
    const { data: c, error } = await s.schema("core").from("cliente")
      .insert({ firma_id: mf!.firma_id, nombre: nombreCliente, sector: texto(form, "cliente_sector") || null }).select("id").single();
    if (error) volver(RUTA, "error", mensajeError(error));
    clienteId = c.id;
    await auditar(null, "crear_cliente", "cliente", c.id, { nombre: nombreCliente });
  }

  const { data: p, error } = await s.schema("core").from("proyecto").insert({
    cliente_id: clienteId, codigo, nombre, objetivo: texto(form, "objetivo") || null,
    tipo: form.getAll("tipo").map(String).filter((t) => t in TIPOS_PROYECTO), inicio, fin, estado: "activo",
    config: {
      ia_habilitada: form.get("ia") === "on",
      ocultar_nombres: form.get("ocultar_nombres") === "on",
      atribucion_citas: atribucion in ATRIBUCION_CITAS ? atribucion : "codigo",
      dimensiones: dims,
      ...(Object.keys(etiquetas).length ? { etiquetas_dimension: etiquetas } : {}),
      pausas,
    },
  }).select("id").single();
  if (error) volver(RUTA, "error", error.code === "23505" ? `Ya existe un proyecto con el código ${codigo}.` : mensajeError(error));
  await auditar(p.id, "crear_proyecto", "proyecto", p.id, { codigo });

  // Fases: las filas completas del formulario; si no hay, una sola con las fechas del proyecto.
  const fases = [1, 2, 3].map((i) => ({ nombre: texto(form, `fase_nombre_${i}`), inicio: texto(form, `fase_inicio_${i}`), fin: texto(form, `fase_fin_${i}`) }))
    .filter((f) => f.nombre && FECHA.test(f.inicio) && FECHA.test(f.fin) && f.fin >= f.inicio);
  const filasFase = (fases.length ? fases : [{ nombre: "Fase 1", inicio, fin }]).map((f, i) => ({ proyecto_id: p.id, orden: i + 1, ...f }));
  const { error: eFase } = await s.schema("core").from("fase").insert(filasFase);
  const { error: eSem } = eFase ? { error: eFase } : await s.schema("core").rpc("generar_semanas", { p_proyecto: p.id });
  const avisoCal = eSem ? ` Ojo: el calendario no se generó (${eSem.message}); créalo en la pestaña Calendario.` : "";

  const entTitulo = texto(form, "entregable_titulo");
  const entFecha = texto(form, "entregable_fecha");
  if (entTitulo && FECHA.test(entFecha)) {
    await s.schema("core").from("hito").insert({ proyecto_id: p.id, tipo: "entrega", titulo: entTitulo, fecha: entFecha, publicable: true });
  }

  const pm = texto(form, "pm_id");
  if (pm) await s.schema("core").from("miembro_proyecto").insert({ proyecto_id: p.id, perfil_id: pm, rol: "pm" });

  const origen = texto(form, "origen_id");
  const que = form.getAll("copiar").map(String);
  let copiado = "";
  if (origen && que.length) {
    const { data: r, error: e2 } = await s.schema("core").rpc("copiar_plantillas", { p_origen: origen, p_destino: p.id, p_que: que });
    copiado = e2 ? ` No se pudieron copiar las plantillas: ${e2.message}` : ` Plantillas copiadas: ${Object.entries(r as Record<string, unknown>).map(([k, v]) => `${k} ${v === true ? "✓" : v}`).join(", ")}.`;
  }
  redirect(`/p/${codigo}/ficha?ok=${encodeURIComponent(`Proyecto ${codigo} creado${eSem ? "" : " con su calendario"}.${avisoCal}${copiado} Completa aquí alcance, reglas y áreas.`)}`);
}
