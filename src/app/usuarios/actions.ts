"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { supa, supaAdmin } from "@/lib/supabase/server";
import { problemaContrasena, requerirSocio, ROLES_CLIENTE, ROLES_FIRMA, type RolFirma } from "@/lib/sesion";

/*
 * Módulo de usuarios: solo el socio administrador.
 * Crear cuentas exige la API de administración de Auth (service role), así que cada acción
 * verifica primero requerirSocio() con la sesión del usuario y deja rastro en auditoría con su actor real.
 */

const ROLES_PROYECTO = ["pm", "consultor", "coordinacion"] as const;
const CORREO = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

function volver(ruta: string, clave: "error" | "ok", msg: string): never {
  redirect(`${ruta}${ruta.includes("?") ? "&" : "?"}${clave}=${encodeURIComponent(msg)}`);
}

async function auditar(accion: string, objetoId: string, detalle: Record<string, unknown>, proyectoId: string | null = null) {
  const s = await supa();
  await s.schema("auditoria").rpc("registrar", { p_proyecto: proyectoId, p_accion: accion, p_objeto: "usuario", p_objeto_id: objetoId, p_detalle: detalle });
}

async function correoLibre(correo: string) {
  const { data } = await supaAdmin().schema("core").from("perfil").select("id").eq("correo", correo).maybeSingle();
  return !data;
}

/** Quedan otros socios activos además de `id`. Evita que la firma se quede sin administrador. */
async function hayOtroSocio(id: string) {
  const a = supaAdmin();
  const { data } = await a.schema("core").from("miembro_firma").select("perfil_id, perfil:perfil_id(activo)").eq("rol", "socio_admin").neq("perfil_id", id);
  return (data ?? []).some((r) => (r.perfil as unknown as { activo: boolean } | null)?.activo);
}

// ───────────────────────────── crear ─────────────────────────────

export async function crearUsuarioEquipo(form: FormData) {
  const yo = await requerirSocio();
  const nombre = String(form.get("nombre") ?? "").trim();
  const correo = String(form.get("correo") ?? "").trim().toLowerCase();
  const rol = String(form.get("rol") ?? "") as RolFirma;
  const contrasena = String(form.get("contrasena") ?? "");
  const proyectos = form.getAll("proyectos").map(String);
  const ruta = "/usuarios";
  if (nombre.length < 3) volver(ruta, "error", "Escribe el nombre completo.");
  if (!CORREO.test(correo)) volver(ruta, "error", "Escribe un correo válido.");
  if (!(rol in ROLES_FIRMA)) volver(ruta, "error", "Elige un rol.");
  const p = problemaContrasena(contrasena);
  if (p) volver(ruta, "error", p);
  if (!(await correoLibre(correo))) volver(ruta, "error", "Ya existe una cuenta con ese correo.");

  const a = supaAdmin();
  const { data: creado, error } = await a.auth.admin.createUser({ email: correo, password: contrasena, email_confirm: true });
  if (error || !creado.user) volver(ruta, "error", error?.message.includes("registered") ? "Ya existe una cuenta con ese correo." : "No se pudo crear la cuenta: " + (error?.message ?? ""));
  const id = creado.user.id;
  try {
    const { data: firma } = await a.schema("core").from("miembro_firma").select("firma_id").eq("perfil_id", yo.id).single();
    let r = await a.schema("core").from("perfil").insert({ id, nombre, correo, tipo: "equipo" });
    if (r.error) throw r.error;
    r = await a.schema("core").from("miembro_firma").insert({ firma_id: firma!.firma_id, perfil_id: id, rol });
    if (r.error) throw r.error;
    // El socio ve todos los proyectos; al resto se le asigna con un rol de proyecto equivalente a su rol de firma.
    if (rol !== "socio_admin" && proyectos.length) {
      r = await a.schema("core").from("miembro_proyecto").insert(proyectos.map((proyecto_id) => ({ proyecto_id, perfil_id: id, rol })));
      if (r.error) throw r.error;
    }
  } catch (e) {
    await a.auth.admin.deleteUser(id); // el perfil cae en cascada
    volver(ruta, "error", "No se pudo crear la cuenta: " + (e as Error).message);
  }
  await auditar("crear_usuario", id, { tipo: "equipo", rol, proyectos: proyectos.length });
  revalidatePath(ruta);
  redirect(`/usuarios/${id}?ok=${encodeURIComponent("Cuenta creada. Comparte la contraseña por un canal privado; la persona puede cambiarla en «Mi cuenta».")}`);
}

