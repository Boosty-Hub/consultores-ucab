import Link from "next/link";
import { notFound } from "next/navigation";
import { supa } from "@/lib/supabase/server";
import { requerirCliente } from "@/lib/sesion";
import { aceptarAviso } from "./actions";
import { NavPortal } from "./NavPortal";

import { VERSION_AVISO } from "@/lib/portal";

/** Portal del cliente: una columna, pensado primero para el teléfono. */
export default async function LayoutPortal({ children, params }: LayoutProps<"/portal/[codigo]">) {
  const yo = await requerirCliente();
  const { codigo } = await params;
  const s = await supa();
  const { data: mios } = await s.schema("portal").rpc("mis_proyectos");
  const proyecto = ((mios ?? []) as { proyecto_id: string; codigo: string; nombre: string; cliente: string; roles: string[] }[]).find((p) => p.codigo === codigo.toUpperCase());
  if (!proyecto) notFound();
  const veInforme = proyecto.roles.some((r) => ["comite", "enlace", "lector"].includes(r));
  const veMesas = proyecto.roles.some((r) => r === "comite" || r === "enlace");
  const [{ data: aviso }, { data: sol }, { data: infs }, { data: mesas }] = await Promise.all([
    s.schema("portal").from("aceptacion_aviso").select("version").eq("perfil_id", yo.id).maybeSingle(),
    s.schema("portal").rpc("mis_solicitudes", { p_proyecto: proyecto.proyecto_id }),
    veInforme ? s.schema("portal").rpc("mis_rondas", { p_proyecto: proyecto.proyecto_id }) : Promise.resolve({ data: null }),
    veMesas ? s.schema("portal").rpc("mis_mesas", { p_proyecto: proyecto.proyecto_id }) : Promise.resolve({ data: null }),
    s.schema("portal").rpc("registrar_visita", { p_proyecto: proyecto.proyecto_id }),
  ]);
  const mesasPendientes = proyecto.roles.includes("comite") ? ((mesas ?? []) as { mi_veredicto: string | null }[]).filter((x) => !x.mi_veredicto).length : 0;
  // Pendiente = solicitado y sin un archivo en revisión por UCAB (la misma regla que «Te toca a ti»).
  const pendientes = ((sol ?? []) as { estado: string; entregas: { estado: string }[] }[])
    .filter((x) => x.estado === "solicitado" && !x.entregas.some((e) => e.estado === "recibida")).length;
  const base = `/portal/${proyecto.codigo}`;

  return (
    <div className="min-h-screen bg-bg">
      <header className="no-imprimir sticky top-0 z-20 border-b border-line bg-surface">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3">
          <Link href={base} className="min-w-0">
            <span className="block text-xs text-muted">Consultores UCAB · Portal del cliente</span>
            <span className="block truncate font-display font-semibold">{proyecto.cliente}</span>
          </Link>
          <div className="flex shrink-0 items-center gap-2">
            <span className="hidden text-sm text-muted sm:inline">{yo.nombre}</span>
            <form action="/auth/salir" method="post"><button className="btn-ghost py-1" type="submit">Salir</button></form>
          </div>
        </div>
        <NavPortal base={base} agenda={proyecto.roles.includes("enlace")} pendientes={proyecto.roles.some((r) => r === "enlace" || r === "colaborador") ? pendientes : null}
          informe={veInforme ? 0 : null} mesas={veMesas && ((mesas ?? []) as unknown[]).length ? mesasPendientes : null}
          validacion={veInforme ? ((infs ?? []) as { estado: string; mi_estado: string | null }[]).filter((x) => (x.estado === "abierta" && (x.mi_estado === "pendiente" || x.mi_estado === "borrador")) || (x.estado === "en_confirmacion" && x.mi_estado === "enviada")).length : null} />
      </header>
      <main className="mx-auto flex w-full max-w-3xl flex-col gap-5 px-4 pb-16 pt-5">
        {aviso?.version === VERSION_AVISO ? children : (
          <section className="card flex flex-col gap-4 p-5">
            <h1 className="font-display text-xl font-semibold">Antes de entrar</h1>
            <div className="flex flex-col gap-2 text-sm leading-relaxed">
              <p>Este portal es un espacio privado entre Consultores UCAB y {proyecto.cliente} para el proyecto «{proyecto.nombre}».</p>
              <p>La información que veas aquí es confidencial: no la reenvíes fuera de las personas autorizadas por tu organización. Los documentos que entregues se usan solo para este proyecto y quedan registrados con fecha y persona.</p>
              <p>Te pedimos entregar archivos digitales, sin marcas de agua y sin datos personales (cédulas, salarios individuales, direcciones) salvo que el equipo los solicite expresamente.</p>
            </div>
            <form action={aceptarAviso} className="flex flex-col gap-3">
              <input type="hidden" name="ruta" value={base} />
              <input type="hidden" name="version" value={VERSION_AVISO} />
              <label className="flex items-start gap-2 text-sm"><input type="checkbox" required className="mt-1" /> Leí y acepto las condiciones de uso y confidencialidad del portal.</label>
              <button className="btn self-start" type="submit">Entrar al portal</button>
            </form>
          </section>
        )}
      </main>
    </div>
  );
}
