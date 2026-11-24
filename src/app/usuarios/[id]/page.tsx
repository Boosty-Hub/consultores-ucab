import Link from "next/link";
import { notFound } from "next/navigation";
import { Encabezado } from "@/components/Encabezado";
import { Chip, Seccion } from "@/components/ui";
import { supaAdmin } from "@/lib/supabase/server";
import { requerirSocio, ROLES_CLIENTE, ROLES_FIRMA } from "@/lib/sesion";
import { catalogos, directorio, fechaHora } from "@/lib/usuarios";
import { actualizarDatos, asignarContrasena, asignarProyectoEquipo, cambiarEstado, guardarRolesCliente, quitarProyectoEquipo } from "../actions";
import { CampoContrasena } from "../Campos";
import { Aviso } from "@/components/Aviso";

const ACCIONES: Record<string, string> = {
  acceso_admin: "Entró al admin",
  crear_usuario: "Cuenta creada",
  editar_usuario: "Datos editados",
  desactivar_usuario: "Cuenta desactivada",
  reactivar_usuario: "Cuenta reactivada",
  asignar_contrasena: "Contraseña asignada",
  asignar_proyecto: "Proyecto asignado",
  quitar_proyecto: "Proyecto retirado",
  roles_cliente: "Roles del cliente cambiados",
  subir_documento: "Subió un documento",
  descargar_documento: "Descargó un documento",
};

