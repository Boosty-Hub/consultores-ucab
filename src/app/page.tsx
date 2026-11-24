import { redirect } from "next/navigation";
import { perfilActual } from "@/lib/sesion";

/** Reparte según el tipo de cuenta: equipo al admin, cliente a su portal. */
export default async function Inicio() {
  const p = await perfilActual();
  if (!p || !p.activo) redirect("/auth/sin-acceso");
  redirect(p.tipo === "cliente" ? "/portal" : "/proyectos");
}
