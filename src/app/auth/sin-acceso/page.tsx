export default function SinAcceso() {
  return (
    <main className="flex flex-1 items-center justify-center px-4 py-16">
      <div className="card w-full max-w-sm p-7 flex flex-col gap-4">
        <h1 className="font-display text-2xl font-semibold">Cuenta sin acceso</h1>
        <p className="text-sm text-muted">Esta cuenta no está activa en la plataforma. Si crees que es un error, escribe a tu contacto en Consultores UCAB.</p>
        <form action="/auth/salir" method="post">
          <button className="btn" type="submit">Salir</button>
        </form>
      </div>
    </main>
  );
}
