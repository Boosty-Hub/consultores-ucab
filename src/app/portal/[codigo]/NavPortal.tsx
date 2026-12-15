"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

export function NavPortal({ base, pendientes, informe, validacion, agenda, mesas }: { base: string; pendientes: number | null; informe: number | null; validacion: number | null; agenda: boolean; mesas: number | null }) {
  const ruta = usePathname();
  const items = [
    { href: base, label: "Inicio", activo: ruta === base },
    ...(pendientes !== null ? [{ href: `${base}/solicitudes`, label: "Documentos", activo: ruta.startsWith(`${base}/solicitudes`), n: pendientes }] : []),
    ...(agenda ? [{ href: `${base}/agenda`, label: "Agenda", activo: ruta.startsWith(`${base}/agenda`) }] : []),
    ...(informe !== null ? [{ href: `${base}/informe`, label: "Informe", activo: ruta.startsWith(`${base}/informe`), n: informe }] : []),
    ...(mesas !== null ? [{ href: `${base}/mesas`, label: "Mesas", activo: ruta.startsWith(`${base}/mesas`), n: mesas }] : []),
    ...(validacion !== null ? [{ href: `${base}/validacion`, label: "Validación", activo: ruta.startsWith(`${base}/validacion`), n: validacion }] : []),
  ];
  return (
    <nav className="mx-auto flex max-w-3xl gap-1 overflow-x-auto px-4" aria-label="Portal">
      {items.map((it) => (
        <Link key={it.href} href={it.href} aria-current={it.activo ? "page" : undefined}
          className={`-mb-px flex items-center gap-2 border-b-2 px-3 py-2 text-sm ${it.activo ? "border-accent font-semibold text-accent" : "border-transparent text-muted"}`}>
          {it.label}
          {"n" in it && it.n ? <span className="rounded-full bg-bad px-1.5 font-mono text-[11px] text-white">{it.n}</span> : null}
        </Link>
      ))}
    </nav>
  );
}
