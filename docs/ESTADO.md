# Estado del proyecto · Plataforma Consultores UCAB

Corte: **14 de diciembre de 2026** (hora de Caracas). Rama publicada: `main`.

## Cambios del 14-dic-2026

- **Limpieza:** se borraron los proyectos de prueba PRB y TST, sus clientes, sus archivos de Storage y los usuarios `prueba.*`. Solo queda CCC. Los eventos de auditoría de las pruebas quedan (la bitácora es inmutable). Los scripts de `.prueba/` necesitan usuarios nuevos si se vuelven a usar.
- **Entrevistas:** la transcripción se carga en JSON de Fireflies o en texto, Word o subtítulos (`.txt`, `.docx`, `.vtt`, `.srt`; parser en `src/lib/ingesta.ts`, lector de Word en `src/lib/docx.ts`). El botón «Procesar transcripción con IA» pregunta antes a la Edge Function si hay clave y, si no, avisa sin crear versiones ni cambiar el estado. Pulsar dos veces «Minuta manual» ya no crea versiones vacías y solo queda una minuta revisada por entrevista (se limpiaron las de CCC-E05).
- **Resumen general** (`/p/[codigo]/entrevistas/resumen`): reúne los resúmenes de todas las entrevistas y genera una síntesis transversal con IA (tabla `evidencia.sintesis`, Edge Function `sintesis`; cada tema cita los códigos de entrevista y los que no existen se descartan).
- **Nombres:** ocultación en pantalla configurable por proyecto (`config.ocultar_nombres`, por defecto sí) con la lista de nombres en la ficha. La base guarda el texto original desde hoy; las transcripciones anteriores de CCC ya estaban anonimizadas en la base.
- **Móvil:** el botón del menú pasó a la esquina superior izquierda (antes flotaba abajo y tapaba contenido), la barra superior ya no monta el nombre del cliente sobre los filtros y ninguna página se desborda a lo ancho (probado en 390, 820 y 1440 px).
- **Propuesta de módulos** a partir de los 355 documentos del cliente: `docs/propuesta-modulos-documentos.html`.

## Bloque 1 de la propuesta (14-dic-2026, en producción)

- **Catálogos del proyecto** (`/p/[codigo]/catalogos`, tabla `core.catalogo_proyecto`): tipos de unidad, niveles y familias de cargo, bandas y lentes de procesos, criterios de diseño, secciones del informe y tipos de documento. Los define la PM; nada fijo en el código (`src/lib/catalogos.ts` solo lista los tipos).
- **Plantillas:** «Copiar de otro proyecto» (ficha y proyecto nuevo) trae también catálogos y configuración (dimensiones, citas, ocultar nombres, reglas de cruce; solo las claves que falten).
- **Unidades** (`/p/[codigo]/unidades`, esquema `org`, expuesto en PostgREST): catálogo con superior, tipo y nombres alternativos; `org.resolver()` reconoce un nombre por el oficial o un alias y, si no, lo deja en `org.alias_pendiente` (bandeja). Carga pegando líneas `Nombre | Tipo | Superior | Código`. En CCC se cargaron 106 unidades (Junta, Presidencia, 6 VPE, 23 VP, 73 gerencias) del organigrama vigente, reconstruido por lectura: validar contra el original.
- **Motor de cruces** (`/p/[codigo]/alertas`, tabla `evidencia.alerta`, reglas en `src/lib/reglas.ts`): 6 reglas genéricas (unidades sin tipo, sueltas, repetidas, nombres sin reconocer; resúmenes de entrevista casi iguales; entrevista sin resumen). Cada proyecto las activa y ajusta en `config.reglas_cruce`. Una alerta se descarta con motivo o se convierte en hallazgo (el formulario llega precargado y exige la cita). Agregar una regla = una entrada más en `REGLAS`.
- **Guion:** `public/guion-entrevistas.html` salió del código y de la ruta pública. Ahora es un documento del proyecto CCC adjunto al guion G-PROF (`evidencia.guion.documento_id`), servido con sesión en `/p/[codigo]/guiones/[id]/documento` con CSP sandbox.
- CCC tiene cargados sus catálogos (9 tipos de unidad, 6 niveles Job Group, 5 bandas, 2 lentes, 5 criterios, 4 secciones del informe, 13 tipos de documento) y las 4 preguntas guía oficiales.

