import Link from "next/link";
import { Modal } from "@/components/Modal";
import { Shell } from "@/components/shell/Shell";
import { Chip, Kpi, Seccion } from "@/components/ui";
import { requerirSocio, ROLES_CLIENTE, ROLES_FIRMA } from "@/lib/sesion";
import { catalogos, directorio, haceCuanto } from "@/lib/usuarios";
import { crearUsuarioCliente, crearUsuarioEquipo } from "./actions";
import { CampoContrasena, CamposCliente } from "./Campos";
import { Aviso } from "@/components/Aviso";

export default async function Usuarios({ searchParams }: PageProps<"/usuarios">) {
  await requerirSocio();
  const sp = await searchParams;
  const vista = sp.vista === "clientes" ? "clientes" : "equipo";
  const [todos, { clientes, proyectos }] = await Promise.all([directorio(), catalogos()]);
  const equipo = todos.filter((u) => u.tipo === "equipo");
  const cuentasCliente = todos.filter((u) => u.tipo === "cliente");
  const nunca = todos.filter((u) => u.activo && !u.ultimoAcceso).length;

  return (
    <>
      <Shell>
      <div className="flex w-full max-w-7xl flex-col gap-6">
        <div>
          <h1 className="font-display text-2xl font-semibold">Usuarios</h1>
          <p className="text-sm text-muted">El equipo entra al admin con correo y contraseña. El cliente entra a su portal con un enlace que le llega al correo.</p>
        </div>
        <Aviso ok={sp.ok} error={sp.error} />

        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Kpi valor={equipo.filter((u) => u.activo).length} etiqueta="Equipo activo" nota={`${equipo.filter((u) => u.rolFirma === "socio_admin" && u.activo).length} socio(s) admin`} />
          <Kpi valor={cuentasCliente.filter((u) => u.activo).length} etiqueta="Cuentas de cliente activas" />
          <Kpi valor={todos.filter((u) => !u.activo).length} etiqueta="Desactivadas" />
          <Kpi valor={nunca} etiqueta="Activas que nunca han entrado" />
        </div>

        <div className="flex gap-1 border-b border-line text-sm" role="tablist">
          {[["equipo", `Equipo UCAB (${equipo.length})`], ["clientes", `Cuentas del cliente (${cuentasCliente.length})`]].map(([k, l]) => (
            <Link key={k} href={k === "equipo" ? "/usuarios" : "/usuarios?vista=clientes"} role="tab" aria-selected={vista === k}
              className={`-mb-px border-b-2 px-3 py-2 ${vista === k ? "border-accent font-semibold text-fg" : "border-transparent text-muted"}`}>{l}</Link>
          ))}
        </div>

        {vista === "equipo" ? (
          <div className="flex flex-col gap-6">
            <Seccion titulo="Equipo UCAB" accion={
              <Modal boton="Nuevo usuario del equipo" titulo="Nuevo usuario del equipo">
              <form action={crearUsuarioEquipo} className="flex flex-col gap-3">
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="nombre" className="text-sm font-medium">Nombre completo</label>
                  <input id="nombre" name="nombre" required className="input" autoComplete="off" />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="correo" className="text-sm font-medium">Correo</label>
                  <input id="correo" name="correo" type="email" required className="input" autoComplete="off" />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="rol" className="text-sm font-medium">Rol en la firma</label>
                  <select id="rol" name="rol" required className="input" defaultValue="consultor">
                    {Object.entries(ROLES_FIRMA).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                  </select>
                  <span className="text-xs text-muted">El socio ve todos los proyectos. PM, consultor y coordinación ven solo los asignados; coordinación no ve transcripciones ni minutas.</span>
                </div>
                {proyectos.length > 0 && (
                  <fieldset className="flex flex-col gap-1.5">
                    <legend className="mb-1 text-sm font-medium">Proyectos</legend>
                    {proyectos.map((p) => (
                      <label key={p.id} className="flex items-center gap-2 text-sm">
                        <input type="checkbox" name="proyectos" value={p.id} />
                        <span className="font-mono text-xs text-accent">{p.codigo}</span> {p.nombre}
                      </label>
                    ))}
                  </fieldset>
                )}
                <CampoContrasena />
                <button className="btn mt-1" type="submit">Crear usuario</button>
              </form>
              </Modal>
            }>
              <div className="card overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-left text-xs uppercase text-muted">
                    <tr className="border-b border-line">
                      <th className="px-4 py-2.5 font-medium">Persona</th>
                      <th className="px-4 py-2.5 font-medium">Rol</th>
                      <th className="px-4 py-2.5 font-medium">Proyectos</th>
                      <th className="px-4 py-2.5 font-medium">Último acceso</th>
                      <th className="px-4 py-2.5 font-medium">Estado</th>
                    </tr>
                  </thead>
                  <tbody>
                    {equipo.map((u) => (
                      <tr key={u.id} className="border-b border-line last:border-0 hover:bg-surface-2">
                        <td className="px-4 py-3">
                          <Link href={`/usuarios/${u.id}`} className="font-medium hover:text-accent">{u.nombre}</Link>
                          <div className="text-xs text-muted">{u.correo}</div>
                        </td>
                        <td className="px-4 py-3">{u.rolFirma ? <Chip tono={u.rolFirma === "socio_admin" ? "acc" : "info"}>{ROLES_FIRMA[u.rolFirma]}</Chip> : "—"}</td>
                        <td className="px-4 py-3">
                          {u.rolFirma === "socio_admin" ? <span className="text-xs text-muted">Todos</span> : (
                            <div className="flex flex-wrap gap-1">
                              {u.proyectosEquipo.length ? u.proyectosEquipo.map((p) => <span key={p.proyecto_id} className="font-mono text-xs text-accent">{p.codigo}</span>) : <span className="text-xs text-warn">Sin proyectos</span>}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs text-muted tabular">{haceCuanto(u.ultimoAcceso)}</td>
                        <td className="px-4 py-3"><Chip tono={u.activo ? "ok" : "bad"}>{u.activo ? "Activa" : "Desactivada"}</Chip></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Seccion>

          </div>
        ) : (
          <div className="flex flex-col gap-6">
            <Seccion titulo="Cuentas del cliente" accion={
              <Modal boton="Nueva cuenta de cliente" titulo="Nueva cuenta de cliente">
              <form action={crearUsuarioCliente} className="flex flex-col gap-3">
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="c-nombre" className="text-sm font-medium">Nombre completo</label>
                  <input id="c-nombre" name="nombre" required className="input" autoComplete="off" />
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="c-correo" className="text-sm font-medium">Correo corporativo</label>
                    <input id="c-correo" name="correo" type="email" required className="input" autoComplete="off" />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="c-cargo" className="text-sm font-medium">Cargo</label>
                    <input id="c-cargo" name="cargo" className="input" placeholder="VP de …" autoComplete="off" />
                  </div>
                </div>
                <CamposCliente clientes={clientes} proyectos={proyectos} roles={ROLES_CLIENTE} />
                <p className="text-xs text-muted">Sin contraseña: entra en /portal/entrar con el enlace que le llega a este correo. Solo ve lo que su rol permite y nunca transcripciones, minutas ni material interno.</p>
                <button className="btn mt-1" type="submit">Crear cuenta de cliente</button>
              </form>
              </Modal>
            }>
              {cuentasCliente.length === 0 ? (
                <div className="card p-6 text-sm text-muted">Todavía no hay cuentas de cliente. Crea la de la enlace del proyecto para que pueda entrar al portal.</div>
              ) : (
                <div className="card overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="text-left text-xs uppercase text-muted">
                      <tr className="border-b border-line">
                        <th className="px-4 py-2.5 font-medium">Persona</th>
                        <th className="px-4 py-2.5 font-medium">Cliente</th>
                        <th className="px-4 py-2.5 font-medium">Proyectos y roles</th>
                        <th className="px-4 py-2.5 font-medium">Último acceso</th>
                        <th className="px-4 py-2.5 font-medium">Estado</th>
                      </tr>
                    </thead>
                    <tbody>
                      {cuentasCliente.map((u) => (
                        <tr key={u.id} className="border-b border-line last:border-0 hover:bg-surface-2">
                          <td className="px-4 py-3">
                            <Link href={`/usuarios/${u.id}`} className="font-medium hover:text-accent">{u.nombre}</Link>
                            <div className="text-xs text-muted">{u.correo}</div>
                          </td>
                          <td className="px-4 py-3">{u.cliente?.nombre}<div className="text-xs text-muted">{u.cargo}</div></td>
                          <td className="px-4 py-3">
                            <div className="flex flex-col gap-1">
                              {u.proyectosCliente.filter((p) => p.activo).map((p) => (
                                <span key={p.proyecto_id} className="text-xs"><span className="font-mono text-accent">{p.codigo}</span> {p.roles.map((r) => ROLES_CLIENTE[r]?.label ?? r).join(" · ")}</span>
                              ))}
                              {!u.proyectosCliente.some((p) => p.activo) && <span className="text-xs text-warn">Sin proyectos</span>}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-xs text-muted tabular">{haceCuanto(u.ultimoAcceso)}</td>
                          <td className="px-4 py-3"><Chip tono={u.activo ? "ok" : "bad"}>{u.activo ? "Activa" : "Desactivada"}</Chip></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Seccion>

          </div>
        )}
      </div></Shell>
    </>
  );
}
