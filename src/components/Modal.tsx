"use client";
import { useEffect, useRef, type ReactNode } from "react";

/**
 * Botón que abre una ventana (diálogo nativo) con un formulario de alta o carga. Así todas las altas se ven igual:
 * el botón va arriba, junto al título de la pantalla, y el formulario no ocupa la página.
 * `abierto` la abre al cargar (p. ej. ?nuevo=1 o al venir de una alerta). Se cierra con Esc, con ✕, tocando fuera o al enviar.
 */
export function Modal({ boton, titulo, children, abierto = false, principal = true, ancho = "md", claseBoton = "" }: {
  boton: ReactNode; titulo: string; children: ReactNode; abierto?: boolean; principal?: boolean; ancho?: "sm" | "md" | "lg"; claseBoton?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (abierto && !ref.current?.open) ref.current?.showModal(); }, [abierto]);
  const w = { sm: "min(480px, calc(100vw - 1.5rem))", md: "min(720px, calc(100vw - 1.5rem))", lg: "min(1040px, calc(100vw - 1.5rem))" }[ancho];
  return (
    <>
      <button type="button" className={`${principal ? "btn" : "btn-ghost"} ${claseBoton}`} onClick={() => ref.current?.showModal()}>{boton}</button>
      <dialog
        ref={ref}
        className="modal"
        style={{ width: w }}
        aria-label={titulo}
        onClick={(e) => { if (e.target === ref.current) ref.current?.close(); }}
        // El formulario se envía (la acción del servidor sigue su curso) y la ventana se cierra; el aviso sale en la página.
        onSubmit={(e) => { if (!e.defaultPrevented) setTimeout(() => ref.current?.close(), 0); }}
      >
        <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3">
          <h2 className="font-display text-base font-semibold">{titulo}</h2>
          <button type="button" className="rounded-md px-2 py-1 text-muted hover:bg-surface-2" onClick={() => ref.current?.close()} aria-label="Cerrar">✕</button>
        </div>
        <div className="max-h-[calc(90vh-3.5rem)] overflow-y-auto p-5">{children}</div>
      </dialog>
    </>
  );
}
