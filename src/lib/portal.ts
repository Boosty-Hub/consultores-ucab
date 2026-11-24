/** Versión vigente del aviso de confidencialidad del portal. Cambiarla obliga a aceptarlo de nuevo. */
export const VERSION_AVISO = "2026-11-24";

export const ESTADOS_SOLICITUD: Record<string, { label: string; tono: string }> = {
  solicitado: { label: "Pendiente", tono: "warn" },
  recibido: { label: "Recibido", tono: "ok" },
  parcial: { label: "Parcial", tono: "info" },
  no_existe: { label: "No existe", tono: "muted" },
  fisico: { label: "Entrega física", tono: "acc" },
};

export const ESTADOS_ENTREGA: Record<string, { label: string; tono: string }> = {
  recibida: { label: "En revisión por UCAB", tono: "info" },
  aceptada: { label: "Aceptado", tono: "ok" },
  rechazada: { label: "Rechazado", tono: "bad" },
};
