import Link from "next/link";
import { confirmarAcceso } from "./actions";

/**
 * El enlace del correo trae token_hash. El token NO se consume al abrir la página (los filtros de correo
 * corporativo abren los enlaces para analizarlos); se consume solo al pulsar «Entrar» (POST).
 */
export default async function Confirmar({ searchParams }: PageProps<"/auth/confirmar">) {
  const sp = await searchParams;
  const token = typeof sp.token_hash === "string" ? sp.token_hash : "";
  const tipo = typeof sp.type === "string" ? sp.type : "email";
  const codigo = typeof sp.code === "string" ? sp.code : "";
  const error = typeof sp.error === "string" ? sp.error : null;
  return (
    <main className="flex flex-1 items-center justify-center px-4 py-16">
      <div className="card w-full max-w-sm p-7 flex flex-col gap-5">
        <h1 className="font-display text-2xl font-semibold">Confirmar acceso</h1>
        {token ? (
          <form action={confirmarAcceso} className="flex flex-col gap-3">
            <input type="hidden" name="token_hash" value={token} />
            <input type="hidden" name="type" value={tipo} />
            <p className="text-sm text-muted">Pulsa para entrar a la plataforma.</p>
            <button className="btn" type="submit">Entrar</button>
          </form>
        ) : codigo ? (
          // Plantilla por defecto de Supabase (antes de configurar SMTP propio): llega ?code= (PKCE).
          <form action={confirmarAcceso} className="flex flex-col gap-3">
            <input type="hidden" name="code" value={codigo} />
            <p className="text-sm text-muted">Pulsa para entrar a la plataforma.</p>
            <button className="btn" type="submit">Entrar</button>
          </form>
        ) : (
          <p className="text-sm text-muted">El enlace está incompleto. Pide uno nuevo desde la pantalla de acceso.</p>
        )}
        {error && <p className="text-sm text-bad">{error}</p>}
        <Link href="/portal/entrar" className="text-sm text-accent">Pedir otro enlace</Link>
      </div>
    </main>
  );
}
