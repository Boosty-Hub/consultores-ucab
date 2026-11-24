import Link from "next/link";
import { pedirEnlace } from "./actions";

export default async function EntrarPortal({ searchParams }: PageProps<"/portal/entrar">) {
  const sp = await searchParams;
  const enviado = sp.enviado === "1";
  const error = typeof sp.error === "string" ? sp.error : null;
  return (
    <main className="flex flex-1 items-center justify-center px-4 py-16">
      <div className="card w-full max-w-sm p-7 flex flex-col gap-5">
        <div className="flex flex-col gap-1">
          <span className="text-xs font-mono text-accent">CONSULTORES UCAB · PORTAL DEL CLIENTE</span>
          <h1 className="font-display text-2xl font-semibold">Entrar al portal</h1>
          <p className="text-sm text-muted">Te enviaremos un enlace de acceso a tu correo. Solo funciona con correos invitados al proyecto.</p>
        </div>
        {enviado ? (
          <div className="rounded-lg bg-ok-soft text-ok text-sm p-3" role="status">
            Si el correo tiene acceso, en unos minutos recibirás el enlace. Ábrelo en este mismo navegador y pulsa «Entrar».
          </div>
        ) : (
          <form action={pedirEnlace} className="flex flex-col gap-3">
            <label htmlFor="correo" className="text-sm font-medium">Correo</label>
            <input id="correo" name="correo" type="email" required autoComplete="email" className="input" placeholder="nombre@empresa.com" />
            <button className="btn" type="submit">Enviarme el enlace</button>
          </form>
        )}
        {error && <p className="text-sm text-bad" role="alert">{error}</p>}
        <div className="border-t border-line pt-4 text-sm">
          ¿Eres del equipo consultor? <Link href="/entrar" className="text-accent">Entra al admin</Link>
        </div>
      </div>
    </main>
  );
}
