import Link from "next/link";
import { Encabezado } from "@/components/Encabezado";
import { Chip } from "@/components/ui";
import { supa } from "@/lib/supabase/server";
import { requerirEquipo } from "@/lib/sesion";

export default async function Proyectos() {
  const yo = await requerirEquipo();
  const s = await supa();
  const { data: proyectos } = await s
    .schema("core")
    .from("proyecto")
    .select("id, codigo, nombre, estado, inicio, cliente:cliente_id(nombre)")
    .order("creado_en", { ascending: false });
  const { data: ents } = await s.schema("evidencia").from("entrevista").select("proyecto_id, serie, estado");
  return (
    <>
      <Encabezado />
      <main className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl font-semibold">Proyectos</h1>
            <p className="text-sm text-muted">{yo.rolFirma === "socio_admin" ? "Todos los proyectos de la firma." : "Los proyectos donde participas."}</p>
          </div>
          {yo.rolFirma === "socio_admin" && <Link href="/proyectos/nuevo" className="btn">Nuevo proyecto</Link>}
        </div>
        {!proyectos?.length ? (
          <div className="card p-6 text-sm text-muted">Todavía no estás asignado a ningún proyecto. Pide a la PM o al socio que te agregue.</div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {proyectos.map((p) => {
              const e = (ents ?? []).filter((x) => x.proyecto_id === p.id && x.serie === "E");
              const hechas = e.filter((x) => ["revisada", "cerrada"].includes(x.estado)).length;
              const cliente = (p.cliente as unknown as { nombre: string } | null)?.nombre;
              return (
                <Link key={p.id} href={`/p/${p.codigo}`} className="card flex flex-col gap-3 p-5 hover:border-accent">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs text-accent">{p.codigo}</span>
                    <Chip tono={p.estado === "activo" ? "ok" : "muted"}>{p.estado}</Chip>
                  </div>
                  <div>
                    <div className="font-display font-semibold">{cliente}</div>
                    <div className="text-sm text-muted">{p.nombre}</div>
                  </div>
                  <div className="flex flex-col gap-1">
                    <div className="flex h-2 overflow-hidden rounded-full bg-surface-2">
                      <span style={{ width: `${e.length ? (hechas / e.length) * 100 : 0}%`, background: "var(--ok)" }} />
                    </div>
                    <span className="text-xs text-muted tabular">{hechas}/{e.length} entrevistas con minuta revisada</span>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </main>
    </>
  );
}
