import { localCaracas, type Mesa } from "@/lib/mesas";
import { crearMesa, editarMesa } from "./actions";

/** Alta o edición de los datos de una mesa (servidor: sin estado de cliente). */
export function FormMesa({ ruta, proyecto, hitos, m }: { ruta: string; proyecto: string; hitos: { id: string; titulo: string; fecha: string }[]; m?: Mesa }) {
  const e = "flex flex-col gap-1 text-xs text-muted";
  return (
    <form action={m ? editarMesa : crearMesa} className="flex flex-col gap-3 text-sm">
      <input type="hidden" name="ruta" value={ruta} />
      <input type="hidden" name="proyecto_id" value={proyecto} />
      {m && <input type="hidden" name="mesa_id" value={m.id} />}
      <label className={e}>Título<input name="titulo" required minLength={3} maxLength={200} defaultValue={m?.titulo ?? ""} className="input" placeholder="Mesa de estructura" /></label>
      <label className={e}>Objetivo<textarea name="objetivo" rows={3} maxLength={2000} defaultValue={m?.objetivo ?? ""} className="input" placeholder="Elegir el modelo de estructura" /></label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className={e}>Fecha y hora (Caracas)<input type="datetime-local" name="fecha" defaultValue={localCaracas(m?.fecha ?? null)} className="input" /></label>
        <label className={e}>Lugar<input name="lugar" maxLength={200} defaultValue={m?.lugar ?? ""} className="input" placeholder="Sala del comité" /></label>
      </div>
      {hitos.length > 0 && (
        <label className={e}>Hito del calendario (opcional)
          <select name="hito_id" defaultValue={m?.hito_id ?? ""} className="input">
            <option value="">Ninguno</option>
            {hitos.map((h) => <option key={h.id} value={h.id}>{h.fecha} · {h.titulo}</option>)}
          </select>
        </label>
      )}
      <button className="btn self-start">{m ? "Guardar" : "Crear mesa"}</button>
    </form>
  );
}
