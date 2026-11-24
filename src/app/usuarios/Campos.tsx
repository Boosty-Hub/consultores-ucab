"use client";
import { useMemo, useState } from "react";

/** Genera una contraseña fuerte en el navegador (crypto), sin caracteres confusos (0/O, 1/l/I). */
function generar(): string {
  const min = "abcdefghijkmnpqrstuvwxyz", may = "ABCDEFGHJKLMNPQRSTUVWXYZ", num = "23456789", sim = "-_.!";
  const todo = min + may + num;
  const r = new Uint32Array(16);
  crypto.getRandomValues(r);
  const base = [min[r[0] % min.length], may[r[1] % may.length], num[r[2] % num.length], sim[r[3] % sim.length]];
  for (let i = 4; i < 14; i++) base.push(todo[r[i] % todo.length]);
  // mezcla Fisher–Yates con más aleatoriedad
  const m = new Uint32Array(base.length);
  crypto.getRandomValues(m);
  for (let i = base.length - 1; i > 0; i--) {
    const j = m[i] % (i + 1);
    [base[i], base[j]] = [base[j], base[i]];
  }
  return base.join("");
}

export function CampoContrasena({ id = "contrasena", etiqueta = "Contraseña inicial" }: { id?: string; etiqueta?: string }) {
  const [valor, setValor] = useState("");
  const [ver, setVer] = useState(false);
  const [copiado, setCopiado] = useState(false);
  const fuerza = useMemo(() => {
    const ok = [valor.length >= 10, /[a-z]/.test(valor), /[A-Z]/.test(valor), /[0-9]/.test(valor)];
    return ok.filter(Boolean).length;
  }, [valor]);
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">{etiqueta}</label>
      <div className="flex gap-2">
        <input id={id} name="contrasena" type={ver ? "text" : "password"} required minLength={10} autoComplete="new-password"
          className="input font-mono" value={valor} onChange={(e) => { setValor(e.target.value); setCopiado(false); }} />
        <button type="button" className="btn-ghost shrink-0" onClick={() => { setValor(generar()); setVer(true); setCopiado(false); }}>Generar</button>
      </div>
      <div className="flex items-center justify-between gap-2 text-xs text-muted">
        <span className={fuerza === 4 ? "text-ok" : ""}>10+ caracteres con minúscula, mayúscula y número {fuerza === 4 ? "✓" : ""}</span>
        <span className="flex gap-3">
          <button type="button" className="text-accent" onClick={() => setVer((v) => !v)}>{ver ? "Ocultar" : "Ver"}</button>
          {valor && (
            <button type="button" className="text-accent" onClick={async () => { await navigator.clipboard.writeText(valor); setCopiado(true); }}>
              {copiado ? "Copiada" : "Copiar"}
            </button>
          )}
        </span>
      </div>
    </div>
  );
}

type Opcion = { id: string; nombre: string };
type ProyectoOpcion = { id: string; codigo: string; nombre: string; cliente_id: string };

/** Cliente → proyectos de ese cliente. Los roles se marcan para el proyecto elegido. */
export function CamposCliente({ clientes, proyectos, roles }: { clientes: Opcion[]; proyectos: ProyectoOpcion[]; roles: Record<string, { label: string; nota: string }> }) {
  const [cliente, setCliente] = useState(clientes.length === 1 ? clientes[0].id : "");
  const disponibles = proyectos.filter((p) => p.cliente_id === cliente);
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="cliente_id" className="text-sm font-medium">Cliente</label>
          <select id="cliente_id" name="cliente_id" className="input" required value={cliente} onChange={(e) => setCliente(e.target.value)}>
            <option value="">Elige…</option>
            {clientes.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
          </select>
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="proyecto_id" className="text-sm font-medium">Proyecto</label>
          <select id="proyecto_id" name="proyecto_id" className="input" disabled={!cliente}>
            <option value="">{cliente ? (disponibles.length ? "Sin proyecto por ahora" : "Este cliente no tiene proyectos") : "Elige primero el cliente"}</option>
            {disponibles.map((p) => <option key={p.id} value={p.id}>{p.codigo} · {p.nombre}</option>)}
          </select>
        </div>
      </div>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1.5 text-sm font-medium">Roles en el proyecto</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {Object.entries(roles).map(([k, r]) => (
            <label key={k} className="flex items-start gap-2 rounded-lg border border-line p-2.5 text-sm">
              <input type="checkbox" name="roles" value={k} className="mt-0.5" />
              <span><span className="font-medium">{r.label}</span><span className="block text-xs text-muted">{r.nota}</span></span>
            </label>
          ))}
        </div>
      </fieldset>
    </>
  );
}
