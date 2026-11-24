import { supaAdmin } from "@/lib/supabase/server";
import type { RolFirma } from "@/lib/sesion";

export type FilaUsuario = {
  id: string;
  nombre: string;
  correo: string;
  tipo: "equipo" | "cliente";
  activo: boolean;
  creado_en: string;
  ultimoAcceso: string | null;
  rolFirma: RolFirma | null;
  proyectosEquipo: { proyecto_id: string; codigo: string; rol: string }[];
  usuarioClienteId: string | null;
  cliente: { id: string; nombre: string } | null;
  cargo: string | null;
  proyectosCliente: { proyecto_id: string; codigo: string; roles: string[]; activo: boolean }[];
};

/** Directorio completo para el módulo de usuarios. Solo se llama tras requerirSocio(). */
export async function directorio(): Promise<FilaUsuario[]> {
  const a = supaAdmin();
  const [perfiles, firma, mp, uc, rcp, auth] = await Promise.all([
    a.schema("core").from("perfil").select("id, nombre, correo, tipo, activo, creado_en").order("nombre"),
    a.schema("core").from("miembro_firma").select("perfil_id, rol"),
    a.schema("core").from("miembro_proyecto").select("perfil_id, proyecto_id, rol, proyecto:proyecto_id(codigo)"),
    a.schema("core").from("usuario_cliente").select("id, perfil_id, cargo_texto, cliente:cliente_id(id, nombre)"),
    a.schema("core").from("rol_cliente_proyecto").select("usuario_cliente_id, proyecto_id, roles, activo, proyecto:proyecto_id(codigo)"),
    a.auth.admin.listUsers({ perPage: 1000 }),
  ]);
  const acceso = new Map((auth.data?.users ?? []).map((u) => [u.id, u.last_sign_in_at ?? null]));
  return (perfiles.data ?? []).map((p) => {
    const u = (uc.data ?? []).find((x) => x.perfil_id === p.id);
    return {
      ...(p as Pick<FilaUsuario, "id" | "nombre" | "correo" | "tipo" | "activo" | "creado_en">),
      ultimoAcceso: acceso.get(p.id) ?? null,
      rolFirma: ((firma.data ?? []).find((f) => f.perfil_id === p.id)?.rol as RolFirma | undefined) ?? null,
      proyectosEquipo: (mp.data ?? [])
        .filter((m) => m.perfil_id === p.id)
        .map((m) => ({ proyecto_id: m.proyecto_id, rol: m.rol, codigo: (m.proyecto as unknown as { codigo: string }).codigo })),
      usuarioClienteId: u?.id ?? null,
      cliente: (u?.cliente as unknown as { id: string; nombre: string } | null) ?? null,
      cargo: u?.cargo_texto ?? null,
      proyectosCliente: u
        ? (rcp.data ?? [])
            .filter((r) => r.usuario_cliente_id === u.id)
            .map((r) => ({ proyecto_id: r.proyecto_id, roles: r.roles, activo: r.activo, codigo: (r.proyecto as unknown as { codigo: string }).codigo }))
        : [],
    };
  });
}

export async function catalogos() {
  const a = supaAdmin();
  const [clientes, proyectos] = await Promise.all([
    a.schema("core").from("cliente").select("id, nombre").order("nombre"),
    a.schema("core").from("proyecto").select("id, codigo, nombre, cliente_id, estado").in("estado", ["activo", "pausado"]).order("codigo"),
  ]);
  return { clientes: clientes.data ?? [], proyectos: proyectos.data ?? [] };
}

const FMT = new Intl.DateTimeFormat("es-VE", { timeZone: "America/Caracas", day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

export function fechaHora(iso: string | null) {
  return iso ? FMT.format(new Date(iso)) : "Nunca";
}

/** «hace 3 d» para lectura rápida en tablas. */
export function haceCuanto(iso: string | null) {
  if (!iso) return "Nunca";
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 60) return `hace ${Math.max(min, 1)} min`;
  const h = Math.round(min / 60);
  if (h < 48) return `hace ${h} h`;
  return `hace ${Math.round(h / 24)} d`;
}
