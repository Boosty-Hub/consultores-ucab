import Link from "next/link";
import { perfilActual, ROLES_FIRMA } from "@/lib/sesion";

export async function Encabezado() {
  const p = await perfilActual();
  const esSocio = p?.rolFirma === "socio_admin";
  return (
    <header className="border-b border-line bg-surface">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3">
        <div className="flex items-center gap-5">
          <Link href="/proyectos" className="flex items-baseline gap-2">
            <span className="font-display text-base font-semibold">Consultores UCAB</span>
            <span className="hidden text-xs text-muted lg:inline">Plataforma de proyectos</span>
          </Link>
          <nav className="flex items-center gap-1 text-sm" aria-label="Principal">
            <Link href="/proyectos" className="rounded-md px-2.5 py-1 hover:bg-surface-2">Proyectos</Link>
            {esSocio && <Link href="/usuarios" className="rounded-md px-2.5 py-1 hover:bg-surface-2">Usuarios</Link>}
          </nav>
        </div>
        <div className="flex items-center gap-3 text-sm">
          <Link href="/cuenta" className="hidden text-right leading-tight md:block hover:text-accent">
            <span className="block">{p?.nombre}</span>
            <span className="block text-xs text-muted">{p?.rolFirma ? ROLES_FIRMA[p.rolFirma] : ""}</span>
          </Link>
          <form action="/auth/salir" method="post">
            <button className="btn-ghost" type="submit">Salir</button>
          </form>
        </div>
      </div>
    </header>
  );
}
