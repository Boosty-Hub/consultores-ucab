@AGENTS.md

# Consultores UCAB · plataforma de proyectos

Antes de trabajar, lee `docs/ESTADO.md` (dónde quedamos, decisiones D1–D14, bloqueos, datos de prueba) y el plan `docs/plan-plataforma.html` con las especificaciones `docs/spec-*.md`.

## Reglas del proyecto

- **Genérico**: nada de lógica específica de un cliente en el código. Lo propio de cada proyecto vive en `core.proyecto.config` (dimensiones, atribución de citas, pausas, bloques) o en sus tablas.
- **La RLS manda**: toda lectura y escritura va con la sesión del usuario (`supa()`). `supaAdmin()` (service role) solo tras `requerirSocio()` o para Auth. El cliente nunca toca tablas de `evidencia`: solo funciones del esquema `portal` (`security definer`, con verificación de rol).
- **Nombres de personas**: las entrevistas se identifican por código (`CCC-E03`) y los hablantes de la transcripción se guardan como S1, S2… Desde el 14-dic-2026 el texto se guarda tal cual y la ocultación es de **presentación**: si `config.ocultar_nombres` no es `false`, la pantalla reemplaza los nombres del diccionario del proyecto (`evidencia.diccionario_nombre`, editable en la ficha) por [Persona] y los del equipo por [Consultor] (`mascaraDe()` / `enmascarar()` en `src/lib/nombres.ts`). Toda pantalla nueva que muestre texto de entrevistas, minutas, citas o síntesis debe pasar por la máscara.
- **«Sin cita no hay hallazgo»**: crear hallazgos con `evidencia.crear_hallazgo()` (hallazgo y fuentes en una transacción).
- **Auditoría**: cada acción relevante llama `auditoria.registrar` con el actor real.
- **Configurable por proyecto**: listas metodológicas (tipos de unidad, niveles, bandas, criterios, secciones del informe…) van en `core.catalogo_proyecto`; reglas de cruce en `src/lib/reglas.ts` con su activación y umbral en `config.reglas_cruce`. Todo importador resuelve nombres de unidad con `org.resolver()` o `resolutorUnidades()` (`src/lib/unidades.ts`) y deja lo desconocido en la bandeja; las etiquetas de lectura de documentos y los mapeos de columnas de tablas van en `org.plantilla_importacion`, no en el código. Las tablas (Excel/CSV) se leen con `src/lib/tabla.ts`, sin librerías; las medidas de dotación son genéricas (`src/lib/dotacion-medidas.ts`) y dos tablas nunca se suman entre sí: se comparan con una regla. Lo mismo con procesos y comités: cada mapa, inventario o documento es una fuente aparte (`procesos.fuente`, `comite_miembro.fuente`), una manda y las demás se comparan; las propuestas de la matriz dueño/ejecutor (cruce o IA) las confirma el equipo. Los registros de gestión (indicadores, cartera, demanda, normativa, estudios de carga, referentes, condicionantes) usan un solo importador (`src/lib/registros.ts`, campos por entidad en `src/lib/registros-campos.ts`, esquema `gestion`): cada archivo o vista es una `gestion.fuente` aparte, las filas de subtotal se guardan como control (cada cosa se cuenta una vez) y un «total general» cierra la tabla. Agregar una entidad = una entrada más en `ENTIDADES` y su pantalla. El informe se arma con bloques (`entregables.bloque`): todo párrafo apunta a hallazgos validados, los datos de los módulos se insertan como vistas vivas (`VISTAS` en `src/lib/informe-campos.ts`) que se fijan al congelar una versión, y las citas pasan por la máscara. Lo que el equipo no puede cerrar con la evidencia se registra como duda (`org.decision_pendiente`), no como nota suelta. Todo lo que sale al cliente (portal, Word) pasa por la guardia de publicación (`src/lib/guardia.ts`) y por `entregables.para_cliente()`: sin notas internas y sin códigos de entrevista ni minutos en las citas. La validación del comité va por rondas (`entregables.ronda`, `validacion`, `nota`): nadie escribe esas tablas directo, todo cambio de estado es una función de la base (`entregables.ronda_*` para UCAB, `portal.*` para el cliente).
- Altas y cargas: botón arriba, junto al título, que abre el formulario en `Modal` (`src/components/Modal.tsx`); nada de formularios de alta sueltos al pie de la página.
- Español en la interfaz y la documentación; inglés solo en nombres técnicos.

## Migraciones

Archivos en `supabase/migrations/` con prefijo de fecha. Se aplican con la Management API (`POST https://api.supabase.com/v1/projects/$SUPABASE_PROJECT_REF/database/query`, token en `.env.local`), una vez probadas. Cada tabla nueva nace con RLS y sus políticas en el mismo archivo. Si se crea un esquema nuevo, agregarlo a los esquemas expuestos de PostgREST.

Después de cambiar funciones PL/pgSQL, probar con un usuario real de cada rol (scripts en `.prueba/`): evitar nombres de variables iguales a columnas (`fin`, `inicio`) y no leer campos de `old`/`new` que no existen en la tabla del disparador.

## Gotchas del entorno

- Next.js 16: `proxy.ts` (no middleware), `params`/`searchParams` asíncronos, tipos `PageProps`/`LayoutProps` generados con `npx next typegen`. Un layout no puede exportar constantes arbitrarias.
- El dev server usa `--max-http-header-size=65536` (las cookies de Supabase superan el límite por defecto).
- La carpeta está en OneDrive: tras editar archivos desde la terminal, Turbopack puede servir módulos viejos. Reiniciar el servidor (matar el proceso del puerto 3000).
- Fechas: comparar siempre en hora de Caracas (`hoyCaracas()`, `diaCaracas(iso)`), nunca cortar un ISO UTC.
- Formularios con `defaultValue` que cambian tras una acción necesitan `key` dependiente del estado.
- Edge Functions `minuta`, `sintesis` y `matriz`: `npx supabase@2 functions deploy <nombre> --project-ref jicshpyzkotlvmowsqft --use-api` (con `SUPABASE_ACCESS_TOKEN` del `.env.local`). Todas aceptan `{ comprobar: true }` para saber si la IA tiene clave sin efectos.
- Dentro de Next.js no cancelar el cuerpo de un `fetch` (`body.cancel()`): la petición queda colgada. Leerlo o no pedirlo. El lector de PDF (`unpdf`) va en `serverExternalPackages`.
- El Netlify CLI de este equipo está logueado con otra cuenta: no desplegar desde la terminal.

## Verificación antes de publicar

`npx tsc --noEmit -p .` · `npx eslint src --max-warnings=0` · `npx next build`. Nunca subir `.env.local` ni `.prueba/`.
