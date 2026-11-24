import { Encabezado } from "@/components/Encabezado";
import { Seccion } from "@/components/ui";
import { requerirEquipo, ROLES_FIRMA } from "@/lib/sesion";
import { Aviso } from "@/components/Aviso";
import { CampoContrasena } from "../usuarios/Campos";
import { cambiarMiContrasena } from "./actions";

export default async function MiCuenta({ searchParams }: PageProps<"/cuenta">) {
  const yo = await requerirEquipo();
  const sp = await searchParams;
  return (
    <>
      <Encabezado />
      <main className="mx-auto flex w-full max-w-xl flex-col gap-6 px-4 py-8">
        <div>
          <h1 className="font-display text-2xl font-semibold">Mi cuenta</h1>
          <p className="text-sm text-muted">{yo.nombre} · {yo.correo} · {yo.rolFirma ? ROLES_FIRMA[yo.rolFirma] : ""}</p>
        </div>
        <Aviso ok={sp.ok} error={sp.error} />
        <Seccion titulo="Cambiar contraseña">
          <form action={cambiarMiContrasena} className="card flex flex-col gap-3 p-5">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="actual" className="text-sm font-medium">Contraseña actual</label>
              <input id="actual" name="actual" type="password" required autoComplete="current-password" className="input" />
            </div>
            <CampoContrasena etiqueta="Contraseña nueva" />
            <div className="flex flex-col gap-1.5">
              <label htmlFor="repetida" className="text-sm font-medium">Repite la contraseña nueva</label>
              <input id="repetida" name="repetida" type="password" required autoComplete="new-password" className="input" />
            </div>
            <button className="btn self-start" type="submit">Cambiar contraseña</button>
          </form>
        </Seccion>
      </main>
    </>
  );
}
