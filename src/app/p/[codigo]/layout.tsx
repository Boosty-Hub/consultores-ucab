import Link from "next/link";
import { Encabezado } from "@/components/Encabezado";
import { proyectoPorCodigo, rolEnProyecto } from "@/lib/datos";
import { Pestanas } from "./Pestanas";
import { requerirEquipo } from "@/lib/sesion";

export default async function LayoutProyecto({ children, params }: LayoutProps<"/p/[codigo]">) {
  await requerirEquipo();
  const { codigo } = await params;
  const p = await proyectoPorCodigo(codigo);
  const rol = await rolEnProyecto(p.id);
  return (
    <>
      <Encabezado />
      <div className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 pt-5">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <Link href="/proyectos" className="text-xs text-muted">Proyectos /</Link>
            <span className="font-mono text-xs text-accent">{p.codigo}</span>
            <h1 className="font-display text-xl font-semibold">{p.cliente?.nombre}</h1>
            <span className="text-sm text-muted">{p.nombre}</span>
          </div>
          <Pestanas codigo={p.codigo} rol={rol} />
        </div>
      </div>
      <main className="mx-auto flex w-full max-w-7xl flex-col gap-8 px-4 py-6">{children}</main>
    </>
  );
}
