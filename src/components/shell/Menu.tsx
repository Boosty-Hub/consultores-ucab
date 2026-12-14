"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

export type ItemMenu = { href: string; label: string; cuenta?: string | number | null; alerta?: boolean; futuro?: string; exacto?: boolean };
export type GrupoMenu = { titulo?: string; items: ItemMenu[] };

/** Menú lateral: grupos por etapa, contadores y estado activo según la ruta. En el teléfono se abre como cajón. */
export function Menu({ grupos, cabecera }: { grupos: GrupoMenu[]; cabecera?: React.ReactNode }) {
  const ruta = usePathname();
  const [abierto, setAbierto] = useState(false);
  const activo = (it: ItemMenu) => (it.exacto ? ruta === it.href : ruta === it.href || ruta.startsWith(it.href + "/"));

  return (
    <>
      <button type="button" className="menu-toggle" aria-expanded={abierto} aria-controls="menu-lateral" onClick={() => setAbierto((v) => !v)}>
        <span aria-hidden="true">{abierto ? "✕" : "☰"}</span><span className="sr-only">{abierto ? "Cerrar menú" : "Abrir menú"}</span>
      </button>
      <nav id="menu-lateral" className={`menu ${abierto ? "abierto" : ""}`} aria-label="Principal"
        onClick={(e) => { if ((e.target as HTMLElement).closest("a")) setAbierto(false); }}>
        {cabecera}
        {grupos.map((g, i) => (
          <div key={i} className="flex flex-col gap-0.5">
            {g.titulo && <div className="menu-grupo">{g.titulo}</div>}
            {g.items.map((it) =>
              it.futuro ? (
                <span key={it.label} className="menu-item opacity-50" title={`Llega en ${it.futuro}`}>
                  {it.label}<span className="menu-n">{it.futuro}</span>
                </span>
              ) : (
                <Link key={it.href} href={it.href} className="menu-item" aria-current={activo(it) ? "page" : undefined}>
                  {it.label}
                  {it.cuenta !== undefined && it.cuenta !== null && it.cuenta !== "" && (
                    <span className={`menu-n ${it.alerta ? "alerta" : ""}`}>{it.cuenta}</span>
                  )}
                </Link>
              ),
            )}
          </div>
        ))}
      </nav>
      {abierto && <button type="button" className="menu-velo" aria-label="Cerrar menú" onClick={() => setAbierto(false)} />}
    </>
  );
}
