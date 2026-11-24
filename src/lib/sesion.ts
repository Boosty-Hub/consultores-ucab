import { cache } from "react";
import { redirect } from "next/navigation";
import { supa } from "@/lib/supabase/server";

export type RolFirma = "socio_admin" | "pm" | "consultor" | "coordinacion";

export type Perfil = {
  id: string;
  nombre: string;
  correo: string;
  tipo: "equipo" | "cliente";
  activo: boolean;
  rolFirma: RolFirma | null;
};

export const ROLES_FIRMA: Record<RolFirma, string> = {
  socio_admin: "Socio / Admin",
  pm: "PM",
  consultor: "Consultor",
  coordinacion: "Coordinación",
};

export const ROLES_CLIENTE: Record<string, { label: string; nota: string }> = {
  enlace: { label: "Enlace", nota: "Contraparte operativa: agenda, documentos, avances. Una por proyecto." },
  comite: { label: "Comité validador", nota: "Revisa y valida los entregables por sección." },
  lector: { label: "Lector", nota: "Consulta y descarga lo validado." },
  colaborador: { label: "Colaborador documental", nota: "Responde solo las solicitudes de documentos asignadas." },
};

/** Perfil de quien hace la petición (una consulta por render). La autorización real sigue siendo la RLS. */
export const perfilActual = cache(async (): Promise<Perfil | null> => {
  const s = await supa();
  const { data: u } = await s.auth.getUser();
  if (!u.user) return null;
  const { data } = await s.schema("core").from("perfil").select("id, nombre, correo, tipo, activo").eq("id", u.user.id).maybeSingle();
  if (!data) return null;
  let rolFirma: RolFirma | null = null;
  if (data.tipo === "equipo") {
    const { data: r } = await s.schema("core").rpc("rol_en_firma");
    rolFirma = (r as RolFirma | null) ?? null;
  }
  return { ...(data as Omit<Perfil, "rolFirma">), rolFirma };
});

/** Admin: solo equipo UCAB activo. El cliente va a su portal; una cuenta sin perfil, fuera. */
export async function requerirEquipo() {
  const p = await perfilActual();
  if (!p || !p.activo) redirect("/auth/sin-acceso");
  if (p.tipo !== "equipo") redirect("/portal");
  return p;
}

export async function requerirSocio() {
  const p = await requerirEquipo();
  if (p.rolFirma !== "socio_admin") redirect("/proyectos");
  return p;
}

export async function requerirCliente() {
  const p = await perfilActual();
  if (!p || !p.activo) redirect("/auth/sin-acceso");
  if (p.tipo !== "cliente") redirect("/proyectos");
  return p;
}

/** Regla de contraseñas (la misma que exige Supabase Auth: 10+ con minúscula, mayúscula y número). */
export function problemaContrasena(c: string): string | null {
  if (c.length < 10) return "La contraseña debe tener al menos 10 caracteres.";
  if (!/[a-z]/.test(c) || !/[A-Z]/.test(c) || !/[0-9]/.test(c)) return "La contraseña debe combinar minúsculas, mayúsculas y números.";
  return null;
}
