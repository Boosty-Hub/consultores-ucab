import { Chip } from "@/components/ui";
import { supa } from "@/lib/supabase/server";
import { requerirCliente, ROLES_CLIENTE } from "@/lib/sesion";

type MiProyecto = { proyecto_id: string; codigo: string; nombre: string; cliente: string; estado: string; inicio: string | null; fin: string | null; roles: string[] };

/** Portal del cliente · inicio. Solo lee portal.mis_proyectos(): nunca tablas internas de core ni evidencia. */
export default async function Portal() {
  const yo = await requerirCliente();
  const s = await supa();
  const { data } = await s.schema("portal").rpc("mis_proyectos");
  const proyectos = (data ?? []) as MiProyecto[];
  return (
    <>
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-3">
          <div className="flex items-baseline gap-2">
            <span className="font-display text-base font-semibold">Consultores UCAB</span>
            <span className="text-xs text-muted">Portal del cliente</span>
          </div>
          <div className="flex items-center gap-3 text-sm">
            <span className="hidden text-muted sm:inline">{yo.nombre}</span>
            <form action="/auth/salir" method="post"><button className="btn-ghost" type="submit">Salir</button></form>
          </div>
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-8">
        <div>
          <h1 className="font-display text-2xl font-semibold">Hola, {yo.nombre.split(" ")[0]}</h1>
          <p className="text-sm text-muted">Tus proyectos con Consultores UCAB.</p>
        </div>
        {proyectos.length === 0 ? (
          <div className="card p-6 text-sm text-muted">Tu cuenta todavía no tiene proyectos asignados. Escribe a tu contacto en Consultores UCAB.</div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {proyectos.map((p) => (
              <div key={p.proyecto_id} className="card flex flex-col gap-3 p-5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs text-accent">{p.codigo}</span>
                  <Chip tono={p.estado === "activo" ? "ok" : "muted"}>{p.estado}</Chip>
                </div>
                <div>
                  <div className="font-display font-semibold">{p.cliente}</div>
                  <div className="text-sm text-muted">{p.nombre}</div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {p.roles.map((r) => <Chip key={r} tono="acc">{ROLES_CLIENTE[r]?.label ?? r}</Chip>)}
                </div>
                <p className="border-t border-line pt-3 text-xs text-muted">Aquí verás el cronograma, las solicitudes de documentos y los entregables a medida que el equipo los publique.</p>
              </div>
            ))}
          </div>
        )}
      </main>
    </>
  );
}
