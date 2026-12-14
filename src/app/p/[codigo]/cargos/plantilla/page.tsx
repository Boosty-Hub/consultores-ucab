import Link from "next/link";
import { Aviso } from "@/components/Aviso";
import { proyectoPorCodigo, rolEnProyecto } from "@/lib/datos";
import { supa } from "@/lib/supabase/server";
import { CAMPOS_CARGO } from "@/lib/cargos";
import { plantillaDe } from "@/lib/importar-cargos";
import { guardarPlantilla, restaurarPlantilla } from "../actions";

export default async function PlantillaLectura({ params, searchParams }: PageProps<"/p/[codigo]/cargos/plantilla">) {
  const { codigo } = await params;
  const sp = await searchParams;
  const p = await proyectoPorCodigo(codigo);
  const rol = await rolEnProyecto(p.id);
  const s = await supa();
  const pl = await plantillaDe(s, p.id);
  const ruta = `/p/${p.codigo}/cargos/plantilla`;
  const etiquetas = new Map(pl.plantilla.campos.map((c) => [c.campo, c.etiquetas]));
  const edita = rol !== "coordinacion";

  return (
    <>
      <Aviso ok={sp.ok} error={sp.error} />
      <div className="flex flex-col gap-1">
        <Link href={`/p/${p.codigo}/cargos`} className="text-xs text-muted hover:text-fg">← Cargos</Link>
        <h2 className="font-display text-lg font-semibold">Plantilla de lectura de descripciones de cargo</h2>
        <p className="max-w-3xl text-sm text-muted">
          Cada campo se reconoce por las etiquetas con que empieza su sección en el documento (lo que va antes de los dos puntos). No importan mayúsculas ni tildes.
          Las secciones con etiqueta en mayúsculas que no estén aquí se guardan igual, aparte, para no perder nada.
          {pl.id ? "" : " Este proyecto usa la plantilla base: al guardar, queda una propia."}
        </p>
      </div>
      <form action={guardarPlantilla} className="card flex flex-col gap-4 p-5">
        <input type="hidden" name="ruta" value={ruta} />
        <input type="hidden" name="proyecto_id" value={p.id} />
        {pl.id && <input type="hidden" name="id" value={pl.id} />}
        <div className="grid gap-3 md:grid-cols-2">
          {CAMPOS_CARGO.map((c) => (
            <label key={c.campo} className="flex flex-col gap-1">
              <span className="text-sm font-medium">{c.label} <span className="text-xs font-normal text-muted">({c.tipo === "lista" ? "lista numerada" : c.tipo === "linea" ? "una línea" : "texto"})</span></span>
              <input name={`c_${c.campo}`} defaultValue={(etiquetas.get(c.campo) ?? []).join("; ")} className="input text-sm" disabled={!edita} placeholder="Etiquetas separadas por ;" />
            </label>
          ))}
        </div>
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">Líneas que se ignoran <span className="text-xs font-normal text-muted">(encabezados y pies de página; # vale por cualquier número)</span></span>
          <textarea name="ignorar" rows={3} defaultValue={pl.plantilla.ignorar.join("\n")} className="input font-mono text-xs" disabled={!edita} />
        </label>
        {edita && <button className="btn self-start">Guardar plantilla</button>}
      </form>
      {edita && pl.id && (
        <form action={restaurarPlantilla}>
          <input type="hidden" name="ruta" value={ruta} />
          <input type="hidden" name="id" value={pl.id} />
          <button className="btn-ghost text-sm text-muted">Volver a la plantilla base</button>
        </form>
      )}
    </>
  );
}
