"use client";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";

export type EntradaPaleta = { grupo: string; label: string; pista?: string; href: string };

const norm = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Búsqueda universal (Ctrl/⌘ K): códigos, áreas, preguntas guía, pantallas y acciones. */
export function Paleta({ entradas }: { entradas: EntradaPaleta[] }) {
  const router = useRouter();
  const [abierta, setAbierta] = useState(false);
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const abrir = () => { setQ(""); setSel(0); setAbierta(true); };
    const tecla = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); abrir(); }
      if (e.key === "Escape") setAbierta(false);
    };
    window.addEventListener("keydown", tecla);
    window.addEventListener("abrir-paleta", abrir);
    return () => { window.removeEventListener("keydown", tecla); window.removeEventListener("abrir-paleta", abrir); };
  }, []);

  const lista = useMemo(() => {
    const t = norm(q.trim());
    const xs = !t ? entradas.filter((e) => e.grupo === "Ir a" || e.grupo === "Acciones") : entradas.filter((e) => norm(`${e.label} ${e.pista ?? ""} ${e.grupo}`).includes(t));
    return xs.slice(0, 40);
  }, [q, entradas]);

  if (!abierta) return null;
  const ir = (e: EntradaPaleta) => { setAbierta(false); router.push(e.href); };
  return (
    <div className="paleta" onClick={(e) => { if (e.target === e.currentTarget) setAbierta(false); }}>
      <div className="paleta-caja" role="dialog" aria-label="Buscar o ir a">
        <input
          ref={input}
          autoFocus
          value={q}
          onChange={(e) => { setQ(e.target.value); setSel(0); }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); setSel((s) => Math.min(s + 1, lista.length - 1)); }
            if (e.key === "ArrowUp") { e.preventDefault(); setSel((s) => Math.max(s - 1, 0)); }
            if (e.key === "Enter" && lista[sel]) ir(lista[sel]);
          }}
          placeholder="Código (E03, H-012, PG-04), área, pregunta guía o acción…"
          aria-label="Buscar"
          className="paleta-input"
        />
        <ul className="paleta-lista" role="listbox">
          {lista.map((e, i) => {
            const cab = i === 0 || lista[i - 1].grupo !== e.grupo ? <li key={`g-${e.grupo}-${i}`} className="paleta-grupo" role="presentation">{e.grupo}</li> : null;
            return [cab, (
              <li key={`${e.href}-${i}`} role="option" aria-selected={i === sel} className={i === sel ? "on" : ""} onMouseEnter={() => setSel(i)} onClick={() => ir(e)}>
                <span className="truncate">{e.label}</span>{e.pista && <small>{e.pista}</small>}
              </li>
            )];
          })}
          {!lista.length && <li className="text-muted">Sin resultados. Prueba con un código como E03 o H-012.</li>}
        </ul>
        <div className="paleta-pie"><span>↑↓ moverse</span><span>Enter abrir</span><span>Esc cerrar</span></div>
      </div>
    </div>
  );
}

export function BotonBuscar() {
  return (
    <button type="button" className="buscar" onClick={() => window.dispatchEvent(new Event("abrir-paleta"))}>
      <span>Buscar o ir a…</span><kbd>Ctrl K</kbd>
    </button>
  );
}