export async function crearUsuarioCliente(form: FormData) {
  await requerirSocio();
  const nombre = String(form.get("nombre") ?? "").trim();
  const correo = String(form.get("correo") ?? "").trim().toLowerCase();
  const clienteId = String(form.get("cliente_id") ?? "");
  const cargo = String(form.get("cargo") ?? "").trim() || null;
  const proyectoId = String(form.get("proyecto_id") ?? "");
  const roles = form.getAll("roles").map(String).filter((r) => r in ROLES_CLIENTE);
  const ruta = "/usuarios?vista=clientes";
  if (nombre.length < 3) volver(ruta, "error", "Escribe el nombre completo.");
  if (!CORREO.test(correo)) volver(ruta, "error", "Escribe un correo válido.");
  if (!clienteId) volver(ruta, "error", "Elige el cliente.");
  if (proyectoId && !roles.length) volver(ruta, "error", "Marca al menos un rol en el proyecto.");
  if (!(await correoLibre(correo))) volver(ruta, "error", "Ya existe una cuenta con ese correo.");

  const a = supaAdmin();
  // Sin contraseña: el cliente entra solo con el enlace que llega a este correo.
  const { data: creado, error } = await a.auth.admin.createUser({ email: correo, email_confirm: true });
  if (error || !creado.user) volver(ruta, "error", "No se pudo crear la cuenta: " + (error?.message ?? ""));
  const id = creado.user.id;
  try {
    let r = await a.schema("core").from("perfil").insert({ id, nombre, correo, tipo: "cliente" });
    if (r.error) throw r.error;
    const uc = await a.schema("core").from("usuario_cliente").insert({ perfil_id: id, cliente_id: clienteId, cargo_texto: cargo }).select("id").single();
    if (uc.error) throw uc.error;
    if (proyectoId) {
      r = await a.schema("core").from("rol_cliente_proyecto").insert({ proyecto_id: proyectoId, usuario_cliente_id: uc.data.id, roles });
      if (r.error) throw r.error;
    }
  } catch (e) {
    await a.auth.admin.deleteUser(id);
    const msg = (e as Error).message.includes("enlace activa") ? "Ese proyecto ya tiene una enlace activa. Quítale el rol a la actual o elige otro rol." : (e as Error).message;
    volver(ruta, "error", "No se pudo crear la cuenta: " + msg);
  }
  await auditar("crear_usuario", id, { tipo: "cliente", roles }, proyectoId || null);
  revalidatePath("/usuarios");
  redirect(`/usuarios/${id}?ok=${encodeURIComponent("Cuenta de cliente creada. Entra desde /portal/entrar con el enlace que le llega al correo.")}`);
}

// ───────────────────────────── editar ─────────────────────────────

export async function actualizarDatos(form: FormData) {
  const yo = await requerirSocio();
  const id = String(form.get("id"));
  const nombre = String(form.get("nombre") ?? "").trim();
  const ruta = `/usuarios/${id}`;
  if (nombre.length < 3) volver(ruta, "error", "Escribe el nombre completo.");
  const a = supaAdmin();
  const { data: p } = await a.schema("core").from("perfil").select("tipo").eq("id", id).single();
  await a.schema("core").from("perfil").update({ nombre }).eq("id", id);
  const cambios: Record<string, unknown> = { nombre };
  if (p?.tipo === "equipo") {
    const rol = String(form.get("rol") ?? "") as RolFirma;
    if (rol in ROLES_FIRMA) {
      if (id === yo.id && rol !== "socio_admin") volver(ruta, "error", "No puedes quitarte tu propio rol de socio administrador.");
      if (rol !== "socio_admin" && !(await hayOtroSocio(id))) volver(ruta, "error", "Debe quedar al menos un socio administrador activo.");
      await a.schema("core").from("miembro_firma").update({ rol }).eq("perfil_id", id);
      cambios.rol = rol;
    }
  } else {
    const cargo = String(form.get("cargo") ?? "").trim() || null;
    await a.schema("core").from("usuario_cliente").update({ cargo_texto: cargo }).eq("perfil_id", id);
    cambios.cargo = cargo;
  }
  await auditar("editar_usuario", id, cambios);
  revalidatePath(ruta);
  volver(ruta, "ok", "Datos guardados.");
}

