"use client";
import { useEffect } from "react";

/** Una hipótesis de sesión avisa a la proyección de su mesa (mismo navegador) que vuelva a leerla tras cada cambio. */
export function AvisoProyeccion({ mesa, marca }: { mesa: string; marca: string }) {
  useEffect(() => {
    const c = new BroadcastChannel(`mesa-${mesa}`);
    c.postMessage({ recargar: true });
    c.close();
  }, [mesa, marca]);
  return null;
}
