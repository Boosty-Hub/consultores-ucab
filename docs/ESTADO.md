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
- **Unidades** (`/p/[codigo]/unidades`, esquema `org`, expuesto en PostgREST): catálogo con superior, tipo y nombres alternativos; `org.resolver()` reconoce un nombre por el oficial o un alias y, si no, lo deja en `org.alias_pendiente` (bandeja). Carga pegando líneas `Nombre | Tipo | Superior | Código`. En CCC se cargaron 106 unidades (Junta, Presidencia, 6 VPE, 23 VP, 73 gerencias) del organigrama vigente, reconstruido por lectura: validar contra el original. El 14-dic se sumaron las 123 coordinaciones del mismo organigrama (B-1), extraídas del PDF por la posición de los cuadros y revisadas contra la imagen; total 229.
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
| P1 · Publicar y descargar | En curso | Hecho: guardia de publicación, versión congelada con huella, visor en el portal, Word con pie rastreable y bitácora de descargas (15-dic). Falta: PDF generado con marca de agua, nota de avance semanal, notificaciones |
| F3 · Informe | Pendiente | Constructor del informe (D7: núcleo antes del 11-ene, Word de respaldo) |
| P2 · Validar | Hecha (15-dic; PDF con marca el mismo día) | Rondas del comité, veredicto por sección, notas ancladas, respuestas de UCAB, diferencias entre versiones, confirmación con sesión reciente, acta y paquete para Presidencia. Falta: recordatorios (Resend), notas dictadas, registro en mesa a nombre de una integrante |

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
| `20261214050000_b2_dotacion_tablas.sql` | Plantillas tipo `tabla_dotacion`, `org.importacion_tabla`, `org.dato_dotacion` (con `unidad_exacta`), `org.aplicar_cruce_dotacion()` |
| `20261214060000_b3_procesos_gobierno.sql` | Esquema `procesos` (expuesto en PostgREST): `fuente`, `proceso`, `asignacion`, `aplicar_duenos()`; plantillas tipo `tabla_procesos`; `org.comite`, `org.comite_miembro`, `org.nivel_aprobacion` |
| `20261215010000_b4_gestion.sql` | Esquema `gestion` (expuesto en PostgREST): `fuente` y `registro` para indicadores, cartera, demanda, normativa, estudios de carga, referentes y condicionantes; plantillas tipo `tabla_registros` |
| `20261215020000_b5_informe_dudas.sql` | `entregables.entregable` (código `<PROY>-ENT-NN`), `seccion`, `bloque` (texto, hallazgo, dato, nota interna; `hallazgo_ids`), `version` (congelada, inmutable, huella sha-256); `org.decision_pendiente` (dudas y decisiones, código `<PROY>-DP-NN`) |
| `20261215030000_b6_revision_cliente.sql` | `entregables.publicacion` (versión publicada en el portal, con o sin citas) y `entregables.observacion` (el comité valida u observa por sección; el equipo responde); funciones `portal.mis_entregables`, `portal.entregable_publicado`, `portal.observar` |
| `20261215080000_cita_marcadores.sql` | `evidencia.verificar_cita()` salta los marcadores de nombres ocultos ([Persona], [Consultor]) y [...] al comprobar una cita |
| `20261215090000_f4_escenarios.sql` | Escenarios de estructura: `org.escenario`, `escenario_unidad`, `escenario_cambio`, funciones de edición con motivo y bloqueo al congelar |
| `20261215100000_m13_mesas.sql` | Mesas de trabajo (M13): `entregables.mesa` (guion jsonb), `decision` (D-<proyecto>-001, clases decisión/acuerdo/acción/pendiente), `decision_hallazgo`, `org.escenario.origen_decision` y `entregables.aplicar_decision()` (solo PM, solo acordadas) |
| `20261215110000_m13_sesion_minuta.sql` | M13 segunda entrega: `org.escenario.mesa_id/rama`, `escenario_rama()` (HS-n), `escenario_promover()` (PM, toma PROP-x), minuta publicada (`publicar_minuta`/`retirar_minuta`, trigger que la fija), `entregables.minuta_confirmacion` y `portal.mis_mesas/mesa_minuta/minuta_confirmar` |
| `20261215070000_p1_pdf.sql` | PDF con marca por descarga: `entregables.validada_en()`, `portal.descargar_pdf()` (informe), `portal.descargar_acta_pdf()` (acta y paquete); cada descarga queda en `entregables.descarga` con su id impreso en el pie |
| `20261215060000_p2_validacion.sql` | Rondas de validación: `entregables.ronda`, `validacion`, `nota` (sin escritura directa: todo por funciones), `consolidado()`, `version_validada()`, `core.autenticado_hace()`; equipo: `entregables.ronda_abrir/nota_responder/ronda_a_confirmacion/ronda_cerrar/ronda_resumen/ronda_cancelar/validacion_reabrir`; portal: `ronda_datos`, `mis_rondas`, `veredicto_guardar`, `nota_guardar/borrar`, `validacion_enviar/confirmar`, `descargar_paquete`, `ve_publicacion` (el lector solo ve lo validado) |
| `20261215050000_b7_guardia_word.sql` | Guardia y Word: `publicacion.guardia` y `permite_docx`, `entregables.para_cliente()` (sin notas internas; citas atribuidas por la regla del proyecto, nunca con código ni minuto), `publicacion_validada()`, bitácora `entregables.descarga`, `portal.descargar_docx()` |
| `20261215040000_d11_agenda_portal.sql` | `portal.agenda()`: la enlace ve fecha, duración, área y estado de las entrevistas (sin código, nivel, consultores ni contenido) |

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
| D9 | Descarga en Word | B: solo enlace y comité, solo validados, activable por publicación (implementado el 15-dic: «validada» = el comité validó todas las secciones y no quedan observaciones abiertas) |
| D10 | Presidencia | B: lectora de lo validado y sus actas |
| D11 | Agenda de entrevistas en el portal | B: la enlace ve fecha, área y estado, sin contenido (implementado el 14-dic: `/portal/[codigo]/agenda`, función `portal.agenda`; se apaga con `config.portal_entrevistas = false`) |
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
- **Coordinación del cargo** (14-dic): el campo «Coordinación» de la descripción afina la unidad (con o sin la palabra «Coordinación», prefiriendo una dependiente de la unidad de la ruta); si no se reconoce y la unidad tiene dependientes, va a la bandeja. En CCC: 193 cargos en su coordinación, 263 con superior. La llave de unidades reconoce además los recortes de las hojas de personal (serv., ppal., agreg., superv., oper., proc., trad., prev., adm., tec.).
- **CCC:** 306 descripciones de 14 zip leídas sin errores (unos 3 min); 302 con unidad (99 %), 260 con superior (85 %); 13 nombres en la bandeja, la mayoría con sugerencia (los decide el equipo); alertas: 2 pares de descripciones idénticas y 43 cargos que reportan a 26 cargos sin descripción.

