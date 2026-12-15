"use server";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { supa } from "@/lib/supabase/server";
import { requerirCliente } from "@/lib/sesion";
import { texto, volver } from "@/lib/acciones";

/*
 * Acciones del portal. Todas usan la sesión del cliente y funciones del esquema portal,
 * que validan su rol en el proyecto: el servidor no decide permisos por su cuenta.
 */

export async function aceptarAviso(form: FormData) {
  await requerirCliente();
  const s = await supa();
  await s.schema("portal").rpc("aceptar_aviso", { p_version: texto(form, "version") });
  revalidatePath(texto(form, "ruta"), "layout");
  redirect(texto(form, "ruta"));
}

/** Registra un archivo que el navegador ya subió a cuarentena. Si la base lo rechaza, borra el archivo. */
export async function registrarEntrega(d: { requerimiento: string; path: string; nombre: string; mime: string; tamano: number; sha256: string; comentario: string; ruta: string }) {
  await requerirCliente();
  const s = await supa();
  const { error } = await s.schema("portal").rpc("registrar_entrega", {
    p_requerimiento: d.requerimiento, p_path: d.path, p_nombre: d.nombre, p_mime: d.mime, p_tamano: d.tamano, p_sha256: d.sha256, p_comentario: d.comentario,
  });
  if (error) {
    await s.storage.from("cuarentena").remove([d.path]);
    return { ok: false, error: error.message };
  }
  revalidatePath(d.ruta);
  return { ok: true };
}

export async function retirarEntrega(form: FormData) {
  await requerirCliente();
  const ruta = texto(form, "ruta");
  const s = await supa();
  const { data, error } = await s.schema("portal").rpc("retirar_entrega", { p_entrega: texto(form, "id") });
  if (error) volver(ruta, "error", error.message);
  if (data) await s.storage.from("cuarentena").remove([data as string]);
  revalidatePath(ruta);
  volver(ruta, "ok", "Archivo retirado.");
}

export async function responderSolicitud(form: FormData) {
  await requerirCliente();
  const ruta = texto(form, "ruta");
  const estado = texto(form, "estado");
  const s = await supa();
  const { error } = await s.schema("portal").rpc("responder_solicitud", {
    p_requerimiento: texto(form, "id"), p_estado: estado, p_comentario: texto(form, "comentario"), p_fecha_fisica: texto(form, "fecha") || null,
  });
  if (error) volver(ruta, "error", error.message);
  revalidatePath(ruta);
  const msg: Record<string, string> = { no_existe: "Registrado como «no existe». Gracias: también es dato para el diagnóstico.", fisico: "Registrado como entrega física.", solicitado: "La solicitud vuelve a pendiente.", comentario: "Comentario guardado." };
  volver(ruta, "ok", msg[estado] ?? "Guardado.");
}

export async function asignarBloques(form: FormData) {
  await requerirCliente();
  const ruta = texto(form, "ruta");
  const s = await supa();
  const { error } = await s.schema("portal").rpc("asignar_bloques", {
    p_proyecto: texto(form, "proyecto_id"), p_usuario_cliente: texto(form, "usuario_cliente_id"), p_bloques: form.getAll("bloques").map(String),
  });
  if (error) volver(ruta, "error", error.message);
  revalidatePath(ruta);
  volver(ruta, "ok", "Bloques asignados.");
}

/** El comité valida una sección del informe publicado o deja una observación (la función revisa el rol). */
// ───────── Validación del comité (rondas). La base decide: integrante, ronda abierta, lo enviado no se edita. ─────────
async function rpcRonda(form: FormData, fn: string, args: Record<string, unknown>, ok: string, ancla = "") {
  await requerirCliente();
  const ruta = texto(form, "ruta");
  const s = await supa();
  const { error } = await s.schema("portal").rpc(fn, args);
  if (error) volver(`${ruta}${ancla}`, "error", error.message);
  revalidatePath(ruta);
  volver(`${ruta}${ancla}`, "ok", ok);
}

export async function guardarVeredicto(form: FormData) {
  const sec = texto(form, "seccion");
  await rpcRonda(form, "veredicto_guardar", { p_ronda: texto(form, "ronda"), p_seccion: sec, p_veredicto: texto(form, "veredicto") }, "Veredicto guardado (borrador).", `#s-${sec}`);
}

export async function guardarNota(form: FormData) {
  const sec = texto(form, "seccion");
  await rpcRonda(form, "nota_guardar", {
    p_ronda: texto(form, "ronda"), p_seccion: sec, p_ancla_id: texto(form, "ancla_id"), p_ancla_texto: texto(form, "ancla_texto"), p_tipo: texto(form, "tipo"), p_texto: texto(form, "texto"),
  }, "Nota guardada. Solo tú la ves hasta que envíes.", `#s-${sec}`);
}

export async function borrarNota(form: FormData) {
  await rpcRonda(form, "nota_borrar", { p_nota: texto(form, "nota") }, "Nota borrada.", `#s-${texto(form, "seccion")}`);
}

export async function enviarValidacion(form: FormData) {
  await rpcRonda(form, "validacion_enviar", { p_ronda: texto(form, "ronda") }, "Validación enviada. Tus notas ya las ve el resto del comité y UCAB.");
}

export async function confirmarValidacion(form: FormData) {
  await rpcRonda(form, "validacion_confirmar", { p_ronda: texto(form, "ronda") }, "Confirmación registrada. Gracias.");
}

/** Para confirmar hace falta una sesión reciente: se envía un enlace al correo y, al entrar, se vuelve a la ronda. */
export async function pedirEnlaceConfirmar(form: FormData) {
  const yo = await requerirCliente();
  const ruta = texto(form, "ruta");
  if (!ruta.startsWith("/portal/")) volver("/portal", "error", "Ruta no válida.");
  const h = await headers();
  const origen = `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`;
  (await cookies()).set("siguiente", ruta, { httpOnly: true, sameSite: "lax", secure: origen.startsWith("https"), maxAge: 1800, path: "/" });
  const s = await supa();
  const { error } = await s.auth.signInWithOtp({ email: yo.correo, options: { shouldCreateUser: false, emailRedirectTo: `${origen}/auth/confirmar` } });
  if (error) volver(ruta, "error", "No se pudo enviar el enlace. Intenta en unos minutos.");
  volver(ruta, "ok", "Te enviamos un enlace a tu correo. Ábrelo en este navegador y volverás aquí para confirmar.");
}

/** El comité confirma la minuta de una mesa: valida, valida con ajustes (con comentario) o no valida (con comentario). */
export async function confirmarMinuta(form: FormData) {
  await requerirCliente();
  const ruta = texto(form, "ruta");
  const s = await supa();
  const { error } = await s.schema("portal").rpc("minuta_confirmar", { p_mesa: texto(form, "mesa"), p_veredicto: texto(form, "veredicto"), p_comentario: texto(form, "comentario") });
  if (error) volver(ruta, "error", error.message);
  revalidatePath(ruta, "layout");
  volver(ruta, "ok", "Respuesta registrada. Gracias.");
}
