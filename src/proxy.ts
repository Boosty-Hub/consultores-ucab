import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

const PUBLICAS = ["/entrar", "/portal/entrar", "/auth"];

/**
 * Refresca la sesión en cada petición y manda a la puerta correcta a quien no la tiene:
 * /portal/* → /portal/entrar (enlace al correo); el resto → /entrar (admin, contraseña).
 * La separación equipo/cliente la hacen requerirEquipo/requerirCliente y, por debajo, la RLS.
 */
export async function proxy(request: NextRequest) {
  const ruta = request.nextUrl.pathname;
  if (ruta === "/guion-entrevistas" || ruta === "/guion-entrevistas.html") {
    return NextResponse.next({ request });
  }
  let response = NextResponse.next({ request });
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (list) => {
          list.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    },
  );
  const { data } = await supabase.auth.getUser();
  if (!data.user && !PUBLICAS.some((p) => ruta.startsWith(p))) {
    const url = request.nextUrl.clone();
    url.pathname = ruta.startsWith("/portal") ? "/portal/entrar" : "/entrar";
    url.search = "";
    return NextResponse.redirect(url);
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|guion-entrevistas(?:\\.html)?/?$|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
