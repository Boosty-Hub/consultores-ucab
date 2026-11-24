"use server";
import { revalidatePath } from "next/cache";
import { supa } from "@/lib/supabase/server";
import { auditar, mensajeError, texto, volver } from "@/lib/acciones";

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