export default async function DetalleUsuario({ params, searchParams }: PageProps<"/usuarios/[id]">) {
  const yo = await requerirSocio();
  const { id } = await params;
  const sp = await searchParams;
  const [todos, { proyectos }] = await Promise.all([directorio(), catalogos()]);
  const u = todos.find((x) => x.id === id);
  if (!u) notFound();
  const soyYo = u.id === yo.id;
  const { data: eventos } = await supaAdmin().schema("auditoria").from("evento")
    .select("id, en, actor, accion, objeto_id, proyecto_id").or(`actor.eq.${id},objeto_id.eq.${id}`).order("en", { ascending: false }).limit(25);
  const codigoDe = new Map(proyectos.map((p) => [p.id, p.codigo]));
  const nombreDe = new Map(todos.map((x) => [x.id, x.nombre]));

  return (
    <>
      <Encabezado />
      <main className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-8">
        <div className="flex flex-col gap-2">
          <Link href={u.tipo === "cliente" ? "/usuarios?vista=clientes" : "/usuarios"} className="text-xs text-muted">Usuarios /</Link>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-display text-2xl font-semibold">{u.nombre}</h1>
            <Chip tono={u.tipo === "equipo" ? "info" : "acc"}>{u.tipo === "equipo" ? "Equipo UCAB" : `Cliente · ${u.cliente?.nombre ?? ""}`}</Chip>
            <Chip tono={u.activo ? "ok" : "bad"}>{u.activo ? "Activa" : "Desactivada"}</Chip>
            {soyYo && <Chip>Tu cuenta</Chip>}
          </div>
          <p className="text-sm text-muted">
            {u.correo} · Último acceso: {fechaHora(u.ultimoAcceso)} · Creada: {fechaHora(u.creado_en)}
          </p>
        </div>
        <Aviso ok={sp.ok} error={sp.error} />

        <div className="grid gap-6 md:grid-cols-2">
          <Seccion titulo="Datos">
            <form action={actualizarDatos} className="card flex flex-col gap-3 p-5">
              <input type="hidden" name="id" value={u.id} />
              <div className="flex flex-col gap-1.5">
                <label htmlFor="nombre" className="text-sm font-medium">Nombre completo</label>
                <input id="nombre" name="nombre" defaultValue={u.nombre} required className="input" />
              </div>
              <div className="flex flex-col gap-1.5">
                <span className="text-sm font-medium">Correo</span>
                <span className="text-sm text-muted">{u.correo} <span className="text-xs">(no editable: para cambiarlo, crea la cuenta nueva y desactiva esta)</span></span>
              </div>
              {u.tipo === "equipo" ? (
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="rol" className="text-sm font-medium">Rol en la firma</label>
                  <select id="rol" name="rol" defaultValue={u.rolFirma ?? "consultor"} className="input" disabled={soyYo}>
                    {Object.entries(ROLES_FIRMA).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                  </select>
                  {soyYo && <input type="hidden" name="rol" value={u.rolFirma ?? ""} />}
                </div>
              ) : (
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="cargo" className="text-sm font-medium">Cargo</label>
                  <input id="cargo" name="cargo" defaultValue={u.cargo ?? ""} className="input" />
                </div>
              )}
              <button className="btn self-start" type="submit">Guardar</button>
            </form>
          </Seccion>

          <div className="flex flex-col gap-6">
            {u.tipo === "equipo" && (
              <Seccion titulo="Contraseña">
                <form action={asignarContrasena} className="card flex flex-col gap-3 p-5">
                  <input type="hidden" name="id" value={u.id} />
                  <p className="text-xs text-muted">Asigna una contraseña nueva si la persona la olvidó. {soyYo ? "Para la tuya, mejor usa «Mi cuenta» (pide la actual)." : "Compártela por un canal privado."}</p>
                  <CampoContrasena etiqueta="Contraseña nueva" />
                  <button className="btn self-start" type="submit">Asignar contraseña</button>
                </form>
              </Seccion>
            )}
            {u.tipo === "cliente" && (
              <Seccion titulo="Acceso">
                <div className="card p-5 text-sm text-muted">
                  Entra en <span className="font-mono text-fg">/portal/entrar</span> con el enlace que le llega a <span className="text-fg">{u.correo}</span>. No tiene contraseña.
                </div>
              </Seccion>
            )}
            <Seccion titulo="Estado">
              <form action={cambiarEstado} className="card flex flex-col gap-3 p-5">
                <input type="hidden" name="id" value={u.id} />
                <input type="hidden" name="activo" value={u.activo ? "0" : "1"} />
                <p className="text-sm text-muted">
                  {u.activo
                    ? "Desactivar corta el acceso de inmediato: no puede entrar ni ver datos. Su historial y lo que subió se conservan."
                    : "La cuenta está desactivada. Reactivarla devuelve el acceso con los mismos roles."}
                </p>
                {soyYo ? <p className="text-xs text-muted">No puedes desactivar tu propia cuenta.</p> : (
                  <button className={u.activo ? "btn-ghost self-start text-bad" : "btn self-start"} type="submit">{u.activo ? "Desactivar cuenta" : "Reactivar cuenta"}</button>
                )}
              </form>
            </Seccion>
          </div>
        </div>

        {u.tipo === "equipo" && u.rolFirma !== "socio_admin" && (
          <Seccion titulo="Proyectos asignados">
            <div className="card overflow-x-auto">
              <table className="w-full text-sm">
                <tbody>
                  {u.proyectosEquipo.map((p) => (
                    <tr key={p.proyecto_id} className="border-b border-line last:border-0">
                      <td className="px-4 py-3 font-mono text-xs text-accent">{p.codigo}</td>
                      <td className="px-4 py-3">{proyectos.find((x) => x.id === p.proyecto_id)?.nombre}</td>
                      <td className="px-4 py-3">
                        <form action={asignarProyectoEquipo} className="flex items-center gap-2">
                          <input type="hidden" name="id" value={u.id} />
                          <input type="hidden" name="proyecto_id" value={p.proyecto_id} />
                          <select name="rol" defaultValue={p.rol} className="input w-40" aria-label={`Rol en ${p.codigo}`}>
                            <option value="pm">PM</option>
                            <option value="consultor">Consultor</option>
                            <option value="coordinacion">Coordinación</option>
                          </select>
                          <button className="btn-ghost" type="submit">Cambiar</button>
                        </form>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <form action={quitarProyectoEquipo}>
                          <input type="hidden" name="id" value={u.id} />
                          <input type="hidden" name="proyecto_id" value={p.proyecto_id} />
                          <button className="text-sm text-bad" type="submit">Quitar</button>
                        </form>
                      </td>
                    </tr>
                  ))}
                  {!u.proyectosEquipo.length && <tr><td className="px-4 py-4 text-sm text-muted">Sin proyectos asignados: no verá ningún proyecto hasta que le asignes uno.</td></tr>}
                </tbody>
              </table>
              {proyectos.some((p) => !u.proyectosEquipo.some((x) => x.proyecto_id === p.id)) && (
                <form action={asignarProyectoEquipo} className="flex flex-wrap items-center gap-2 border-t border-line p-4">
                  <input type="hidden" name="id" value={u.id} />
                  <select name="proyecto_id" required className="input w-auto min-w-56" aria-label="Proyecto">
                    {proyectos.filter((p) => !u.proyectosEquipo.some((x) => x.proyecto_id === p.id)).map((p) => (
                      <option key={p.id} value={p.id}>{p.codigo} · {p.nombre}</option>
                    ))}
                  </select>
                  <select name="rol" defaultValue={u.rolFirma === "pm" || u.rolFirma === "coordinacion" ? u.rolFirma : "consultor"} className="input w-40" aria-label="Rol">
                    <option value="pm">PM</option>
                    <option value="consultor">Consultor</option>
                    <option value="coordinacion">Coordinación</option>
                  </select>
                  <button className="btn" type="submit">Asignar proyecto</button>
                </form>
              )}
            </div>
          </Seccion>
        )}

        {u.tipo === "cliente" && u.usuarioClienteId && (
          <Seccion titulo="Proyectos y roles en el portal">
            <div className="flex flex-col gap-3">
              {proyectos.filter((p) => p.cliente_id === u.cliente?.id).map((p) => {
                const actual = u.proyectosCliente.find((x) => x.proyecto_id === p.id && x.activo);
                return (
                  <form key={p.id} action={guardarRolesCliente} className="card flex flex-col gap-3 p-4">
                    <input type="hidden" name="id" value={u.id} />
                    <input type="hidden" name="usuario_cliente_id" value={u.usuarioClienteId!} />
                    <input type="hidden" name="proyecto_id" value={p.id} />
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs text-accent">{p.codigo}</span>
                      <span className="font-medium">{p.nombre}</span>
                      {!actual && <Chip>Sin acceso</Chip>}
                    </div>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {Object.entries(ROLES_CLIENTE).map(([k, r]) => (
                        <label key={k} className="flex items-start gap-2 rounded-lg border border-line p-2.5 text-sm">
                          <input type="checkbox" name="roles" value={k} defaultChecked={actual?.roles.includes(k)} className="mt-0.5" />
                          <span><span className="font-medium">{r.label}</span><span className="block text-xs text-muted">{r.nota}</span></span>
                        </label>
                      ))}
                    </div>
                    <p className="text-xs text-muted">Desmarca todos los roles para retirarle el acceso a este proyecto.</p>
                    <button className="btn self-start" type="submit">Guardar roles</button>
                  </form>
                );
              })}
            </div>
          </Seccion>
        )}

        <Seccion titulo="Actividad reciente">
          <div className="card overflow-x-auto">
            <table className="w-full text-sm">
              <tbody>
                {(eventos ?? []).map((e) => (
                  <tr key={e.id} className="border-b border-line last:border-0">
                    <td className="whitespace-nowrap px-4 py-2.5 text-xs text-muted tabular">{fechaHora(e.en)}</td>
                    <td className="px-4 py-2.5">{ACCIONES[e.accion] ?? e.accion}</td>
                    <td className="px-4 py-2.5 font-mono text-xs text-accent">{e.proyecto_id ? codigoDe.get(e.proyecto_id) ?? "" : ""}</td>
                    <td className="px-4 py-2.5 text-xs text-muted">{e.actor && e.actor !== id ? `por ${nombreDe.get(e.actor) ?? "—"}` : ""}</td>
                  </tr>
                ))}
                {!eventos?.length && <tr><td className="px-4 py-4 text-sm text-muted">Sin actividad registrada.</td></tr>}
              </tbody>
            </table>
          </div>
        </Seccion>
      </main>
    </>
  );
}