## Resumen

La plataforma gestiona proyectos de consultoría organizacional de Consultores UCAB: levantamiento (entrevistas y documentos), diagnóstico (hallazgos con cita) y, en fases siguientes, estructura, procesos, cargos y entregables. Tiene un admin para el equipo y un portal para el cliente. Es genérica: cualquier proyecto se crea y se configura desde la interfaz. El primer cliente es Consorcio Credicard (código `CCC`).

| Fase | Estado | Qué incluye |
|---|---|---|
| **F0 · Arranque** | Hecha | Supabase con RLS, acceso, proyectos, entrevistas con ingesta de Fireflies validada y anonimizada, minuta con Claude (Edge Function) con citas verificadas, documentos con auditoría |
| **Usuarios** | Hecha | Admin con correo y contraseña; portal del cliente con enlace al correo; módulo de usuarios para el socio; roles del cliente por proyecto (enlace, comité, lector, colaborador) |
| **F1 · Evidencia** | Hecha (falta lo bloqueado abajo) | Calendario (fases, semanas, pausas, hitos, sesión semanal), áreas, guiones por nivel con cobertura de preguntas, banco de hallazgos («sin cita no hay hallazgo», cita verificada en la base), preguntas guía con matriz de cobertura |
| **Plataforma genérica** | Hecha | Nuevo proyecto (tipo T1–T5, dimensiones propias, atribución de citas, fases, pausas, PM), ficha editable, copia de plantillas entre proyectos, checklist documental editable, calendario regenerable |
| **Rediseño (R1–R4)** | Hecho | Menú lateral por etapas con contadores, búsqueda Ctrl/⌘ K, filtros globales de área y dimensión, Panorama con datos y drill-down, paneles laterales, Áreas 360°, Mi semana. Propuesta: `docs/diseno-interfaz.html` |
| **P0 · Portal: puerta y documentos** | Hecha | Aviso de confidencialidad, inicio del cliente, solicitudes de documentos con subida a cuarentena, «no existe» y entrega física, colaboradores por bloque, revisión y aceptación por UCAB, bitácora |
| **F2 · Organizativo actual** | **Siguiente** | Escenario actual, importador de estructura y conteo de personal, unidades, cargos patrón, plazas, mapa de procesos actual |
| P1 · Publicar y descargar | Pendiente | Publicación con guardia y snapshot, visor de entregables, PDF con marca de agua, nota de avance semanal |
| F3 · Informe | Pendiente | Constructor del informe (D7: núcleo antes del 11-ene, Word de respaldo) |
| P2 · Validar | Pendiente | Rondas del comité, veredictos por sección, acta |

## Entornos

| Qué | Dónde |
|---|---|
| Repositorio | `github.com/Boosty-Hub/consultores-ucab` (privado, rama `main`) |
| Sitio | `https://consultoresucab.netlify.app` (Netlify, variables de entorno cargadas por Gabriel) |
| Base de datos | Supabase «Consultores UCAB Project», ref `jicshpyzkotlvmowsqft`, us-east-1, Postgres 17 |
| Auth | `site_url` = Netlify; lista de redirección: Netlify y `localhost:3000`. Registro abierto desactivado. Contraseñas: 10+ con minúscula, mayúscula y número |
| Edge Function | `minuta` (Claude, modelo `claude-opus-5-5`, esquema con las dimensiones de cada proyecto) |
| Buckets | `evidencia` (transcripciones), `documentos`, `cuarentena` (entregas del cliente) — todos privados |

## Migraciones aplicadas (en orden)

