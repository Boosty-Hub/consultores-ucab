import Link from "next/link";
import { entrarConContrasena } from "./actions";

export default async function Entrar({ searchParams }: PageProps<"/entrar">) {
  const sp = await searchParams;
  const error = typeof sp.error === "string" ? sp.error : null;
  return (
    <main className="flex flex-1 items-center justify-center px-4 py-16">
      <div className="card w-full max-w-sm p-7 flex flex-col gap-5">
        <div className="flex flex-col gap-1">
          <span className="text-xs font-mono text-accent">CONSULTORES UCAB</span>
          <h1 className="font-display text-2xl font-semibold">Entrar al admin</h1>
          <p className="text-sm text-muted">Acceso del equipo consultor.</p>
        </div>
        <form action={entrarConContrasena} className="flex flex-col gap-3">
          <label htmlFor="correo" className="text-sm font-medium">Correo</label>
          <input id="correo" name="correo" type="email" required autoComplete="username" className="input" placeholder="nombre@dominio.com" />
          <label htmlFor="contrasena" className="text-sm font-medium">Contraseña</label>
          <input id="contrasena" name="contrasena" type="password" required autoComplete="current-password" className="input" />
          <button className="btn mt-1" type="submit">Entrar</button>
        </form>
        {error && <p className="text-sm text-bad" role="alert">{error}</p>}
        <p className="text-xs text-muted">
          ¿Olvidaste la contraseña? Pídele al socio administrador que te asigne una nueva.
        </p>
        <div className="border-t border-line pt-4 text-sm">
          ¿Eres del equipo del cliente? <Link href="/portal/entrar" className="text-accent">Entra al portal del cliente</Link>
        </div>
      </div>
    </main>
  );
}