## Bloque 2 (cont.): dotación con importador de tablas (14-dic-2026)

- **Lector de tablas sin dependencias** (`src/lib/tabla.ts`): .xlsx (ZIP + XML, fórmulas con su último resultado, fechas como «aaaa-mm-dd», hojas ocultas marcadas) y .csv (separador y codificación detectados). Un .xls antiguo pide guardarlo como .xlsx.
- **Importador con mapeo** (`/p/[codigo]/dotacion/importar`): elige el archivo, detecta la fila de encabezado de cada hoja (se puede fijar), sugiere qué es cada columna (unidad por niveles, cargo, período y las medidas; una columna de texto cuyos valores son unidades del catálogo se sugiere como unidad), permite elegir varias hojas con la misma forma (una por mes) con el período tomado del nombre de la hoja, salta filas «total/promedio» y guarda las de «total» como total de control. Vista previa con errores antes de confirmar. El mapeo se guarda como plantilla (`org.plantilla_importacion`, tipo `tabla_dotacion`) y viaja con «Copiar catálogos».
- **Datos** (`org.importacion_tabla` + `org.dato_dotacion`, formato largo: unidad, cargo, período, medida, valor; sin nombres ni montos). Medidas genéricas en `src/lib/dotacion-medidas.ts`: plazas autorizadas/ocupadas, vacantes, personas (existencias: con varios períodos se promedian), egresos e ingresos (flujos: se suman), rotación (tasa). Volver a leer las mismas hojas reemplaza sus datos.
- **Cruce** (`cruzarDotacion()` en `src/lib/importar-tablas.ts`, aplicado con `org.aplicar_cruce_dotacion()`): la parte más específica de la ruta que el catálogo reconozca (`unidad_exacta` dice si fue la última); el cargo se liga a la descripción de su unidad exacta cuyo título empieza igual, si es una sola. Lo no reconocido va a la bandeja (fuente «Tablas de dotación»).
- **Pantallas:** Dotación (por unidad, al nivel más general que traen las tablas, con bajada por dependientes y filtro de período; cada tabla en su columna, nunca sumadas entre sí), sección Dotación en la ficha de unidad y «En las tablas de dotación» en la ficha de cargo.
- **Reglas nuevas:** total de la tabla que no cuadra con sus filas; dos tablas con la misma medida de movimiento que no cuadran por unidad; cifras de una fila que no cuadran (rotación ≠ egresos/personas, autorizadas ≠ ocupadas + vacantes); cargo de una tabla sin descripción en su unidad.
- **CCC:** leídos los dos B-9. Vacantes 2026: 38 filas, 50 egresos, cuadra con su total. Rotación: 10 hojas mensuales (29 filas: egresos, personas, rotación) y el resumen mensual (10 tasas). Alertas: los egresos de enero a octubre según rotación (44) no cuadran con los 50 del archivo de vacantes en 5 unidades (TI 9 frente a 11, Operaciones 12 frente a 13, Gobernanza 7 frente a 8, Seguridad 1 frente a 3, Comercial 1 frente a 2; parte puede ser noviembre-diciembre); Asistente y Vicepresidente Ejecutivo de la VPE Comercial sin descripción de cargo. Con las 123 coordinaciones cargadas (14-dic), 25 datos quedaron ligados a su descripción de cargo y la bandeja de tablas bajó a 4 nombres (dos coordinaciones que no están en el organigrama, «Oficial de Cumplimiento» y una gerencia escrita distinto). La comparación de egresos marca 7 unidades, entre ellas la coordinación de LC/FT/FPADM, que el archivo de vacantes pone bajo la Gerencia de Seguridad y el organigrama bajo la Oficialía de Cumplimiento.

## Bloque 3 de la propuesta: procesos y gobierno (14-dic-2026)