| Archivo | Contenido |
|---|---|
| `20261124010000_s0_base.sql` | Esquemas core, evidencia, ia, auditoría; RLS; storage |
| `20261124010100_s0_semillas_ccc.sql` | Firma, cliente y proyecto CCC, checklist A–F, plantilla de minuta v0.1 |
| `20261124020000_s0_ajustes.sql` | Políticas de segmentos, nombres del equipo para anonimizar |
| `20261124030000_s1_usuarios.sql` | Usuarios del cliente, roles por proyecto, esquema portal, `portal.mis_proyectos()` |
| `20261124040000_s1_evidencia.sql` | Áreas, calendario, guiones, cobertura, hallazgos y fuentes, preguntas guía; calendario de CCC |
| `20261124040100_s1_hallazgo_ia.sql` | Un hallazgo de la IA no se valida con citas sin verificar |
| `20261124050000_s1_generico.sql` | `core.generar_semanas()`, `core.copiar_plantillas()`, baja de requerimientos |
| `20261124060000_p0_portal.sql` | Entregas en cuarentena, funciones del portal, aviso de confidencialidad |
| `20261214010000_f1_sintesis_entrevistas.sql` | `evidencia.sintesis` (resumen general de entrevistas) con RLS |
| `20261214020000_ocultar_nombres.sql` | Borrado en el diccionario de nombres (lista editable en la ficha) |
| `20261214030000_b1_catalogos_unidades_alertas.sql` | Catálogos del proyecto, esquema `org` (unidades, alias, bandeja), alertas del motor de cruces, documento del guion, copiar catálogos y configuración |
| `20261214040000_b2_cargos.sql` | `org.plantilla_importacion`, `org.cargo` (con fijados), sugerencia en la bandeja, `org.aplicar_cruce()`, copiar plantillas de lectura con los catálogos |

Se aplican por la Management API (`POST /v1/projects/{ref}/database/query`) con el token de `.env.local`. PostgREST expone: `core, evidencia, ia, auditoria, portal, entregables`.

## Decisiones del dueño (D1–D14)

| # | Tema | Decisión |
|---|---|---|
| D1 | Propiedad de la plataforma | De UCAB |
| D2 | Atribución de citas | Configurable por proyecto (código, nivel, área, anónima) |
| D3 | Granularidad de la dotación proyectada | B: rangos por VP con su criterio hacia el comité; plazas exactas como cálculo interno |
| D4 | Formato de las mesas de la fase 2 | Se decide después |
| D5 | Dónde valida el comité | C: híbrido (se registra en la mesa y se confirma en el portal) |
| D6 | ¿El veredicto del comité es oficial? | Sí |
| D7 | Constructor del informe | Núcleo antes del 11-ene, con Word de respaldo |
| D8 | Acceso al portal | Solo enlace al correo, solo para correos registrados, envío por Resend |
| D9 | Descarga en Word | B: solo enlace y comité, solo validados, activable por publicación |
| D10 | Presidencia | B: lectora de lo validado y sus actas |
| D11 | Agenda de entrevistas en el portal | B: la enlace ve fecha, área y estado, sin contenido (**pendiente de implementar**; hoy el portal muestra solo el conteo) |
| D12 | Dominio | B: dominio propio; se publica en Netlify |
| D13 | Archivos crudos | No borrar: se almacenan |
| D14 | Embeddings del asistente | OpenAI, más adelante (Gabriel pasará la API key) |

## Bloqueado por insumos de Gabriel

1. **Resend** (API key y dominio de envío). Sin esto los enlaces del portal y los correos no salen: el correo por defecto de Supabase solo entrega a miembros de la organización de Supabase y no deja cambiar la plantilla. La plantilla en español está lista en `supabase/plantillas/magic-link.html`.
2. **ANTHROPIC_API_KEY** como secreto de las Edge Functions `minuta` y `sintesis` (sigue sin cargar al 14-dic; la plataforma avisa): `npx supabase@2 secrets set ANTHROPIC_API_KEY=... --project-ref jicshpyzkotlvmowsqft`. Sin esto la minuta con IA falla con un mensaje claro.
3. **Correos del equipo** (Clemencia, Vanessa, Betty, Adriana) para crear sus cuentas desde Usuarios.
4. **Insumos de CCC**: guía final de entrevistas, lista oficial de preguntas guía, prompt real de síntesis del equipo, un JSON de Fireflies bien transcrito en español, áreas (VPs) del cliente y el **Excel del conteo de personal** (para el importador de F2).
5. **Por confirmar con la PM**: fin de la fase 2 de CCC (cargado 26-mar; el plan v0.1 llegaba al 15-mar).

