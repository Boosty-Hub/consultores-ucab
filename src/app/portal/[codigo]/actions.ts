"use server";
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
export async function observarSeccion(form: FormData) {
  await requerirCliente();
  const ruta = texto(form, "ruta");
  const s = await supa();
  const { data, error } = await s.schema("portal").rpc("observar", {
    p_publicacion: texto(form, "publicacion"), p_seccion: texto(form, "seccion"), p_tipo: texto(form, "tipo"), p_texto: texto(form, "texto"),
  });
  if (error) volver(ruta, "error", error.message);
  revalidatePath(ruta);
  volver(`${ruta}#s-${texto(form, "seccion")}`, "ok", String(data));
}