- **Procesos** (`/p/[codigo]/procesos`, esquema `procesos`): cada mapa o inventario es una **fuente** separada (`procesos.fuente`), con su árbol macroproceso › proceso › subproceso (`procesos.proceso`, códigos 1, 1.2, 1.2.3). Una fuente «manda» y es la base de la matriz; las demás nunca se mezclan: se comparan con ella (`compararFuentes()` en `src/lib/procesos.ts`; nombres iguales o muy parecidos, por raíz de palabra, buscando primero entre los hijos de la contraparte).
- **Importador** (`/p/[codigo]/procesos/importar`): desde una tabla (Excel/CSV con `src/lib/tabla.ts`; columnas sugeridas por encabezado, celdas combinadas heredan el valor de arriba, mapeo guardado como plantilla `tabla_procesos`) o pegando una lista `Macro > Proceso > Subproceso | tipo | dueño | ejecutor` (para mapas en PDF o presentaciones). Las filas de totales del pie se saltan y sirven de total de control («el archivo declara 19 macroprocesos, 65 procesos…: cuadra»). Volver a importar conserva lo decidido en lo que sigue igual.
- **Matriz dueño/ejecutor** (`procesos.asignacion`): el dueño sale de la fuente y se resuelve contra Unidades (un cargo titular, «VP …», «Gerente …», «Oficial …», se traduce a su unidad con `unidadDeCargo()`); lo desconocido va a la bandeja (fuente «Procesos»). Los ejecutores se **proponen** por cruce con las funciones y el propósito de las descripciones de cargo (IDF, solo unidades bajo el dueño, umbral configurable) o con IA (Edge Function `matriz`, por macroproceso, cita cargos y funciones; se verifica que la unidad cuelgue del dueño y que cite un cargo de ella). La IA y el cruce proponen; el equipo confirma o descarta (lo decidido no se pisa al volver a proponer).
- **Gobierno y decisiones** (`/p/[codigo]/gobierno`, `org.comite`, `org.comite_miembro`, `org.nivel_aprobacion`): comités (clasificación, estado activo/nuevo/suprimido/propuesto, año, frecuencia, documentación) con su composición **por fuente** (dos documentos que dicen cosas distintas se guardan ambos y se comparan) y niveles de aprobación por operación y monto (el aprobador puede ser unidad, cargo, comité, nivel de cargo o tipo de unidad, p. ej. «Vicepresidentes»). Se cargan pegando líneas; todo se cruza con la estructura.
- **Reglas nuevas (9):** fuentes de procesos distintas; elementos sin ejecutor confirmado (por macroproceso); proceso con dueños distintos entre él y sus hijos; dueño que no está en la estructura; integrante de comité que no está en la estructura; composición distinta según la fuente; comité suprimido que se sigue nombrando (aprobaciones, funciones de cargo, entrevistas); aprobador que no se reconoce; rangos de aprobación con huecos o solapes.
- **CCC:** inventario C-2 (manda): 19 macroprocesos, 65 procesos, 227 subprocesos, cuadra con el total del propio archivo; 208 de 227 con dueño reconocido (4 nombres a la bandeja: «Secretaria JD», «Oficial de Cumplimiento», «VP Aseguramiento de la Calidad TI», «VP Atención Agregados y Aliados»). Mapa C-1 (lista extraída del PDF por la posición y color de los cuadros, revisada contra la imagen): 20 macroprocesos, 83 procesos, 232 subprocesos. Diferencias: el mapa separa «Seguridad de la Información» y «Continuidad del Negocio» donde el inventario dice «Gobernanza Digital», y trae «Apoyo Ejecutivo» y los procesos de seguimiento que el inventario no tiene. Cruce: 146 de 227 subprocesos con ejecutor propuesto (224 propuestas), ninguno confirmado. Comités (A-3): 16 (12 vigentes, 4 suprimidos), composición de 7 según el cuadro comparativo y de 2 según sus fichas (Gestión de la Demanda y Negocios cambian de presidente y de un miembro); 66 de 83 integrantes reconocidos. Compras y Contrataciones figura suprimido en la línea de tiempo y activo en el mapa vigente: se cargó activo. Aprobaciones (A-4, circular CCR-CNO-0013): 3 operaciones, 15 niveles, todos los aprobadores reconocidos. «Comité de Proyectos» (suprimido) aparece en 2 descripciones de cargo y «Comité Comercial» en una entrevista.

## Bloque 4 de la propuesta: gestión (14-dic-2026)

