import Link from "next/link";
import { Modal } from "@/components/Modal";
import { Aviso } from "@/components/Aviso";
import { Chip } from "@/components/ui";
import { proyectoPorCodigo, rolEnProyecto } from "@/lib/datos";
import { TIPOS_CATALOGO, catalogosDe } from "@/lib/catalogos";
import { agregarItems, editarItem, eliminarItem } from "./actions";

export default async function Catalogos({ params, searchParams }: PageProps<"/p/[codigo]/catalogos">) {
  const { codigo } = await params;
  const sp = await searchParams;
  const p = await proyectoPorCodigo(codigo);
  const rol = await rolEnProyecto(p.id);
  const esPm = rol === "pm" || rol === "socio_admin";
  const porTipo = await catalogosDe(p.id);
  const tipos = Object.keys(TIPOS_CATALOGO);
  const sel = typeof sp.tipo === "string" && TIPOS_CATALOGO[sp.tipo] ? sp.tipo : tipos[0];
  const base = `/p/${p.codigo}/catalogos`;
  const ruta = `${base}?tipo=${sel}`;
  const items = porTipo[sel] ?? [];
  const t = TIPOS_CATALOGO[sel];

  return (
    <>
      <Aviso ok={sp.ok} error={sp.error} />
      <div className="flex flex-col gap-1">
        <h2 className="font-display text-lg font-semibold">Catálogos del proyecto</h2>
        <p className="max-w-3xl text-sm text-muted">
          Cada proyecto define sus propias listas: tipos de unidad, niveles de cargo, bandas de procesos, criterios de diseño, secciones del informe…
          Los módulos las usan sin tocar código. Para empezar con las de otro proyecto, usa «Copiar de otro proyecto» en la <Link href={`/p/${p.codigo}/ficha`} className="text-accent">ficha</Link>.
        </p>
      </div>
      <div className="grid gap-5 lg:grid-cols-[260px_minmax(0,1fr)]">
        <nav className="card flex flex-col p-2 text-sm" aria-label="Tipos de catálogo">
          {tipos.map((k) => {
            const n = (porTipo[k] ?? []).filter((i) => i.activo).length;
            return (
              <Link key={k} href={`${base}?tipo=${k}`} className={`flex items-center justify-between gap-2 rounded-md px-3 py-2 ${k === sel ? "bg-accent-soft font-medium text-accent" : "hover:bg-surface-2"}`}>
                <span>{TIPOS_CATALOGO[k].label}</span>
                <span className="font-mono text-xs text-muted">{n || "—"}</span>
              </Link>
            );
          })}
        </nav>

        <section className="flex min-w-0 flex-col gap-4">
          <div className="card flex flex-col gap-1 p-5">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-display font-semibold">{t.label}</h3>
              <Chip tono="acc">{t.modulo}</Chip>
              <span className="flex-1" />
              {esPm && (
                <Modal boton="Agregar elementos" titulo={`Agregar a ${t.label.toLowerCase()}`}>
            <form action={agregarItems} className="flex flex-col gap-2">
              <input type="hidden" name="ruta" value={ruta} />
              <input type="hidden" name="proyecto_id" value={p.id} />
              <input type="hidden" name="tipo" value={sel} />
              <label htmlFor="items" className="text-sm font-medium">Agregar a {t.label.toLowerCase()}</label>
              <p className="text-xs text-muted">Uno por línea. Puedes añadir una descripción después de dos puntos: «Eficiencia: hacer más con los mismos recursos».</p>
              <textarea id="items" name="items" rows={10} required className="input" placeholder={t.ejemplo.split(", ").join("\n")} />
              <button className="btn self-start">Agregar</button>
            </form>
                </Modal>
              )}
            </div>
            <p className="text-sm text-muted">{t.nota}</p>
          </div>

          {items.length ? (
            <div className="card divide-y divide-line">
              {items.map((it) => (
                <div key={it.id} className="flex flex-col gap-2 p-4">
                  {esPm ? (
                    <form action={editarItem} className="grid items-start gap-2 sm:grid-cols-[64px_minmax(0,1fr)_minmax(0,1.4fr)_auto]">
                      <input type="hidden" name="ruta" value={ruta} />
                      <input type="hidden" name="id" value={it.id} />
                      <input name="orden" type="number" defaultValue={it.orden} className="input font-mono" aria-label="Orden" />
                      <input name="nombre" defaultValue={it.nombre} required maxLength={160} className="input" aria-label="Nombre" />
                      <input name="descripcion" defaultValue={it.descripcion ?? ""} maxLength={1000} className="input" placeholder="Descripción (opcional)" aria-label="Descripción" />
                      <div className="flex items-center gap-2">
                        <label className="flex items-center gap-1.5 text-sm"><input type="checkbox" name="activo" defaultChecked={it.activo} /> Activo</label>
                        <button className="btn-ghost py-1">Guardar</button>
                      </div>
                    </form>
                  ) : (
                    <div className="flex flex-wrap items-baseline gap-2">
                      <span className="font-medium">{it.nombre}</span>
                      {it.descripcion && <span className="text-sm text-muted">{it.descripcion}</span>}
                      {!it.activo && <Chip>inactivo</Chip>}
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-2 text-xs text-muted">
                    <span className="font-mono">{it.clave}</span>
                    {esPm && (
                      <form action={eliminarItem}>
                        <input type="hidden" name="ruta" value={ruta} />
                        <input type="hidden" name="id" value={it.id} />
                        <button className="text-bad hover:underline">Eliminar</button>
                      </form>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="card p-5 text-sm text-muted">Este catálogo está vacío en el proyecto. Ejemplo: {t.ejemplo}.</div>
          )}

        </section>
      </div>
    </>
  );
}