export async function cambiarEstado(form: FormData) {
  const yo = await requerirSocio();
  const id = String(form.get("id"));
  const activar = form.get("activo") === "1";
  const ruta = `/usuarios/${id}`;
  if (id === yo.id) volver(ruta, "error", "No puedes desactivar tu propia cuenta.");
  const a = supaAdmin();
  if (!activar) {
    const { data: mf } = await a.schema("core").from("miembro_firma").select("rol").eq("perfil_id", id).maybeSingle();
    if (mf?.rol === "socio_admin" && !(await hayOtroSocio(id))) volver(ruta, "error", "Debe quedar al menos un socio administrador activo.");
  }
  // perfil.activo corta el acceso a los datos de inmediato (la RLS lo exige); el bloqueo en Auth impide renovar la sesión.
  await a.schema("core").from("perfil").update({ activo: activar }).eq("id", id);
  await a.schema("core").from("usuario_cliente").update({ activo: activar }).eq("perfil_id", id);
  await a.auth.admin.updateUserById(id, { ban_duration: activar ? "none" : "876000h" });
  await auditar(activar ? "reactivar_usuario" : "desactivar_usuario", id, {});
  revalidatePath(ruta);
  revalidatePath("/usuarios");
  volver(ruta, "ok", activar ? "Cuenta reactivada." : "Cuenta desactivada. Ya no puede entrar ni ver datos.");
}

export async function asignarContrasena(form: FormData) {
  await requerirSocio();
  const id = String(form.get("id"));
  const contrasena = String(form.get("contrasena") ?? "");
  const ruta = `/usuarios/${id}`;
  const p = problemaContrasena(contrasena);
  if (p) volver(ruta, "error", p);
  const a = supaAdmin();
  const { data: perfil } = await a.schema("core").from("perfil").select("tipo").eq("id", id).single();
  if (perfil?.tipo !== "equipo") volver(ruta, "error", "Las cuentas de cliente no usan contraseña: entran con el enlace al correo.");
  const { error } = await a.auth.admin.updateUserById(id, { password: contrasena });
  if (error) volver(ruta, "error", "No se pudo cambiar: " + error.message);
  await auditar("asignar_contrasena", id, {});
  volver(ruta, "ok", "Contraseña asignada. Compártela por un canal privado.");
}

// ─────────────────────── proyectos del equipo ───────────────────────

export async function asignarProyectoEquipo(form: FormData) {
  await requerirSocio();
  const id = String(form.get("id"));
  const proyectoId = String(form.get("proyecto_id") ?? "");
  const rol = String(form.get("rol") ?? "");
  const ruta = `/usuarios/${id}`;
  if (!proyectoId || !(ROLES_PROYECTO as readonly string[]).includes(rol)) volver(ruta, "error", "Elige proyecto y rol.");
  const { error } = await supaAdmin().schema("core").from("miembro_proyecto").upsert({ proyecto_id: proyectoId, perfil_id: id, rol });
  if (error) volver(ruta, "error", error.message);
  await auditar("asignar_proyecto", id, { rol }, proyectoId);
  revalidatePath(ruta);
  volver(ruta, "ok", "Proyecto asignado.");
}

export async function quitarProyectoEquipo(form: FormData) {
  await requerirSocio();
  const id = String(form.get("id"));
  const proyectoId = String(form.get("proyecto_id") ?? "");
  const ruta = `/usuarios/${id}`;
  await supaAdmin().schema("core").from("miembro_proyecto").delete().eq("proyecto_id", proyectoId).eq("perfil_id", id);
  await auditar("quitar_proyecto", id, {}, proyectoId);
  revalidatePath(ruta);
  volver(ruta, "ok", "Proyecto retirado.");
}

// ─────────────────────── roles del cliente ───────────────────────

export async function guardarRolesCliente(form: FormData) {
  await requerirSocio();
  const id = String(form.get("id"));
  const usuarioClienteId = String(form.get("usuario_cliente_id"));
  const proyectoId = String(form.get("proyecto_id"));
  const roles = form.getAll("roles").map(String).filter((r) => r in ROLES_CLIENTE);
  const ruta = `/usuarios/${id}`;
  const a = supaAdmin();
  const { error } = roles.length
    ? await a.schema("core").from("rol_cliente_proyecto").upsert({ proyecto_id: proyectoId, usuario_cliente_id: usuarioClienteId, roles, activo: true })
    : await a.schema("core").from("rol_cliente_proyecto").update({ activo: false }).eq("proyecto_id", proyectoId).eq("usuario_cliente_id", usuarioClienteId);
  if (error) volver(ruta, "error", error.message.includes("enlace activa") ? "Ese proyecto ya tiene una enlace activa. Quítale el rol a la actual primero." : error.message);
  await auditar("roles_cliente", id, { roles }, proyectoId);
  revalidatePath(ruta);
  volver(ruta, "ok", roles.length ? "Roles guardados." : "Acceso al proyecto retirado.");
}
