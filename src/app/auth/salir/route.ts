import { NextResponse, type NextRequest } from "next/server";
import { supa } from "@/lib/supabase/server";

/** Cierra la sesión y devuelve a la puerta que corresponde (admin o portal). Solo POST: un GET no desloguea. */
export async function POST(request: NextRequest) {
  const s = await supa();
  const { data } = await s.auth.getUser();
  let destino = "/entrar";
  if (data.user) {
    const { data: p } = await s.schema("core").from("perfil").select("tipo").eq("id", data.user.id).maybeSingle();
    if (p?.tipo === "cliente") destino = "/portal/entrar";
  }
  await s.auth.signOut();
  return NextResponse.redirect(new URL(destino, request.url), { status: 303 });
}