- **Un importador para todo** (`/p/[codigo]/registros/importar?entidad=…`, `src/lib/registros.ts`, campos en `src/lib/registros-campos.ts`, esquema `gestion`): indicadores, cartera de proyectos, demanda de requerimientos, normativa del cliente, estudios de carga, referentes y condicionantes. Desde una tabla (mapeo sugerido por encabezado, plantilla `tabla_registros`, valores fijos para todas las filas, celdas combinadas, tablas dinámicas «unidad × estatus» que se despliegan por columna) o pegando una lista con «|» (PDF y presentaciones). Cada archivo o vista es una `gestion.fuente` aparte; nunca se suman entre sí.
- **Subtotales y totales:** las filas de subtotal se detectan (por la jerarquía de Unidades cuando hay columna de unidad; si no, por suma de los renglones de abajo) y se guardan como control: cada cosa cuenta una vez y el subtotal conserva lo propio. La fila «total» es el total de control («el archivo declara 484: cuadra») y un «total general» cierra la tabla (lo de abajo es otro cuadro: se lee aparte poniendo su fila de encabezados).
- **Celdas con varias unidades** (una por línea, «;», viñetas o « - »): se separan y cada una se cruza con su rol (solicita, ejecuta, participa, resuelve). Lo desconocido va a la bandeja con la fuente de la entidad.
- **Pantallas:** Indicadores (faltantes según los campos exigidos, configurables por la PM; «Pedir lo que falta» crea solicitudes en el checklist de Documentos; un indicador se enlaza con una medida de Dotación y se muestra lo calculado), Cartera y demanda (proyectos por unidad y rol; demanda por estado, unidad solicitante, unidad que resuelve y proceso, por vista), Capacidad (horas ÷ horas efectivas frente a actuales + adicionales; horas efectivas editables por estudio), Normativa (tipo, unidad, año, antigüedad, códigos repetidos, buscador) y Referentes (referentes y condicionantes; un referente no es evidencia). Menú «Gestión».
- **Reglas nuevas (8):** total de un archivo que no cuadra; indicadores con datos faltantes; indicador declarado frente al calculado; códigos de normativa duplicados; normativa con más de N años (5 por defecto); dueños de procesos sin normativa; estudio de carga cuya recomendación no cuadra con las horas (redondeo hacia arriba); datos de referentes sin fuente o sin verificar.
- **CCC:** 19 indicadores estratégicos y 113 táctico-operativos de 15 unidades (listas extraídas de los PDF), ninguno con fórmula ni meta y los estratégicos sin unidad responsable. La rotación declarada (2,5 % acumulado 2026) se enlazó con la hoja «Rotación 2026» de B-9: la suma de las 10 tasas mensuales da 6,12 % (alerta abierta; falta confirmar con el cliente qué mide su 2,5 %). Cartera PMO: 26 proyectos 2026 (sin nombre en el archivo, solo código) y 56 de 2027 (cuadra). Demanda GDD: 483 por área resolutoria, 484 por área solicitante y por proceso, 146 activos por proceso; todas cuadran con su total; 35 de 37 procesos reconocidos en el inventario. Normativa C-3: 925 documentos, 248 de 918 con fecha (27 %) con más de 5 años, 33 códigos repetidos (68 documentos), 834 de 923 con unidad reconocida. Capacity: 2 estudios, 12 cargos (154 h efectivas al mes); en 8 cargos la recomendación no cuadra con las horas (p. ej., Especialistas de Base de Datos: 1.648 h piden 11 y el estudio recomienda 7). Las hojas ocultas de C-3 traen nombres de personas: no se importan.

## Bloque 5 de la propuesta: informe y dudas (14-dic-2026)

- **Constructor del informe** (`/p/[codigo]/informe`, `src/lib/informe.ts`, tipos en `src/lib/informe-campos.ts`): cada entregable nace con las secciones del catálogo «Secciones del informe» del proyecto (se agregan, ordenan, renombran y validan después; validar, publicar y congelar lo hace socio o PM). Bloques: texto con los hallazgos validados que lo sostienen (cada párrafo muestra si tiene sustento), hallazgo validado con sus citas (pasan por la máscara de nombres; los sensibles van sin cita), dato vivo de un módulo (unidades por tipo, mapa de procesos, comités, indicadores, declarado frente a calculado, cartera, demanda por estado o unidad, normativa, estudio de carga, una alerta) y nota interna (nunca sale). Agregar un dato = una entrada en `VISTAS` y su caso en `resolverVista()`.
- **Vista previa e impresión** (`/informe/[id]/vista`, CSS de impresión: una sección por página, sin menú) y **versiones congeladas** (`/informe/[id]/v/[n]`): congelar resuelve los datos vivos, deja fuera las notas internas y guarda el documento con su huella sha-256; una versión no se cambia ni se borra (disparador).
- **Reglas nuevas (2, módulo Informe):** párrafos sin hallazgo validado en secciones en revisión o validadas; hallazgos validados que no usa ningún entregable (solo cuando ya hay secciones en revisión).
- **Dudas y decisiones** (`/p/[codigo]/dudas`, `org.decision_pendiente`): lo que el equipo no cierra con la evidencia, con contexto, opciones, quién decide (equipo o cliente), a quién le toca y el enlace al dato. Se responde (queda quién y cuándo), se descarta o se reabre. Aparece en Mi semana y en el Panorama de quien la tiene asignada, y en el menú. Desde una alerta de cruce, «Registrar como duda» llega con el formulario lleno.
- **CCC:** 10 dudas (CCC-DP-01 a 10) asignadas a Clemencia Abad: Comité de Compras activo o suprimido; qué mide la rotación 2,5 %; nombres de los 26 proyectos PMO 2026; criterio de holgura en capacidad; plantilla de Cuentas por Cobrar (Gerencia frente a Talento Humano); dueño de los 37 documentos «Seguridad»; umbral de 5 años de la normativa; quién asigna los 89 nombres de la bandeja; qué fuente de procesos manda; si el benchmark entra como referentes. Aún no hay entregables ni hallazgos validados en CCC.

## Revisión del informe por el cliente (14-dic-2026; reemplazada por las rondas el 15-dic)

- Desde una versión congelada (`/informe/[id]/v/[n]`) un socio o el PM la **publica en el portal**; al publicar otra versión del mismo entregable, la anterior se retira (lo observado se conserva). Por defecto el cliente ve los hallazgos **sin las citas textuales**; mostrarlas es una casilla al publicar.
- En el portal (pestaña «Informe», y «Te toca a ti» en el inicio) el **comité** valida cada sección o deja observaciones; la enlace y los lectores leen y ven el avance. Todo pasa por funciones del esquema `portal` que revisan el rol y registran en auditoría; el cliente no lee las tablas.
- El equipo responde cada observación (atendida o no procede) en la misma página de la versión; el cliente ve la respuesta. Las observaciones abiertas avisan en el Panorama, en Mi semana (PM) y en el menú.
- Probado con usuarios temporales comité y lector (borrados): el lector no puede observar ni por la API, el cliente no ve notas internas ni lee tablas.

