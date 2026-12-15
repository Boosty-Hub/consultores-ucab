"use client";
import type { ComponentProps } from "react";
import { Organigrama } from "@/components/Organigrama";

/** Organigrama para proyectar: sin enlaces a fichas de unidades (en un escenario no existen fuera de él). */
export function VistaOrganigrama(p: Omit<ComponentProps<typeof Organigrama>, "enlaceUnidad" | "ficha">) {
  return <Organigrama {...p} enlaceUnidad={() => null} />;
}
