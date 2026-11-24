"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

export function Pestanas({ codigo, rol }: { codigo: string; rol: string | null }) {
  const ruta = usePathname();
  const base = `/p/${codigo}`;
  const tabs = [
    { href: base, label: "Tablero" },
    { href: `${base}/calendario`, label: "Calendario" },
    { href: `${base}/entrevistas`, label: "Entrevistas" },
    { href: `${base}/guiones`, label: "Guiones" },
    ...(rol === "coordinacion" ? [] : [{ href: `${base}/hallazgos`, label: "Hallazgos" }]),
    { href: `${base}/preguntas`, label: "Preguntas guía" },
    { href: `${base}/documentos`, label: "Documentos" },
    { href: `${base}/ficha`, label: "Ficha del proyecto" },
  ];
  return (
    <nav className="-mb-px flex gap-1 overflow-x-auto" aria-label="Secciones del proyecto">
      {tabs.map((t) => {
        const activa = t.href === base ? ruta === base : ruta.startsWith(t.href);
        return (
          <Link
            key={t.href}
            href={t.href}
            className={`whitespace-nowrap border-b-2 px-3 py-2 text-sm ${activa ? "border-accent font-semibold text-accent" : "border-transparent text-muted hover:text-fg"}`}
          >
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