## Guardia de publicación y Word (15-dic-2026)

- **Guardia** (`src/lib/guardia.ts`): al abrir una versión congelada el PM ve qué impediría publicarla, sin citas y con citas. Revisa lo que vería el cliente (`paraCliente`, mismo criterio que `entregables.para_cliente()` en la base).
  - **Bloquea**: códigos de entrevista (`XXX-E00`), marcas de tiempo (`hh:mm:ss`, `[mm:ss]`, `· mm:ss`), ids internos y rutas de evidencia; vocabulario vetado del proyecto (sin tildes ni mayúsculas, con plurales); correos, cédulas y teléfonos; nombres del diccionario del proyecto; columnas de dotación con menos de `config.umbral_dotacion` personas (por defecto 5; las vistas marcan sus columnas con `dotacion`); notas internas; secciones que no estaban «validadas» por el equipo al congelar.
  - **Confirmar**: nombres del equipo y de los usuarios del cliente (quien publica marca la casilla).
  - **Aviso**: secciones vacías, tablas sin datos, hallazgos sensibles, publicación con citas.
  - El servidor repite la revisión al publicar (el botón deshabilitado no basta) y guarda el resultado en `publicacion.guardia`.
  - Juego de prueba: 15 textos sucios bloqueados de 15 y un texto limpio de control sin fallas.
- **Citas al cliente**: nunca con código ni minuto. Se atribuyen según `config.atribucion_citas` (nivel del cargo, área o «Persona entrevistada»; la opción «código» sale como «Persona entrevistada»). Las versiones congeladas guardan esa atribución en `cita.cliente`.
- **Word** (`src/lib/word.ts`, librería `docx`): portada, índice, secciones, hallazgos con citas, tablas, huella. Cada descarga se registra en `entregables.descarga` y su id va en el pie («Descargado por … el … · ID n»).
  - El equipo lo baja desde la versión («Descargar Word», marcado «Uso interno» y «Borrador para validación» si el comité no validó todo).
  - La enlace y el comité lo bajan desde el portal solo si el PM lo activa y el comité validó todas las secciones (D9); el lector no, ni por la API.
  - La plantilla es neutra hasta que UCAB entregue la oficial (logo, tipografía, colores): se cambia en `documentoWord()`.
- Pendiente de P1: PDF generado con marca de agua diagonal (hoy el PDF sale de la impresión del navegador), nota de avance y notificaciones.

## Validación del comité por rondas · P2 (15-dic-2026)

Reemplaza la validación simple por sección del 14-dic (la tabla `entregables.observacion` queda solo como historia).

- **Abrir**: en la versión publicada (`/informe/[id]/v/[n]`) el PM elige secciones, pregunta guía por sección y plazos (propuestos: 5 y 10 días hábiles; las pausas del proyecto no cuentan). Integrantes = usuarios del cliente con rol «comité» al abrir. Una ronda en curso por entregable; con la ronda abierta no se publica otra versión.
- **Comité** (`/portal/[codigo]/validacion/[ronda]`, pensada para el teléfono): veredicto por sección (valida · con ajustes · no valida), «Anotar» en cada bloque (la nota guarda el id estable del bloque, el extracto y la versión), nota de sección, resumen antes de enviar. Notas privadas hasta enviar. La base rechaza: enviar sin veredicto en todas las secciones, «con ajustes»/«no valida» sin nota, y editar lo enviado (probado por RPC directa).
- **UCAB** (`/p/[codigo]/validacion/[ronda]`): matriz sección × integrante, notas con respuesta (se incorpora · no se incorpora con motivo · requiere consulta), reabrir lo enviado por una integrante, cancelar con motivo, resumen ejecutivo.
- **Cierre**: todo «valida» → se cierra validada con la misma versión. Con ajustes → se congela y publica la versión siguiente (pasa la guardia) y la ronda pasa a confirmación: el comité ve las diferencias solo en las secciones con ajustes (bloques cambiados, nuevos y quitados, emparejados por id) y pulsa «Confirmo», que exige haber entrado hace menos de 30 minutos (si no, recibe un enlace al correo y vuelve a la ronda). Con todas las confirmaciones la ronda se cierra sola. Alguna «no valida» → se cierra como no validada y se abre otra ronda con la versión corregida.
- **Acta** (pantalla imprimible y Word): versión, huella, integrantes con fechas, matriz, consolidado, notas y respuestas, resumen ejecutivo, historial (de `auditoria.evento` con objeto `ronda`). **Paquete para Presidencia** (Word: acta + entregable validado) para enlace y comité, en la bitácora de descargas.
- El **lector** ve un entregable y su acta solo cuando la ronda cerró validada. El Word del cliente (D9) se habilita con la versión validada por una ronda.
- Prueba de punta a punta (`scratchpad/pw/b9.js`): 3 integrantes y un lector temporales, borrados al terminar; diferencias v1→v3 con un bloque cambiado: 1 marcado, 0 falsos.
- Fuera por ahora: recordatorios por correo (Resend), notas dictadas, registro en mesa a nombre de una integrante (Fase 2), quórum parcial (pregunta abierta 4: hoy deben emitir todas).

## Lector de la transcripción y hallazgos desde la cita (15-dic-2026)

