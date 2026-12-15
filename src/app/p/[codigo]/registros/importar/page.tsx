import Link from "next/link";
import { notFound } from "next/navigation";
import { supa } from "@/lib/supabase/server";
import { proyectoPorCodigo, rolEnProyecto } from "@/lib/datos";
import { ENTIDADES, ES_ENTIDAD } from "@/lib/registros-campos";
import { ImportadorRegistros, type FuenteInicialR } from "../ImportadorRegistros";

export default async function ImportarRegistros({ params, searchParams }: PageProps<"/p/[codigo]/registros/importar">) {
  const { codigo } = await params;
  const sp = await searchParams;
  const entidad = typeof sp.entidad === "string" && ES_ENTIDAD(sp.entidad) ? sp.entidad : null;
  if (!entidad) notFound();
  const def = ENTIDADES[entidad];
  const p = await proyectoPorCodigo(codigo);
  const rol = await rolEnProyecto(p.id);
  const s = await supa();
  const [{ data: docs }, { data: fs }] = await Promise.all([
    s.schema("evidencia").from("documento").select("id, titulo, nombre_archivo").eq("proyecto_id", p.id).order("titulo"),
    typeof sp.fuente === "string" ? s.schema("gestion").from("fuente").select("id, nombre, origen, documento_id, config, parametros").eq("proyecto_id", p.id).eq("id", sp.fuente) : Promise.resolve({ data: [] }),
  ]);
  const documentos = docs ?? [];
  const tablas = documentos.filter((d) => /\.(xlsx|xlsm|xls|csv)$/i.test(d.nombre_archivo));
  const inicial = ((fs ?? [])[0] ?? null) as FuenteInicialR | null;

  return (
    <>
      <div className="flex flex-col gap-1">
        <Link href={`/p/${p.codigo}/${def.ruta}`} className="text-xs text-muted hover:text-fg">← {def.nombre}</Link>
        <h2 className="font-display text-lg font-semibold">Importar {def.nombre.toLowerCase()}</h2>
        <p className="max-w-3xl text-sm text-muted">
          De una tabla, marca qué columna es qué (el mapeo se puede guardar como plantilla); de un documento que no es tabla (un PDF, una presentación), pega la lista.
          Las unidades se cruzan con el catálogo y los procesos con el mapa que manda; lo que no se reconozca pasa a la bandeja de Unidades. Cada lectura queda como una fuente aparte.
        </p>
      </div>
      {rol === "coordinacion"
        ? <div className="card p-5 text-sm text-muted">Tu rol puede ver estos datos, pero no importarlos.</div>
        : <ImportadorRegistros key={inicial?.id ?? entidad} proyectoId={p.id} codigo={p.codigo} entidad={entidad} tablas={tablas} documentos={documentos} inicial={inicial} />}
    </>
  );
}
