import Link from "next/link";
import { Aviso } from "@/components/Aviso";
import { Organigrama } from "@/components/Organigrama";
import { supa } from "@/lib/supabase/server";
import { proyectoPorCodigo, rolEnProyecto } from "@/lib/datos";
import { catalogosDe } from "@/lib/catalogos";
import { unidadesDe } from "@/lib/unidades";
import { apilarSugerido, configEstructura, type NodoOrg } from "@/lib/organigrama";
import { guardarEstructura } from "./actions";

export default async function OrganigramaPagina({ params, searchParams }: PageProps<"/p/[codigo]/organigrama">) {
  const { codigo } = await params;
  const sp = await searchParams;
  const p = await proyectoPorCodigo(codigo);
  const rol = await rolEnProyecto(p.id);
  const esPm = rol === "pm" || rol === "socio_admin";
  const s = await supa();
  const [unidades, cats, { data: cargos }] = await Promise.all([
    unidadesDe(p.id),
    catalogosDe(p.id, ["tipo_unidad"]),
    s.schema("org").from("cargo").select("unidad_id").eq("proyecto_id", p.id).neq("estado", "descartado").not("unidad_id", "is", null).limit(20000),
  ]);
  const nCargos = new Map<string, number>();
  for (const c of cargos ?? []) nCargos.set(c.unidad_id!, (nCargos.get(c.unidad_id!) ?? 0) + 1);
  const nodos: NodoOrg[] = unidades.map((u) => ({ id: u.id, nombre: u.nombre, codigo: u.codigo, tipo: u.tipo, padre_id: u.padre_id, activa: u.activa, cargos: nCargos.get(u.id) ?? 0 }));
  const tipos = (cats.tipo_unidad ?? []).filter((t) => t.activo).map((t) => ({ clave: t.clave, nombre: t.nombre }));
  const cfg = configEstructura(p.config as Record<string, unknown>);
  const ruta = `/p/${p.codigo}/organigrama`;
  const cliente = (p.cliente as unknown as { nombre: string } | null)?.nombre ?? p.nombre;
  const hoy = new Intl.DateTimeFormat("es-VE", { timeZone: "America/Caracas", day: "numeric", month: "long", year: "numeric" }).format(new Date());

  return (
    <>
      <Aviso ok={sp.ok} error={sp.error} />
      <div className="flex flex-col gap-1">
        <h2 className="font-display text-lg font-semibold">Organigrama</h2>
        <p className="max-w-3xl text-sm text-muted">
          La estructura tal como está en el <Link href={`/p/${p.codigo}/unidades`} className="text-accent">catálogo de unidades</Link>: lo que se corrija allí se ve aquí.
          Debajo, los indicadores de estructura: cuántos reportan a cada unidad y cuántos niveles tiene cada rama.
        </p>
      </div>
      {nodos.length ? (
        <Organigrama nodos={nodos} tipos={tipos} cfg={cfg} apilarInicial={apilarSugerido(nodos.filter((n) => n.activa))} base={`/p/${p.codigo}`}
          titulo={`Organigrama · ${cliente}`} pie={`Fuente: catálogo de unidades del proyecto ${p.codigo} · Consultores UCAB · ${hoy} · Uso interno`} archivo={`organigrama-${p.codigo}`} />
      ) : (
        <div className="card p-5 text-sm text-muted">Todavía no hay unidades. Cárgalas en <Link href={`/p/${p.codigo}/unidades`} className="text-accent">Unidades</Link> y el organigrama se arma solo.</div>
      )}
      {esPm && nodos.length > 0 && (
        <details className="card p-5 text-sm">
          <summary className="cursor-pointer font-medium">Criterios de los indicadores</summary>
          <form action={guardarEstructura} className="mt-3 flex flex-col gap-3">
            <input type="hidden" name="ruta" value={ruta} />
            <input type="hidden" name="proyecto_id" value={p.id} />
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-muted">Banda de tramo de control: de</span>
              <input name="tramo_min" type="number" min={1} max={50} defaultValue={cfg.tramo[0]} className="input w-20" aria-label="Tramo mínimo" />
              <span className="text-muted">a</span>
              <input name="tramo_max" type="number" min={1} max={50} defaultValue={cfg.tramo[1]} className="input w-20" aria-label="Tramo máximo" />
              <span className="text-muted">reportes directos</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-muted">Profundidad máxima por rama (opcional):</span>
              <input name="profundidad_max" type="number" min={1} max={20} defaultValue={cfg.profundidad_max ?? ""} className="input w-20" aria-label="Profundidad máxima" />
            </div>
            <fieldset className="flex flex-col gap-1">
              <legend className="mb-1 text-muted">Tipos que cuentan como staff (no suman al tramo de su superior):</legend>
              <div className="flex flex-wrap gap-x-4 gap-y-1">
                {tipos.map((t) => <label key={t.clave} className="flex items-center gap-1"><input type="checkbox" name="tipos_staff" value={t.clave} defaultChecked={cfg.tipos_staff.includes(t.clave)} /> {t.nombre}</label>)}
              </div>
            </fieldset>
            <button className="btn self-start">Guardar criterios</button>
          </form>
        </details>
      )}
    </>
  );
}