- `/p/[codigo]/entrevistas/[ent]/transcripcion` (botón «Leer la transcripción y crear hallazgos» en la entrevista, cuando la ingesta está mapeada): todas las frases con minuto y hablante (S1, S2…; la persona entrevistada resaltada), con la máscara de nombres; búsqueda sin tildes con resaltado y filtro por hablante. Se elige una frase o un tramo seguido (Mayús + clic) y «Crear hallazgo con esta cita» abre el formulario con la entrevista, el minuto y la cita precargados; con hasta 3 frases se ancla al segmento (la base comprueba contra ese segmento y sus vecinos), con más, por minuto (±90 s). Cada frase muestra los hallazgos que ya la citan.
- La cita se guarda como se ve (con [Persona] / [Consultor]): `evidencia.verificar_cita()` salta esos marcadores al comprobarla (migración `20261215080000_cita_marcadores.sql`).
- PostgREST entrega como mucho 1000 filas por consulta: la transcripción y la dotación por unidad se leen por páginas (`range`). Quedan con `limit()` alto, sin paginar, consultas que hoy están lejos del tope (comités, niveles de aprobación, asignaciones del informe): paginar si crecen.
- Estado de CCC al 15-dic: 6 entrevistas revisadas, **0 hallazgos** (las minutas se cargaron a mano, sin hallazgos propuestos, y la IA no tiene clave). E06: área puesta el 15-dic (Oficialía de Cumplimiento, según su minuta); falta la fecha, que no está en la grabación ni en la minuta (preguntada a Gabriel). El PDF huérfano del bucket `evidencia` (guardado como `.json` el 3-dic) se borró el 15-dic por orden de Gabriel, con registro en la auditoría.

## Organigrama e indicadores de estructura (15-dic-2026)

- `/p/[codigo]/organigrama` (menú Diseño → Organigrama), armado desde `org.unidad` (no se copia nada: lo que se corrige en Unidades se ve aquí). Dibujo propio en SVG (`src/lib/organigrama.ts`, sin librerías): arriba las unidades a lo ancho; desde el nivel «apilar» (sugerido: el primero cuyo nivel siguiente tiene más de 30 unidades; se cambia en pantalla) los dependientes se apilan con sangría. Plegar y desplegar, buscar, ver una sola rama, zoom y arrastre, ficha lateral (ruta, reportes directos, dependientes, cargos descritos) y descarga en PNG y SVG con leyenda y pie «Uso interno». Color por tipo de unidad en el orden del catálogo (8 colores; el resto en gris).
- Indicadores: V-E3 tramo de control (histograma con la banda objetivo y listas de unidades por debajo y por encima) y V-E4 profundidad por rama (bajo la unidad de la cúpula con más dependientes directos). Criterios en `config.estructura` (`tramo` [4, 7] por defecto, `tipos_staff` que no suman al tramo, `profundidad_max` opcional), editables por la PM al pie de la página.
- CCC con los criterios por defecto: 16 de 86 unidades con dependientes dentro de 4–7, 69 por debajo (45 con 2 reportes) y 1 por encima (Presidencia Ejecutiva, 13). Secretaría y Oficialía cuentan como línea mientras no se marquen como staff.
- Sin dotación en las cajas: hoy solo hay rotación y vacantes de pocas unidades; entra con el conteo de personal. Falta: escenarios (declarado / real / propuesto, F2), llevar el organigrama al informe como vista viva y exportarlo en PDF.
- **Organigrama en el informe (15-dic)**: vista `organigrama` en `VISTAS`, con parámetro `escenario` (`actual` o el id de un escenario que no sea hipótesis ni descartado). `src/lib/organigrama-informe.ts` arma el dibujo (tres primeros niveles + camino hasta cada cambio, apilado desde el nivel que deja ≤ 6 cajas por fila) y una tabla de indicadores; `TablaDato.dibujo` guarda el SVG y las piezas del plano y se congela con la versión. Pantalla y portal pintan el SVG (`svgSeguro`); Word lo inserta como SVG con PNG de respaldo (resvg con Geist incrustada en `src/lib/fuentes-png.ts`: Netlify no tiene fuentes y sharp sacaba el texto en cuadros); el PDF lo dibuja con texto real (pdf-lib), a la escala que quepa en una página. La guardia revisa también los nombres de las cajas. Prueba: `scratchpad/pw/b20.js` (crea escenario y entregable; borra ambos y repone contadores).

## PDF con marca de agua (15-dic-2026)

- Se arma en el servidor con `pdf-lib` (`src/lib/pdf.ts`), sin navegador: texto real, seleccionable y buscable; fuentes estándar (Helvetica), sin archivos que empaquetar. Tablas, hallazgos con citas atribuidas, listas y negritas; portada, contenido, encabezado y «Página n de m».
- Marca por estado (spec-portal §4.4): sin publicar «BORRADOR · USO INTERNO»; publicada sin validar «BORRADOR PARA VALIDACIÓN»; retirada «VERSIÓN NO VIGENTE»; validada por una ronda, sin diagonal y con «Versión validada por el comité directivo el …» en el pie. El acta de una ronda abierta lleva «BORRADOR».
- Pie de cada página: confidencial (o uso interno para el equipo), cliente, versión, quién descargó, cuándo e **ID de la bitácora** (`entregables.descarga`, formato `pdf`).
- Rutas: equipo `/p/[codigo]/informe/[id]/v/[n]/pdf` y `/p/[codigo]/validacion/[ronda]/pdf[?paquete=1]`; portal `/portal/[codigo]/informe/[pub]/pdf` y `/portal/[codigo]/validacion/[ronda]/pdf[?paquete=1]`. En el portal «Imprimir» pasó a «Descargar PDF» (imprimir la pantalla no lleva marca). El lector baja el paquete en PDF cuando la ronda cierra validada; el Word sigue solo para enlace y comité.
- Caracteres fuera de WinAnsi (flechas, ≥) se cambian por equivalentes al escribir el PDF.