## Bloque 2 de la propuesta: cargos (14-dic-2026, en producción)

- **Importador genérico de descripciones de cargo** (`/p/[codigo]/cargos/importar`): elige documentos del proyecto (.zip con PDF/Word adentro, o PDF/Word sueltos), lista su contenido sin descargar el zip entero (`src/lib/zip.ts`, lecturas por rangos sobre una URL firmada), lee por lotes de 6 con barra de avance y al final cruza con Unidades y evalúa las reglas. Volver a importar actualiza el texto y respeta lo corregido a mano.
- **Plantilla de lectura** (`/p/[codigo]/cargos/plantilla`, tabla `org.plantilla_importacion`): qué etiquetas abren cada campo (título, unidad, reporta a, propósito, funciones…). La base vive en `src/lib/cargos.ts` (`PLANTILLA_BASE`); cada proyecto guarda la suya. Las secciones sin campo se guardan en `otros`. Viaja con «Copiar catálogos».
- **Cargos** (`/p/[codigo]/cargos`, tabla `org.cargo`): lista con filtros (unidad y dependientes, sin unidad, sin superior, por revisar), ficha con todo lo leído, corrección de unidad/superior/nivel/familia/estado. Lo cambiado a mano queda fijado (`unidad_fijada`, `reporta_fijado`) y «Volver a cruzar con Unidades» no lo pisa.
- **Cruce** (`cruzarCargos()` en `src/lib/importar-cargos.ts`, aplicado con `org.aplicar_cruce()`): unidad por la ruta que trae el documento y, si no, por las carpetas del zip, comparando con llave (abreviaturas VP/VPE/Gcia, sin palabras vacías, singular aproximado). Superior: título idéntico; si «reporta a» nombra una unidad, su titular; si no, título parecido dentro de su línea. Lo no reconocido va a la bandeja de Unidades con la unidad más parecida sugerida (`alias_pendiente.sugerida_id`) y botón «Aceptar todas las sugerencias».
- **Reglas nuevas:** cargos sin unidad, descripciones idénticas, propósito que nombra otra unidad, reporta a un cargo sin descripción.
- **CCC:** 306 descripciones de 14 zip leídas sin errores (unos 3 min); 302 con unidad (99 %), 260 con superior (85 %); 13 nombres en la bandeja, la mayoría con sugerencia (los decide el equipo); alertas: 2 pares de descripciones idénticas y 43 cargos que reportan a 26 cargos sin descripción.

## Datos de prueba

Borrados el 14-dic-2026 (proyectos PRB y TST, sus clientes y los usuarios `prueba.*`). Para volver a probar reglas con `.prueba/` hay que crear usuarios temporales y borrarlos al terminar.

## Pendientes conocidos

- D11 (agenda de entrevistas visible para la enlace) no está en el portal.
- Notificaciones (correo y en la app) esperan a Resend.
- Cobertura de preguntas y extracción de hallazgos con IA esperan la API key de Anthropic.
- La vista en teléfono del admin no se probó en un dispositivo real.
- Rotar el token de Supabase usado en la configuración inicial y la contraseña de Gabriel enviada por Telegram.
- Cargos: los PDF escaneados (sin texto) no se leen; falta OCR. Plazas (autorizadas/ocupadas/vacantes) llegan con el importador de tablas (conteo de personal), aún no hecho.
- Bandeja de CCC: 13 nombres de unidad por decidir (algunas gerencias de las descripciones no están en el organigrama cargado).
- Las minutas manuales de CCC mencionan por nombre a los entrevistados (se ocultan en pantalla) y el resumen de CCC-E03 es copia del de CCC-E02: hay que reescribirlo.
