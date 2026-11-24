# Consultores UCAB · Plataforma de proyectos

Plataforma para gestionar proyectos de consultoría organizacional de Consultores UCAB: levantamiento (entrevistas y documentos), diagnóstico (hallazgos con cita), estructuras, procesos, cargos y entregables, con un portal para el cliente.

- **Admin** (equipo UCAB): correo y contraseña en `/entrar`.
- **Portal del cliente**: enlace al correo en `/portal/entrar`, solo para cuentas invitadas.

## Stack

Next.js 16 (App Router, `proxy.ts`) · Supabase (Postgres 17, Auth, Storage, Edge Functions, RLS) · Claude API (minutas) · Tailwind v4.

## Puesta en marcha

```bash
cp .env.example .env.local   # completa los valores
npm install
npm run dev                  # http://localhost:3000
```

Las migraciones están en `supabase/migrations/` y se aplican en orden (S0 base, S1 usuarios y evidencia). La Edge Function `minuta` se despliega con:

```bash
npx supabase@2 functions deploy minuta --project-ref <ref> --use-api
npx supabase@2 secrets set ANTHROPIC_API_KEY=... --project-ref <ref>
```

## Seguridad

- Toda lectura y escritura pasa por la RLS de Postgres; el `service_role` solo se usa en el servidor, tras verificar el rol (módulo de usuarios, portal).
- El cliente nunca ve tablas de `evidencia` (transcripciones, minutas, hallazgos): solo lo que expone el esquema `portal`.
- Las transcripciones se anonimizan al cargar; los nombres de hablante de Fireflies se descartan.
- `.env.local` y `.prueba/` no se suben al repositorio.

## Documentación

`docs/`: plan de la plataforma y especificaciones (datos, portal, entrevistas con IA, metodología). Contiene información de clientes: el repositorio es privado.