## Altas y cargas en ventana (15-dic-2026)

Toda alta o carga se abre con un botón arriba, junto al título de la pantalla, y el formulario va en una ventana (`src/components/Modal.tsx`, `<dialog>` nativo: Esc, ✕ o tocar fuera la cierran; al enviar se cierra y el aviso sale en la página). `?nuevo=1`, `?nueva=1` o venir de una alerta la abren sola. Pantallas: entrevistas, hallazgos, dudas, guiones (guion, bloque, preguntas del bloque), preguntas guía, informe (entregable, sección, abrir ronda), unidades (agregar, cargar varias, probar nombres), documentos (subir, requerimientos), calendario (hito, fase), catálogos, gobierno (comités, niveles), ficha (área, copiar de otro proyecto) y usuarios. Siguen en línea lo que se edita en su sitio: alias, ejecutores de procesos, «Agregar contenido» de cada sección del informe y las pantallas de importación. Pantalla nueva con alta = usar `Modal`.

## Diagnóstico visual (15-dic-2026)

`/p/[codigo]/diagnostico` (menú Diagnóstico; coordinación no entra): los visuales de M5 que faltaban, calculados en `src/lib/diagnostico.ts`.
- **Flujo fuente → dimensión → tipo** (Sankey, `src/components/FlujoDiagnostico.tsx`): cada banda es una cita, coloreada por la dimensión en el orden fijo de la paleta; fuente por entrevista o por área; tooltip, resalte al pasar el cursor y vista en tabla.
- **Tensiones recurrentes**: hallazgos (sin fortalezas) ordenados por fuentes distintas que los sostienen (entrevistas y documentos en barra apilada), luego áreas e impacto; los 15 primeros.
- **Mapa de citas hallazgo × entrevista**: intensidad = citas, con minutos en el tooltip; la fila de totales marca en ámbar la entrevista que no sostiene ningún hallazgo.
Filtros: propuestos y validados o solo validados, más el filtro global de área y dimensión. Los títulos pasan por la máscara. El mapa de calor área × dimensión sigue en Hallazgos. Prueba: scratchpad `pw/b16.js` crea 10 hallazgos con `crear_hallazgo`, los borra y repone el contador `hallazgo`.

## Escenarios de estructura · F4 (15-dic-2026)

Decisión de Gabriel (15-dic): la estructura actual sigue en `org.unidad` sin cambios; cada escenario es una copia aparte que se compara por `ref` (no se agregó `escenario_id` a las tablas existentes, a diferencia de `spec-datos.md` §1.2). Migración `20261215090000_f4_escenarios.sql`:
- `org.escenario` (PROP-A, PROP-B… con la serie `escenario` de `core.contador`; base = actual u otro escenario; estados borrador → en revisión → congelado / descartado), `org.escenario_unidad` (copia con `ref` = id de `org.unidad`; FK compuesta del superior dentro del mismo escenario; anti-ciclo) y `org.escenario_cambio` (registro con motivo).
- Todo cambio pasa por una función: `escenario_crear` (security definer con verificación de rol: copiar 229 filas con la RLS fila a fila superaba el límite), `escenario_editar`, `escenario_mover`, `escenario_crear_unidad`, `escenario_fusionar` (los dependientes pasan a la que absorbe), `escenario_eliminar` (los dependientes suben) y `escenario_estado` (congelar, descartar y reabrir: PM). Congelado o descartado = un disparador rechaza cambios.
- Pantallas: `/escenarios` (tablero Actual vs cada escenario con semáforo: niveles, tramo fuera de banda, tipos sin catálogo, cambios) y `/escenarios/[id]` (organigrama del escenario con marcas Nueva/Movida/Renombrada/Absorbe/Cambia de tipo, acciones en la ficha con su ventana y motivo, «Comparar con» el actual u otro escenario, diferencias agrupadas y registro de cambios). La comparación sigue las fusiones del escenario y de los escenarios de los que se copió (`src/lib/escenarios.ts`).
- Prueba: scratchpad `pw/b17.js` (crea A, cinco cambios, B desde A, congela, tablero, 390 px; borra todo y la serie `escenario`).
- Falta del plan M13: mesas de trabajo (paquete, modo presentación, decisiones que aplican cambios al escenario) y vista lado a lado de dos organigramas.

## Mesas de trabajo y decisiones · M13, primera entrega (15-dic-2026)

