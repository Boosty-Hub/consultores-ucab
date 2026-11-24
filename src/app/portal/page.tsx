import Link from "next/link";
import { redirect } from "next/navigation";
import { Chip } from "@/components/ui";
import { supa } from "@/lib/supabase/server";
import { requerirCliente, ROLES_CLIENTE } from "@/lib/sesion";

type MiProyecto = { proyecto_id: string; codigo: string; nombre: string; cliente: string; estado: string; roles: string[] };

/** Portal del cliente · lista de sus proyectos. Con uno solo, entra directo. */
export default async function Portal() {
  const yo = await requerirCliente();
  const s = await supa();
  const { data } = await s.schema("portal").rpc("mis_proyectos");
  const proyectos = (data ?? []) as MiProyecto[];
  if (proyectos.length === 1) redirect(`/portal/${proyectos[0].codigo}`);
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-5 px-4 py-8">
      <div className="flex items-center justify-between gap-3">
        <div>
          <span className="text-xs text-muted">Consultores UCAB · Portal del cliente</span>
          <h1 className="font-display text-2xl font-semibold">Hola, {yo.nombre.split(" ")[0]}</h1>
        </div>
        <form action="/auth/salir" method="post"><button className="btn-ghost" type="submit">Salir</button></form>
      </div>
      {!proyectos.length ? (
        <div className="card p-6 text-sm text-muted">Tu cuenta todavía no tiene proyectos asignados. Escribe a tu contacto en Consultores UCAB.</div>
      ) : (
        <div className="grid gap-3">
          {proyectos.map((p) => (
            <Link key={p.proyecto_id} href={`/portal/${p.codigo}`} className="card flex flex-col gap-2 p-5 hover:border-accent">
              <span className="font-display font-semibold">{p.cliente}</span>
              <span className="text-sm text-muted">{p.nombre}</span>
              <span className="flex flex-wrap gap-1.5">{p.roles.map((r) => <Chip key={r} tono="acc">{ROLES_CLIENTE[r]?.label ?? r}</Chip>)}</span>
            </Link>
          ))}
        </div>
      )}
    </main>
  );
}
