import Link from "next/link";
import { supa } from "@/lib/supabase/server";
import { proyectoPorCodigo, rolEnProyecto } from "@/lib/datos";
import { ImportadorProcesos, type FuenteInicial } from "./ImportadorProcesos";

export default async function ImportarProcesos({ params, searchParams }: PageProps<"/p/[codigo]/procesos/importar">) {
  const { codigo } = await params;
  const sp = await searchParams;
  const p = await proyectoPorCodigo(codigo);
  const rol = await rolEnProyecto(p.id);
  const s = await supa();
  const [{ data: docs }, { data: fs }] = await Promise.all([
    s.schema("evidencia").from("documento").select("id, titulo, nombre_archivo").eq("proyecto_id", p.id).order("titulo"),
    s.schema("procesos").from("fuente").select("id, nombre, origen, documento_id, manda, config").eq("proyecto_id", p.id),
  ]);
  const documentos = docs ?? [];
  const tablas = documentos.filter((d) => /\.(xlsx|xlsm|xls|csv)$/i.test(d.nombre_archivo));
  const inicial = (typeof sp.fuente === "string" ? (fs ?? []).find((f) => f.id === sp.fuente) ?? null : null) as FuenteInicial | null;

  return (
    <>
      <div className="flex flex-col gap-1">
        <Link href={`/p/${p.codigo}/procesos`} className="text-xs text-muted hover:text-fg">← Procesos</Link>
        <h2 className="font-display text-lg font-semibold">Importar fuente de procesos</h2>
        <p className="max-w-3xl text-sm text-muted">
          Una fuente es una lectura de procesos: el inventario en Excel, el mapa de procesos, un manual… Cada una se guarda por separado y se compara con la que manda.
          De una tabla, marca qué columna es macroproceso, proceso, subproceso, tipo y dueño; de un documento que no es tabla (un mapa en PDF), pega la lista.
          Los dueños se cruzan con el catálogo de unidades; los que no reconozca pasan a la bandeja de Unidades.
        </p>
      </div>
      {rol === "coordinacion"
        ? <div className="card p-5 text-sm text-muted">Tu rol puede ver los procesos, pero no importarlos.</div>
        : <ImportadorProcesos key={inicial?.id ?? "nuevo"} proyectoId={p.id} codigo={p.codigo} tablas={tablas} documentos={documentos} inicial={inicial} hayManda={(fs ?? []).some((f) => f.manda)} />}
    </>
  );
}