- `/p/<código>/mesas`: mesas (M-1, M-2…) con fecha en hora de Caracas, objetivo, lugar y hito; KPIs (abiertas, acordadas, por aplicar, escalan); registro de decisiones con filtros por clase, estado y mesa; hoja «Decisiones que eleva el comité» (R-ME-05).
- `/p/<código>/mesas/<id>`: guion de vistas (texto, organigrama de un escenario, diferencias entre escenarios, tablero, pregunta de decisión), con minutos, nota de quien presenta y orden; decisiones con opciones (pros, contras, escenario que la representa), recomendación del equipo, resultado, criterio del comité y hallazgos que la motivan. Estados de la mesa: en preparación → lista → en curso → cerrada (con minuta, que se muestra enmascarada).
- **Aplicar** (R-ME-01): solo el PM y solo una decisión acordada. `entregables.aplicar_decision()` crea una versión nueva del escenario elegido (sugiere el de la opción elegida) con `origen_decision`; el de partida no cambia. Un trigger impide marcar una decisión como aplicada por fuera de esa función.
- `/presentar/<código>/<mesa>` (fuera del Shell): ventana de quien presenta (vista, temporizador por vista y de la mesa, nota, siguiente, checklist de decisiones, resultado de la decisión en pantalla y captura rápida de acuerdo/acción/pendiente con R y Ctrl+Enter, anclada a la vista) y «Abrir proyección» (`?modo=proyeccion`, solo la vista; F pantalla completa). Se sincronizan por `BroadcastChannel` en el mismo navegador; la proyección se refresca al registrar. La proyección no muestra notas ni hallazgos; los textos pasan por la máscara.
- Tablero de escenarios compartido: `src/lib/escenarios-tablero.ts` + `src/components/TableroEscenarios.tsx` (lo usan Escenarios y la presentación).
- Prueba e2e: `scratchpad/pw/b18.js` (crea escenario, mesa, guion, presenta con proyección, registra, aplica y cierra; borra todo y las series `mesa`, `decision`, `escenario`).

### Segunda entrega (15-dic-2026)

- **Hipótesis de sesión** (rama): desde la presentación, «Nueva hipótesis» copia un escenario como `HS-n` (`org.escenario.rama = true`, `mesa_id`). Se edita en su página como cualquier escenario, con marca de agua «Borrador de sesión» y comparada por omisión con el escenario del que nace; no entra al tablero ni a los selectores. Cada cambio avisa a la proyección (BroadcastChannel) y se ve al momento; «Proyectar» / «Volver al guion» desde la ventana de quien presenta. El PM la convierte en escenario (`escenario_promover`, toma el siguiente `PROP-x`) o la descarta.
- **Minuta al comité** (R-ME-03): con la mesa cerrada, el PM la publica tras la guardia de publicación (minuta + registro como los verá el cliente; un código de entrevista bloquea, los nombres del directorio piden confirmar) con un plazo (por omisión, 3 días hábiles). Publicada no se edita ni se reabre la mesa; se retira solo si nadie respondió. En el portal (`/portal/<código>/mesas`, comité y enlace; pestaña «Mesas» con pendientes) se ve la minuta y lo registrado, sin hallazgos ni recomendaciones; lo sensible, solo el comité. El comité responde valida / con ajustes / no valida (comentario obligatorio si no valida tal cual), con sesión reciente como en la validación; lo enviado no se edita. Vencido el plazo, vale lo registrado.
- **Respaldo en PDF**: `/presentar/<código>/<mesa>?modo=imprimir`, una lámina horizontal por vista (organigramas como SVG fijo con tres niveles abiertos y el camino a cada cambio), sin notas de quien presenta; «Imprimir o guardar PDF».
- **Lado a lado**: en un escenario, «Comparar con» + «Lado a lado»: los dos organigramas (`Organigrama compacto`) con encuadre compartido (casilla para desligarlos); el lado «antes» marca lo que sale, se fusiona o se mueve.
- Prueba e2e: `scratchpad/pw/b19.js` (crea usuario de comité temporal; borra todo, series `escenario`, `rama`, `mesa`, `decision`).

## Datos de prueba

Borrados el 14-dic-2026 (proyectos PRB y TST, sus clientes y los usuarios `prueba.*`). Para volver a probar reglas con `.prueba/` hay que crear usuarios temporales y borrarlos al terminar.

## Pendientes conocidos

- Notificaciones (correo y en la app) esperan a Resend.
- Cobertura de preguntas, extracción de hallazgos y la propuesta de matriz con IA (`matriz`) esperan la API key de Anthropic (secreto `ANTHROPIC_API_KEY` en Supabase; modelo en `MODELO_MATRIZ`, por defecto `claude-opus-5-5`).
- Procesos: la matriz de CCC está toda en propuesta; la confirma el equipo. Los mapas en PDF se cargan como lista (no hay lector de diagramas).
- Informe: el PDF sale de la impresión del navegador (sin marca de agua por descarga); el Word usa una plantilla neutra hasta recibir la de UCAB. Falta redactar con IA (espera la clave). CCC no tiene todavía usuarios del cliente: para que el comité revise hay que crearlos en Usuarios con el rol «Comité validador».
- La vista en teléfono del admin no se probó en un dispositivo real.
- Rotar el token de Supabase usado en la configuración inicial y la contraseña de Gabriel enviada por Telegram.
- Cargos: los PDF escaneados (sin texto) no se leen; falta OCR.
- Dotación: falta el Excel del conteo de personal (plazas autorizadas/ocupadas por unidad y cargo); el importador ya lo admite. La rotación declarada (2,5 %) frente a la calculada (6,12 %) ya está en alertas: confirmar con el cliente qué mide su indicador.
- Gestión: los 26 proyectos PMO 2026 no traen nombre (pedirlo); referentes y condicionantes sin cargar (el benchmark es un documento propio, no del cliente); la bandeja creció con los nombres de cartera, normativa y demanda (89 pendientes).
- Bandeja de CCC: 16 nombres de las descripciones (gerencias y coordinaciones escritas distinto o que no están en el organigrama) y 4 de las tablas, por decidir por el equipo.
- Las minutas manuales de CCC mencionan por nombre a los entrevistados (se ocultan en pantalla) y el resumen de CCC-E03 es copia del de CCC-E02: hay que reescribirlo.
