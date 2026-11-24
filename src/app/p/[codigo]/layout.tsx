import { Shell } from "@/components/shell/Shell";
import { proyectoPorCodigo, rolEnProyecto } from "@/lib/datos";
import { requerirEquipo } from "@/lib/sesion";

export default async function LayoutProyecto({ children, params }: LayoutProps<"/p/[codigo]">) {
  await requerirEquipo();
  const { codigo } = await params;
  const p = await proyectoPorCodigo(codigo);
  const rol = await rolEnProyecto(p.id);
  return <Shell proyecto={{ p, rol }}>{children}</Shell>;
}
