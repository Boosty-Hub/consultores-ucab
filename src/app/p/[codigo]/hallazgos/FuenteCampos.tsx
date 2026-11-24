"use client";
import { useState } from "react";

type Ent = { id: string; codigo: string; area: string | null };
type Doc = { id: string; titulo: string };

/** Fuente de una cita: entrevista + minuto, o documento + página/ubicación. «Sin cita no hay hallazgo». */
export function FuenteCampos({ entrevistas, documentos }: { entrevistas: Ent[]; documentos: Doc[] }) {
  const [tipo, setTipo] = useState<"entrevista" | "documento">("entrevista");
  return (
    <fieldset className="flex flex-col gap-3 rounded-lg border border-line p-3">
      <legend className="px-1 text-sm font-medium">Fuente de la cita</legend>
      <input type="hidden" name="fuente_tipo" value={tipo} />
      <div className="flex gap-1 rounded-lg bg-surface-2 p-1 text-sm" role="radiogroup" aria-label="Tipo de fuente">
        {(["entrevista", "documento"] as const).map((t) => (
          <button key={t} type="button" role="radio" aria-checked={tipo === t} onClick={() => setTipo(t)}
            className={`flex-1 rounded-md px-3 py-1.5 ${tipo === t ? "bg-surface font-semibold shadow-sm" : "text-muted"}`}>
            {t === "entrevista" ? "Entrevista" : "Documento"}
          </button>
        ))}
      </div>
      {tipo === "entrevista" ? (
        <div className="grid grid-cols-[minmax(0,1fr)_96px] gap-2">
          <select name="entrevista_id" className="input" required aria-label="Entrevista" defaultValue="">
            <option value="" disabled>Entrevista…</option>
            {entrevistas.map((e) => <option key={e.id} value={e.id}>{e.codigo}{e.area ? ` · ${e.area}` : ""}</option>)}
          </select>
          <input name="minuto" className="input font-mono" placeholder="mm:ss" required pattern="\d{1,3}:\d{2}(:\d{2})?" aria-label="Minuto de la cita" />
        </div>
      ) : (
        <div className="grid grid-cols-[minmax(0,1fr)_80px] gap-2">
          <select name="documento_id" className="input" required aria-label="Documento" defaultValue="">
            <option value="" disabled>Documento…</option>
            {documentos.map((d) => <option key={d.id} value={d.id}>{d.titulo}</option>)}
          </select>
          <input name="pagina" type="number" min={1} className="input" placeholder="Pág." aria-label="Página" />
          <input name="ubicacion" className="input col-span-2" placeholder="o ubicación: hoja, lámina, celda…" aria-label="Ubicación" />
        </div>
      )}
      <textarea name="cita" required minLength={10} rows={3} className="input" aria-label="Cita textual"
        placeholder={tipo === "entrevista" ? "Cita textual tal como está en la transcripción. Usa … para omitir un tramo." : "Texto citado del documento."} />
      {tipo === "entrevista" && <p className="text-xs text-muted">La base comprueba la cita contra la transcripción (±90 s del minuto) y la marca como verificada o no.</p>}
    </fieldset>
  );
}
