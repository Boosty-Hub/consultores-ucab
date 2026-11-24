# Especificación del Portal del Cliente — Plataforma Consultores UCAB

**Versión:** 0.1 · 23-nov-2026 · borrador para decisión del dueño
**Módulos del plan que desarrolla:** M11 Portal del cliente y la parte cliente de M9 Validación con el comité (ver `docs/plan-plataforma.html`, secciones *Usuarios y accesos*, *M9* y *M11*).
**Primer cliente:** Consorcio Credicard (CCC). Todo lo que aquí se dice de CCC se configura por proyecto: el portal es multi-cliente desde el día 1.
**Patrones heredados:** Rower (`validadores_tobe`, `validaciones_tobe`, `notas_tobe`, notas que se publican al enviar, `registrado_por`, `historial`, enlaces opacos con caducidad y revocación) e Iberia (matriz rol × recurso × acción que se aplica dos veces —app y RLS—, `/entrar/[token]` que no dice por qué falla, lectura del informe por secciones con índice lateral).

---

## 0. Decisiones heredadas y flancos que esta especificación cierra

| Tema | Lo que ya está decidido | Lo que esta especificación añade |
|---|---|---|
| Espacios | Admin solo para consultores UCAB; portal para el cliente. | El portal lee **solo** del esquema `portal` (copias congeladas). Una cuenta de cliente no tiene permisos sobre `evidencia`, `org`, `procesos` ni `entregables`. |
| Contenido | Entrevistas, minutas, transcripciones, notas internas y «lectura del equipo» nunca se publican. | Una **guardia de publicación** que bloquea códigos de entrevista, marcas de tiempo, nombres propios y términos prohibidos por las reglas de discurso antes de congelar. |
| Gobierno CCC | Enlace único: VP de Arquitectura Empresarial. Comité directivo: VP de Arquitectura Empresarial + VP de Estrategia y Eficiencia Digital + VP Ejecutiva de Talento Humano. Valida todo y presenta a Presidencia. Las VPs de área no revisan. | No existe rol de «revisor de área». La enlace es a la vez integrante del comité. Presidencia entra como lectora y ve solo lo validado. |
| Discurso | Confidencialidad estricta; nunca hablar de reducción de personal ni de desaparición de áreas; el marco estatutario no cambia. | Vocabulario controlado en visores (sin «elimina», sin rojo para variaciones de dotación), umbral de agregación en dotación y correos sin contenido. |
| IA | Claude no está disponible oficialmente en Venezuela. | El portal **no expone funciones de IA** a usuarios del cliente. Todo texto asistido por IA se redacta y revisa en el admin antes de publicarse. |

**Inconsistencia del plan a resolver:** M3 dice «el cliente sube por el portal» desde el sprint 0, pero M11 está en el sprint 3. Esta especificación adelanta solo la pieza de solicitudes de documentos (fase P0). Hasta que exista, la coordinación UCAB carga los archivos que la enlace envía por correo.

---

## 1. Objetivo y principios

### 1.1 Objetivo

Dar al cliente un lugar único, seguro y visual donde:

1. Ve cómo avanza el proyecto (fase, hitos, próximos pasos) sin pedir un reporte por correo.
2. Consulta y descarga los entregables que el equipo publicó, en su versión vigente y en las anteriores, con las diferencias entre ellas.
3. Explora en pantalla, sin poder editarlos, el organigrama, el mapa de procesos y la dotación agregada que se publicaron.
4. Entrega los documentos que el equipo le pidió, bloque por bloque.
5. Valida los entregables en comité, sección por sección, deja notas, recibe respuesta de UCAB y cierra con un acta descargable que el comité lleva a Presidencia.

### 1.2 Qué ve el cliente

| Ve | Condición |
|---|---|
| Estado del proyecto (fase, semana, hitos, nota de avance) | Publicado por el PM. |
| Cronograma con línea base y reprogramaciones | Publicado por el PM. |
| Entregables y sus versiones (visor, PDF, DOCX, diferencias) | Cada versión publicada, según el rol (`visible_para`). |
| Organigrama actual y propuesto, mapa de procesos, dotación agregada | Solo el escenario y la versión que se publicaron. |
| Solicitudes de documentos y lo que su organización subió | Siempre, para su proyecto. |
| Validación: sus veredictos, sus notas, las notas enviadas del resto del comité y las respuestas de UCAB | Solo integrantes del comité (y la enlace). |
| Su propio historial de accesos y descargas | Siempre. |

### 1.3 Qué nunca ve el cliente

| Nunca | Cómo se garantiza |
|---|---|
| Entrevistas, audios, JSON, transcripciones, minutas, fichas de registro, «lectura del equipo» | Viven en el esquema `evidencia` y en el bucket privado de evidencia. El rol de cliente no tiene `usage` sobre ese esquema ni política de Storage sobre ese bucket. |
| Hallazgos con su cita y su fuente | Se publican solo como texto del entregable ya redactado. Sin códigos `CCC-E03`, sin marcas `[00:23:10]`. |
| Borradores, versiones en revisión interna, escenarios no publicados | Solo existen en las tablas vivas del admin. El portal no las lee. |
| Nombres de personas entrevistadas, del especialista externo del equipo o de terceros | La guardia de publicación lo detecta; el equipo UCAB visible al cliente se elige a mano. |
| Actividad de otros usuarios del cliente (quién descargó qué) | La bitácora solo la lee UCAB. Cada usuario ve solo la suya. |
| Cifras de dotación por unidad pequeña | Umbral de agregación (sección 3.8). |

### 1.4 Principios de diseño

1. **Primero el resumen, después el detalle.** Cada pantalla abre con indicadores que responden «¿cómo vamos?» y permite bajar al documento.
2. **Mucha información visual, cero ruido.** Gráficos con datos reales del snapshot publicado, con tooltip y tabla alternativa accesible. El estado se lee por forma y color (pastilla, punto, franja), nunca solo por color.
3. **Lo publicado es inmutable.** Lo que el cliente vio el martes es exactamente lo que verá el viernes, salvo que UCAB publique una versión nueva o retire la anterior, y ambas cosas quedan registradas.
4. **Tono institucional, primera persona del plural.** «Publicamos la versión 2 del informe diagnóstico». Sin adjetivos de venta, sin frases que anuncien honestidad. Las variaciones se describen con neutralidad («variación», «cambia de adscripción», «se integra en»).
5. **El cliente nunca edita contenido.** Solo valida, anota, sube documentos e invita (si su rol lo permite).
6. **Móvil de primera clase para leer y validar.** Las VPs revisarán desde el teléfono; los visores densos tienen versión móvil propia, no una versión encogida.
7. **La IA propone, las personas deciden.** No aparece en el portal; el texto que el cliente lee ya fue revisado por el equipo.

---

## 2. Roles del cliente y matriz de permisos

### 2.1 Roles

Los roles son **por proyecto** y **acumulables**: una persona puede ser enlace y comité a la vez (es el caso de la VP de Arquitectura Empresarial en CCC). Viven en `portal.miembro(proyecto_id, perfil_id, roles[])`, que solo escribe UCAB; nunca en `user_metadata` (lección de Rower: el usuario podría ascenderse solo).

| Rol | Quién en CCC | Para qué |
|---|---|---|
| **Enlace** | VP de Arquitectura Empresarial (única) | Contraparte operativa: agenda, documentos, avances, primeros entregables. Coordina al comité y su cierre. |
| **Comité validador** | Las 3 VPs del comité directivo | Revisan y validan cada entregable por sección, dejan notas, confirman el cierre. |
| **Lector** | Presidencia (y quien el comité autorice) | Consulta y descarga lo **validado**. No comenta ni valida. |
| **Colaborador documental** | Persona del equipo de la enlace que reúne y sube archivos | Ve y responde solo las solicitudes de documentos de los bloques que se le asignan. No ve entregables. |

No hay rol para las VPs de área: por decisión del comité no revisan propuestas. Si el comité pide una revisión puntual con un área, UCAB la gestiona fuera del portal o crea un lector temporal con alcance a una sola publicación y caducidad corta.

### 2.2 Matriz rol × permiso

`✔` permitido · `◐` permitido con alcance limitado (ver nota) · `—` no permitido.

| Permiso | Enlace | Comité | Lector | Colaborador |
|---|:-:|:-:|:-:|:-:|
| **Ver** inicio, cronograma, nota de avance | ✔ | ✔ | ◐ (1) | — |
| **Ver** entregables en validación | ✔ | ✔ | — | — |
| **Ver** entregables validados | ✔ | ✔ | ✔ | — |
| **Ver** visores (estructura, procesos, dotación) | ✔ | ✔ | ◐ (2) | — |
| **Ver** solicitudes de documentos | ✔ todas | ◐ (3) | — | ◐ bloques asignados |
| **Descargar** PDF | ✔ | ✔ | ✔ validados | — |
| **Descargar** DOCX | ◐ (4) | ◐ (4) | — | — |
| **Descargar** acta de validación | ✔ | ✔ | ✔ | — |
| **Comentar** (notas ancladas fuera de una ronda) | — | — | — | — |
| **Comentar** (notas dentro de una ronda de validación) | ✔ | ✔ | — | — |
| **Validar** (emitir veredicto por sección) | ✔ (5) | ✔ | — | — |
| **Confirmar cierre** de una ronda | ✔ | ✔ | — | — |
| **Subir** documentos solicitados | ✔ | — | — | ✔ bloques asignados |
| **Marcar «no existe» / «entrega física»** | ✔ | — | — | ◐ propone, la enlace confirma |
| **Invitar** colaborador | ✔ | — | — | — |
| **Invitar** lector | ◐ solicita, el PM aprueba | ◐ solicita, el PM aprueba | — | — |

Notas:
1. El lector ve fase, hitos y entregables validados; no ve la nota de avance semanal (es de trabajo).
2. El lector ve solo escenarios incluidos en un entregable **validado**. El escenario propuesto en validación no llega a Presidencia antes de que el comité lo cierre: el comité es quien presenta.
3. El comité ve el resumen de cobertura documental (barras por bloque), no el detalle ni los archivos.
4. DOCX solo después de validado y si el PM lo activa para esa publicación (pregunta abierta 2). Un DOCX es editable y circula fuera del control del portal.
5. La enlace valida en su calidad de integrante del comité, con el mismo peso que las otras dos.

**Regla de comentarios:** el cliente no tiene un hilo de comentarios abierto sobre lo publicado. Toda observación entra por una ronda de validación, con estado y respuesta. Así no se acumulan comentarios sin dueño ni se abre una conversación paralela al comité. Para lo operativo (agenda, logística) sigue el canal habitual con la enlace.

### 2.3 Permisos del lado UCAB sobre el portal

| Acción | Socio/Admin | PM | Consultor | Coordinación |
|---|:-:|:-:|:-:|:-:|
| Proponer una publicación | ✔ | ✔ | ✔ | — |
| Aprobar revisión interna | ✔ | ✔ | — | — |
| Publicar / retirar | ✔ | ✔ | — | — |
| Segunda firma en publicaciones sensibles (estructura propuesta, dotación) | ✔ | — (es la primera) | — | — |
| Abrir ronda de validación, responder notas (secretaría técnica) | ✔ | ✔ | ◐ responde notas de su sección, el PM confirma | — |
| Gestionar miembros e invitaciones del cliente | ✔ | ✔ | — | ◐ colaboradores |
| Aceptar documentos subidos | ✔ | ✔ | ✔ | ✔ |
| Ver bitácora y métricas de uso | ✔ | ✔ | — | ◐ solo documentos |

La regla vive dos veces y dice lo mismo, como en Iberia: `portal.puede(proyecto, recurso, accion)` en la base (usada en la RLS) y `puede()` en `lib/portal/permisos.ts` (usada por `requerirPermiso` en páginas y server actions). Una prueba automática recorre la matriz con una cuenta por rol y compara ambas.

---

## 3. Mapa de pantallas

Rutas bajo `/portal`. `[p]` es el código opaco del proyecto (no el nombre del cliente).

```
/portal/acceso                      entrar (correo → código / enlace)
/portal/invitacion/[token]          aceptar invitación
/portal                             selector de proyectos (si tiene más de uno)
/portal/[p]                         inicio del proyecto
/portal/[p]/cronograma
/portal/[p]/entregables
/portal/[p]/entregables/[id]/v/[n]  visor de una versión
/portal/[p]/entregables/[id]/comparar?de=1&a=2
/portal/[p]/visores/estructura
/portal/[p]/visores/procesos
/portal/[p]/visores/dotacion
/portal/[p]/solicitudes
/portal/[p]/validacion
/portal/[p]/validacion/[ronda]
/portal/[p]/descargas
/portal/notificaciones
/portal/perfil
```

Navegación: barra superior con identidad UCAB (y co-marca opcional), selector de proyecto, campana y menú de usuario. Menú lateral con las secciones que el rol puede abrir; las que no, **no aparecen** (no se muestran deshabilitadas). En móvil, barra inferior con 4 accesos: Inicio · Entregables · Validación (o Solicitudes, según rol) · Más.

---

### 3.1 Acceso (enlace mágico / código + segundo factor)

| Aspecto | Detalle |
|---|---|
| **Propósito** | Entrar sin contraseña, con un correo previamente invitado, y con un segundo factor para quien valida. |
| **Contenido** | Campo de correo; texto: «Te enviaremos un código de acceso a tu correo». Pantalla de código de 6 dígitos con reenvío tras 60 s. Si el rol lo exige, pantalla de segundo factor (TOTP). Primer ingreso: aceptación del aviso de confidencialidad y uso del portal (se guarda fecha y versión del aviso). |
| **Por qué código además de enlace** | Los filtros de correo corporativo suelen abrir los enlaces para analizarlos y pueden consumir un enlace mágico de un solo uso antes que la persona. El correo lleva **las dos cosas**: el código y un enlace que abre una página con un botón «Entrar» (el token solo se consume al pulsar, nunca con un GET). Se prueba con el correo real del cliente antes de salir a producción. |
| **Segundo factor** | TOTP (app autenticadora) obligatorio para enlace y comité; opcional para lector y colaborador (pregunta abierta 1). Códigos de respaldo descargables al activarlo. |
| **Visuales** | Ninguno; pantalla sobria con la marca. |
| **Acciones** | Pedir código · ingresar código · activar TOTP · aceptar aviso. |
| **Mensajes de error** | Un correo no invitado recibe el mismo mensaje que uno invitado («Si el correo tiene acceso, recibirás un código»): la pantalla no revela quién tiene cuenta. Igual que `/entrar/[token]` de Iberia, una invitación vencida, revocada o inventada da el mismo mensaje. |
| **Límites** | 5 códigos por correo por hora; bloqueo temporal tras 5 códigos errados; todo queda en bitácora. |
| **Estado vacío** | No aplica. |
| **Móvil** | Campo de código con `autocomplete="one-time-code"` para que el teléfono lo proponga desde el correo o SMS. |

---

### 3.2 Inicio del proyecto

| Aspecto | Detalle |
|---|---|
| **Propósito** | Responder en 10 segundos: ¿en qué fase estamos, qué viene, qué me toca hacer a mí? |
| **Contenido** | Encabezado: nombre del proyecto, fase actual, «semana 6 de 16» (las semanas de pausa no cuentan y se indican). Bloque «Lo que te toca» (pendientes del usuario). Indicadores. Barra de fases. Próximos pasos. Nota de avance semanal. Equipo UCAB visible al cliente. |
| **Indicadores (fila de 4 a 5 tarjetas)** | 1) Semana del proyecto y días al próximo hito. 2) Hitos cumplidos / totales del cronograma publicado. 3) Entregables: publicados · en validación · validados. 4) Documentos solicitados: recibidos / total (solo enlace). 5) Validación abierta: secciones pendientes del usuario y días al plazo (solo comité). |
| **Visuales** | **Barra de fases horizontal** (16 semanas): Fase 1 entrevistas y documentos, franja rayada «pausa 21-dic a 8-ene», Fase 1 informe con rombo en el hito del informe diagnóstico, Fase 2 mesas con el comité; línea vertical «hoy». **Mini barras apiladas** de documentos por bloque A–F (recibido / parcial / no existe / pendiente), con enlace a Solicitudes. **Anillo de validación** por entregable en curso: secciones validadas, con ajustes, sin validar, pendientes. **Conteo agregado de entrevistas realizadas / previstas** (solo número, sin áreas, códigos ni fechas; activable por proyecto). |
| **Próximos pasos** | Los 3 próximos hitos del cronograma publicado, con fecha y responsable por organización («UCAB», «Consorcio»), nunca por persona del cliente. |
| **Nota de avance** | Texto breve que el PM publica cada semana (lo hecho, lo que viene, lo que necesitamos del cliente). Se redacta en el admin, pasa la guardia de publicación y queda versionada. Historial plegable de notas anteriores. |
| **Acciones** | Abrir pendiente · ir a entregable · ir a solicitudes · descargar la última nota de avance en PDF. |
| **Estados vacíos** | Sin cronograma publicado: «El cronograma se publicará al cierre de la semana de arranque». Sin entregables: tarjeta con el primer entregable previsto y su fecha. Sin pendientes del usuario: «No tienes acciones pendientes». |
| **Móvil** | Indicadores en carrusel de 2 columnas; barra de fases desplazable horizontalmente con «hoy» centrado; «Lo que te toca» arriba de todo. |

---

### 3.3 Línea de tiempo y cronograma

| Aspecto | Detalle |
|---|---|
| **Propósito** | Ver el plan completo, qué se cumplió y qué se movió, con su motivo. |
| **Contenido** | Gantt por fases y actividades de cara al cliente (no las internas: el plan de entrevistas detallado no se publica). Hitos con estado. Registro de reprogramaciones. |
| **Visuales** | **Gantt** semanal con: barras de línea base (gris claro) y barras reales (color de fase) superpuestas; rombos de hito (vacío = pendiente, lleno = cumplido, con borde ámbar = reprogramado); franja de pausa; línea «hoy». **Lista de hitos** con pastilla de estado. **Tabla de reprogramaciones**: hito, fecha anterior → fecha nueva, motivo redactado por UCAB, fecha del cambio. |
| **Acciones** | Filtrar por fase · ver detalle de hito (qué se entrega, quién valida) · exportar el cronograma en PDF (con marca de agua). Agregar hito al calendario (archivo .ics sin descripción sensible). |
| **Estados vacíos** | «El cronograma aún no se ha publicado». |
| **Móvil** | Se reemplaza el Gantt por una **lista vertical por semanas** con los hitos en tarjetas y la pausa como separador; el Gantt queda disponible en horizontal. |

---

### 3.4 Entregables y versiones

#### 3.4.1 Lista de entregables

| Aspecto | Detalle |
|---|---|
| **Propósito** | Todos los entregables del proyecto con su estado y su versión vigente. |
| **Contenido** | Tarjeta por entregable: tipo (informe diagnóstico, modelo propuesto, mapa global, estructura patrón), versión vigente, fecha de publicación, estado (pastilla: *en validación* índigo · *validado* verde · *versión anterior* gris · *retirado* tachado), número de secciones y páginas, enlace al acta si existe. |
| **Visuales** | **Franja de versiones** por entregable: puntos v1 → v2 → v3 sobre una línea con su fecha, coloreados por estado; el punto vigente resaltado. **Barra de validación** por secciones (apilada por veredicto) en los que están en ronda. |
| **Acciones** | Abrir visor · descargar PDF · comparar con la anterior. |
| **Estados vacíos** | «Aún no hay entregables publicados. El primero previsto es el informe diagnóstico (fecha del cronograma).» |
| **Móvil** | Tarjetas apiladas; la franja de versiones se reduce a «v3 · validado · 12-feb» con un desplegable. |

#### 3.4.2 Visor de una versión

| Aspecto | Detalle |
|---|---|
| **Propósito** | Leer el entregable en pantalla, con gráficos vivos, sin depender del PDF. |
| **Contenido** | Encabezado: título, versión, fecha, estado, marca «Confidencial». Hoja de lectura centrada (medida fija de lectura, como el informe de Iberia) e índice lateral «En esta sección» que sigue al lector desde pantallas anchas. Cada sección muestra, si está en ronda, su punto de estado de validación. Al pie, el historial de esta versión (publicada, enviada a validación, validada). |
| **Visuales** | Los gráficos del entregable se dibujan desde los **datos congelados** del snapshot (Recharts / ECharts), con tooltip y botón «ver como tabla». Organigramas y mapas embebidos abren el visor correspondiente en la misma versión. |
| **Acciones** | Descargar PDF · descargar DOCX (si aplica) · comparar · cambiar de versión (selector) · imprimir (genera el PDF con marca, no imprime la pantalla) · si es comité y hay ronda abierta: «Validar esta sección». |
| **Banner de versión no vigente** | «Estás viendo la versión 1. La vigente es la 3 (publicada el …)». |
| **Retirada** | «Esta versión fue retirada por UCAB el …». Sin contenido. |
| **Móvil** | Hoja de borde a borde; índice en un menú desplegable; gráficos a ancho completo con desplazamiento horizontal en tablas y cabecera fija. |

#### 3.4.3 Diferencias entre versiones

| Aspecto | Detalle |
|---|---|
| **Propósito** | Que el comité vea en un minuto qué cambió entre la versión que anotó y la nueva, sin releer todo. |
| **Contenido** | Resumen arriba: secciones cambiadas / sin cambio; párrafos añadidos, modificados, retirados; notas del comité que originaron cambios («incorporada en la sección 3»). Luego el detalle por sección. |
| **Visuales** | **Mapa de cambios**: una fila por sección con una barra proporcional a lo cambiado y chips de «nota incorporada». **Texto** en modo en línea (añadido subrayado verde, retirado tachado gris; no rojo) o lado a lado. **Tablas y gráficos**: tabla «valor anterior → valor nuevo» con la variación. **Organigrama**: comparador con marcas (ver 3.6). |
| **Cómo se calcula** | Siempre entre dos snapshots congelados, nunca contra datos vivos. Texto: diferencia por palabras dentro de cada bloque, emparejando bloques por su id estable. Estructuras: por id de unidad o proceso. |
| **Acciones** | Elegir versiones · saltar a la siguiente diferencia · descargar el informe de diferencias en PDF. |
| **Estados vacíos** | Versión 1: «Es la primera versión publicada». Sin cambios en una sección: se pliega con «sin cambios». |
| **Móvil** | Solo modo en línea; navegación «anterior / siguiente diferencia» fija abajo. |

---

### 3.5 Visores interactivos de solo lectura — principios comunes

- Muestran **solo el escenario y la versión publicados**, leídos del snapshot. Cada visor lleva arriba: escenario («Actual» o «Propuesto»), versión, fecha y estado.
- No hay edición, arrastre de nodos que persista, ni exportación de datos crudos (CSV/JSON). Se exporta una imagen o PDF con marca de agua.
- Vocabulario controlado de cambios: **nueva · cambia de adscripción · se integra en · cambia de denominación · sin cambio**. Nunca «elimina», «desaparece», «recorte».
- Toda unidad muestra su denominación respetando el marco estatutario vigente.

### 3.6 Visor de estructura (organigrama actual / propuesto)

| Aspecto | Detalle |
|---|---|
| **Propósito** | Recorrer la estructura publicada y, cuando hay propuesta publicada, compararla con la actual. |
| **Contenido** | Organigrama interactivo; ficha lateral por unidad: tipo (presidencia, VP ejecutiva, VP, gerencia…), carácter (negocio/staff), objetivo, responsabilidades, decisiones y comités en los que participa, y su marca de cambio en el propuesto. Sin nombres de ocupantes. |
| **Visuales** | **Organigrama** (React Flow) con zoom, colapso por rama, buscador y minimapa. **Comparador** actual ↔ propuesto: lado a lado o superpuesto, con marcas por forma y color (borde de acento = nueva; borde discontinuo = se integra o cambia de adscripción; etiqueta = cambia de denominación). **Tramos de control por nivel** (barras: cantidad de reportes directos por unidad de nivel 1 y 2). **Resumen de cambios** (contadores por tipo de marca). |
| **Acciones** | Expandir/colapsar · buscar unidad · alternar actual/propuesto/comparar · abrir ficha · exportar vista a PDF con marca. |
| **Estados vacíos** | «La estructura actual se publicará con el informe diagnóstico.» «Aún no hay estructura propuesta publicada.» |
| **Móvil** | El lienzo se reemplaza por un **árbol plegable en lista** (unidad → hijas) con su marca de cambio; la ficha se abre a pantalla completa; el comparador pasa a una lista de cambios agrupada por tipo. |

### 3.7 Visor del mapa de procesos

| Aspecto | Detalle |
|---|---|
| **Propósito** | Ver el mapa global publicado (actual o propuesto) y cómo se relaciona con unidades y sistemas. |
| **Contenido** | Mapa por niveles (macroproceso → proceso; subproceso si el proyecto lo tiene). Ficha: código, categoría, dueño (unidad, no persona), unidades participantes, sistemas que lo soportan, entradas y salidas. |
| **Visuales** | **Mapa tipo cadena de valor** en tres bandas (estratégicos, operativos, soporte) con macroprocesos como bloques. **Matriz proceso × unidad** (RACI resumido, celdas con letra y tono). **Matriz proceso × sistema** (heatmap: sin sistema, un sistema, varios sistemas) para ver huecos y duplicidades. **Flujo entre áreas** (sankey de unidad a unidad por procesos compartidos) si el entregable lo incluye. |
| **Acciones** | Bajar de nivel · filtrar por unidad o sistema · abrir ficha · exportar vista a PDF con marca. |
| **Estados vacíos** | «El mapa de procesos se publicará cuando el comité lo reciba.» |
| **Móvil** | Bandas apiladas en vertical con acordeones; las matrices se muestran con la primera columna fija y desplazamiento horizontal, o como lista «proceso → unidades». |

### 3.8 Visor de dotación agregada

| Aspecto | Detalle |
|---|---|
| **Propósito** | Mostrar la dotación actual y la aproximación proyectada del modelo propuesto, al nivel de agregación que el comité necesita para decidir, sin exponer a personas. |
| **Contenido** | Totales por VP ejecutiva y VP; familias y niveles de cargo patrón; personal externo estable como serie separada. Aviso fijo: «Aproximación de dotación asociada al modelo propuesto. No implica reclasificación, evaluación de personas ni decisiones sobre puestos». |
| **Visuales** | **Barras pareadas actual vs proyectado** por unidad (gris = actual, acento = proyectado). **Treemap** de dotación por unidad. **Pirámide de niveles** (actual a la izquierda, proyectado a la derecha). **Matriz familia × nivel** con conteos. |
| **Reglas de confidencialidad** | 1) **Umbral de agregación:** una unidad con menos de N personas (parámetro del proyecto, propuesto 5) se agrega en «otras unidades de la VP». 2) **Variación en color neutro:** la diferencia se muestra como número con signo y en el mismo tono para subir o bajar; sin rojo, sin flechas de alarma. 3) Sin nombres, cédulas, salarios ni cargos individuales. 4) Publicación con **doble firma** (PM + socio). 5) El lector solo lo ve dentro de un entregable validado. |
| **Acciones** | Alternar unidad / familia / nivel · ver como tabla · exportar a PDF con marca. |
| **Estados vacíos** | «La dotación agregada se publicará con la propuesta de estructura patrón.» |
| **Móvil** | Barras horizontales a ancho completo; el treemap se reemplaza por una lista ordenada con barra proporcional; la pirámide se mantiene (es legible en vertical). |

---

### 3.9 Solicitudes de documentos al cliente

| Aspecto | Detalle |
|---|---|
| **Propósito** | Que la enlace y su equipo sepan exactamente qué falta, lo entreguen en el portal y registren lo que no existe. |
| **Contenido** | Checklist por bloque (A estrategia y gobierno corporativo, B estructura y talento, C procesos de operación, D sistemas, E marco normativo y cumplimiento, F gobierno del proyecto). Cada ítem: descripción, fecha solicitada, fecha esperada, estado (**solicitado · recibido · parcial · no existe · entrega física**), archivos subidos con versión, comentario del cliente, respuesta de UCAB («recibido conforme», «falta tal anexo»). Condiciones de entrega visibles arriba: digital cuando sea posible, sin marcas de agua, sin identificadores institucionales y sin datos personales. |
| **Visuales** | **Barras apiladas por bloque** (recibido / parcial / no existe / pendiente). **Anillo de avance global**. **Línea de recepción acumulada** por semana frente a la fecha esperada. Puntos de estado por ítem. |
| **Acciones** | Subir uno o varios archivos (arrastrar o elegir) · casilla obligatoria antes de subir: «Confirmo que el archivo no tiene marcas de agua ni datos personales» · marcar «no existe» con comentario (la ausencia también es dato para el diagnóstico) · marcar «entrega física» con fecha · retirar un archivo **mientras UCAB no lo haya aceptado** · asignar bloques a un colaborador (enlace). |
| **Validaciones de carga** | Lista blanca de formatos (PDF, DOCX, XLSX, PPTX, CSV, imágenes), tamaño máximo por archivo, nombre saneado, hash SHA-256 para detectar duplicados. El archivo entra a un bucket de **cuarentena** (`portal-entrada`); la coordinación UCAB lo acepta y recién entonces pasa a evidencia. El análisis posterior (texto extraído, detección de datos personales por IA, hallazgos) ocurre en el admin y el cliente no lo ve. |
| **Estados vacíos** | «No hay solicitudes abiertas». Bloque sin ítems: no se muestra. |
| **Móvil** | Acordeón por bloque con contador; subida desde el teléfono (cámara para entregas en papel solo si el PM lo habilita, porque una foto suele traer datos personales). |

---

### 3.10 Validación por el comité

#### 3.10.1 Tablero de validación (`/validacion`)

| Aspecto | Detalle |
|---|---|
| **Propósito** | Ver todas las rondas (abiertas y cerradas) y lo que le falta a cada integrante. |
| **Contenido** | Tarjeta por ronda: entregable, versión, plazo, estado. Dentro: avance por integrante (identificado por su rol en el comité, no por nombre en la vista compacta) y por sección. |
| **Visuales** | **Matriz sección × integrante** con un punto por celda (gris pendiente, índigo borrador, verde valida, ámbar con ajustes, borde oscuro no valida). **Cuenta regresiva** de días hábiles al plazo (las pausas del proyecto no cuentan). **Tablero de notas por estado** (por revisar, se incorpora, no se incorpora, requiere consulta, confirmada). |
| **Acciones** | Entrar a la ronda · descargar acta de una ronda cerrada. |
| **Estados vacíos** | «No hay entregables en validación. Te avisaremos cuando enviemos uno.» |

#### 3.10.2 Ronda de validación (`/validacion/[ronda]`)

| Aspecto | Detalle |
|---|---|
| **Propósito** | Revisar el entregable sección por sección, emitir el veredicto, anotar y enviar. |
| **Contenido** | El visor del entregable en la versión de la ronda, con un **panel al pie de cada sección**: la pregunta guía de la sección, el veredicto (**valida · valida con ajustes · no valida**), las notas propias (borrador) y, una vez enviadas, las notas del resto del comité con su autor y las respuestas de UCAB. Botón «Anotar» en cada bloque (párrafo, tabla, gráfico, unidad del organigrama). Banda superior fija con el avance personal («4 de 9 secciones») y el plazo. |
| **Notas ancladas** | Cada nota guarda el id estable del bloque, el texto leído (extracto) y la huella de la versión, como `notas_tobe` en Rower: si la nota se escribió sobre otra versión, se avisa («Se anotó sobre la versión 1»). Tipos: escrita · dictada (solo si se habilita, ver 7.6) · consulta a UCAB. |
| **Reglas** | «Valida con ajustes» y «No valida» exigen al menos una nota anclada en esa sección (Rower: «un ajuste sin nota no deja enviar»). Lo enviado no se edita; se reabre solo a pedido de UCAB. Las notas son privadas mientras son borrador y se publican al comité al enviar. |
| **Respuestas de UCAB** | La secretaría técnica responde cada nota: **se incorpora · no se incorpora (con motivo obligatorio) · requiere consulta**. La respuesta aparece debajo de la nota, con fecha. |
| **Acciones** | Elegir veredicto · anotar · guardar borrador (automático) · revisar resumen antes de enviar · **Enviar** · en la ronda de confirmación: **Confirmo** (con reautenticación). |
| **Estados vacíos** | Sección sin notas: «Sin notas». Ronda sin respuestas aún: «UCAB responderá las notas antes del (fecha)». |
| **Móvil** | Una tarjeta por sección con el veredicto en tres botones grandes; «Anotar» abre una hoja inferior con el extracto citado; resumen de envío a pantalla completa. Es la pantalla prioritaria en móvil. |

#### 3.10.3 Cierre y acta

Pantalla de cierre con el resumen por sección (veredicto consolidado, notas y su respuesta, versión final) y el botón «Descargar acta». Detalle en la sección 5.

---

### 3.11 Centro de descargas

| Aspecto | Detalle |
|---|---|
| **Propósito** | Un solo lugar con todo lo descargable para el usuario, sin buscar entregable por entregable. |
| **Contenido** | Tabla: documento, tipo (entregable, acta, nota de avance, diferencias, vista exportada), versión, estado, formato, tamaño, fecha de publicación, huella SHA-256 corta del original. Pestaña «Mis descargas» con el historial propio y el ID de cada descarga. |
| **Visuales** | Agrupación por entregable con la franja de versiones; chips de estado. |
| **Acciones** | Descargar (PDF/DOCX según rol) · descargar paquete de un entregable validado (ZIP: versión final + acta + diferencias, cada archivo con su marca) · filtrar por tipo y estado. |
| **Estados vacíos** | «Aún no hay documentos disponibles para descargar.» |
| **Móvil** | Lista con un botón de descarga por fila; ZIP oculto en móvil (se ofrece el PDF). |

### 3.12 Notificaciones

| Aspecto | Detalle |
|---|---|
| **Propósito** | Saber qué pasó y qué se espera de uno, sin depender del correo. |
| **Contenido** | Campana con contador; página con lista cronológica, filtro por tipo (publicación, validación, solicitudes, cuenta), marcar como leída. Preferencias de frecuencia (sección 6). |
| **Estados vacíos** | «No tienes notificaciones.» |
| **Móvil** | Lista a pantalla completa desde la campana. |

### 3.13 Perfil y seguridad

| Aspecto | Detalle |
|---|---|
| **Propósito** | Que la persona controle su cuenta y vea su propia actividad. |
| **Contenido** | Nombre y cargo (los edita UCAB), correo (no editable por el usuario), proyectos y roles, segundo factor (activar, regenerar códigos de respaldo), sesiones activas con dispositivo aproximado y «cerrar sesión en todos», historial propio de accesos y descargas (90 días), preferencias de notificación, aviso de confidencialidad aceptado (versión y fecha). |
| **Acciones** | Activar o restablecer TOTP · cerrar sesiones · cambiar preferencias · descargar su historial. |
| **Móvil** | Secciones en acordeón. |

---

## 4. Flujo de publicación desde el admin

### 4.1 Estados

```mermaid
stateDiagram-v2
  [*] --> Borrador
  Borrador --> RevisionInterna: consultor o PM propone
  RevisionInterna --> Borrador: devuelto con observaciones
  RevisionInterna --> ListoParaPublicar: PM aprueba (+ socio si es sensible)
  ListoParaPublicar --> Publicado: PM publica (snapshot inmutable)
  Publicado --> EnValidacion: PM abre ronda
  EnValidacion --> Publicado: ronda cerrada con ajustes → nueva versión
  EnValidacion --> Validado: ronda cerrada y confirmada
  Publicado --> Archivado: se publica una versión nueva
  Validado --> Archivado: se publica una versión nueva
  Publicado --> Retirado: PM o socio retira
  EnValidacion --> Retirado
  Validado --> Retirado
```

| Estado | Dónde vive | Quién lo ve | Quién lo mueve |
|---|---|---|---|
| Borrador | Tablas vivas del admin | Equipo UCAB del proyecto | Consultor, PM |
| Revisión interna | Tablas vivas | Equipo UCAB | PM aprueba o devuelve |
| Listo para publicar | Tablas vivas + checklist superado | Equipo UCAB | PM (y socio en sensibles) |
| Publicado | `portal.publicacion` (snapshot) | Roles de `visible_para` | PM |
| En validación | Snapshot + `portal.ronda` | Enlace y comité | PM abre; el cierre sigue la sección 5 |
| Validado | Snapshot + acta | Enlace, comité y lectores | Automático al confirmar el cierre |
| Archivado | Snapshot (versión anterior) | Los mismos roles, con banner «no vigente» | Automático al publicar otra versión |
| Retirado | Snapshot conservado, oculto | Solo UCAB | PM o socio, con motivo |

**Quién publica:** solo PM y socio. El consultor propone. Las publicaciones marcadas como sensibles (estructura propuesta, dotación, cualquier contenido con hallazgos etiquetados «sensible») exigen **dos claves**: PM y socio, en ese orden y por personas distintas.

### 4.2 Checklist automático antes de publicar (guardia de publicación)

La publicación no avanza si falla cualquiera de estos controles; el PM ve el detalle y corrige en el borrador.

| Control | Qué detecta |
|---|---|
| Códigos y marcas de evidencia | Patrones de código de entrevista (`CCC-E\d+`), marcas de tiempo `[hh:mm:ss]`, rutas de Storage de evidencia, ids internos. |
| Reglas de discurso del proyecto | Lista configurable por proyecto. Para CCC: reducción de personal, recorte, despido, desvinculación, excedente, eliminación de áreas, desaparición, y sus variantes. Se muestra la frase y la sección. |
| Nombres propios | Detector de nombres de personas contra el directorio del proyecto (entrevistados, equipo, especialista externo). Lo que el detector marque lo confirma un humano. |
| Datos personales | Cédulas, correos y teléfonos personales. |
| Umbral de dotación | Unidades por debajo del umbral sin agregar. |
| Completitud | Todas las secciones en «aprobado interno»; gráficos con datos; versión y fecha. |
| Denominaciones | Unidades propuestas cuya denominación no está en el marco estatutario cargado (aviso, no bloqueo: el comité puede querer verlo). |

### 4.3 Qué se congela al publicar (snapshot inmutable)

| Se congela | Forma |
|---|---|
| Contenido del entregable | JSON de secciones y bloques (texto ya renderizado, tablas, datos de cada gráfico), con id estable por bloque para anclar notas y calcular diferencias. |
| Escenarios incluidos | Copia de unidades, relaciones, procesos, matrices y dotación agregada del escenario publicado, ya filtrada (sin ocupantes, con umbral aplicado). |
| Archivos | PDF base y DOCX base generados una vez al publicar, guardados en el bucket `portal-publicado` con su SHA-256. |
| Metadatos | Versión, fecha, quién propuso, quién aprobó, quién publicó (y segunda firma), `visible_para`, sensible sí/no, resumen de cambios respecto a la anterior (redactado por UCAB). |
| Huella | SHA-256 del JSON del snapshot. Se imprime en el acta y en el pie del PDF. |

Una vez publicado no hay `update` posible sobre el snapshot: la tabla tiene un trigger que rechaza cambios en el contenido y solo permite mover el estado por funciones definidas (`portal.publicar`, `portal.archivar`, `portal.retirar`). Corregir una errata es publicar una versión nueva.

**Sobre la generación de PDF:** el PDF debe tener **texto seleccionable y buscable** (el informe se lee, se cita y se archiva). El enfoque de Iberia —captura en el navegador, texto como imagen, 3 a 6 MB por sección— sirve para piezas visuales pero no para el informe completo. Como Netlify no trae Chromium, el equipo técnico decide en P1 entre: Chromium empaquetado para funciones serverless, un servicio de renderizado aparte o un generador de PDF por componentes. Lo que no cambia: se genera **una vez al publicar**, no en cada descarga.

### 4.4 Marcas de agua en descargas

Se estampan **en cada descarga** sobre el archivo base (en PDF con una librería ligera de manipulación; en DOCX sobre encabezado y pie), de modo que cada copia es rastreable.

| Estado de la publicación | Marca diagonal | Pie de cada página |
|---|---|---|
| Publicado / en validación | «BORRADOR PARA VALIDACIÓN» | «Confidencial · Preparado para {cliente} por Consultores UCAB · v{n} · Descargado por {nombre} el {fecha hora} · ID {id descarga}» |
| Validado | Sin diagonal | «Confidencial · Versión validada por el comité directivo el {fecha} · Descargado por … · ID …» |
| Archivado | «VERSIÓN NO VIGENTE» | Igual al de su estado original + «Vigente: v{m}» |
| Acta | Sin diagonal | «Acta de validación · {huella} · ID …» |

El ID de descarga es el mismo que queda en la bitácora: si un documento aparece fuera de su circuito, el ID dice quién lo descargó y cuándo.

### 4.5 Retiro de publicación

1. PM o socio pulsa «Retirar» y escribe el motivo (interno) y, opcionalmente, un texto para el cliente.
2. Efecto inmediato: la RLS deja de devolver la publicación a los roles del cliente; las URLs firmadas en curso caducan en segundos (sección 7.2).
3. El cliente ve en su lugar «Esta versión fue retirada por UCAB el {fecha}» y, si existe, el texto para el cliente.
4. Notificación en la aplicación a quienes la abrieron o descargaron; correo solo a la enlace.
5. Si había una ronda abierta, se cancela y sus notas quedan guardadas para UCAB.
6. Las copias ya descargadas no se pueden recuperar: la marca de agua y la bitácora permiten saber cuáles existen. Por eso el retiro va siempre acompañado de un correo de UCAB a la enlace (fuera del portal) pidiendo descartarlas cuando el motivo lo amerite.

---

## 5. Flujo de validación por el comité

### 5.1 Adaptación al gobierno de CCC

- El comité tiene **3 integrantes**, una de ellas es la enlace. No hay quórum parcial por defecto: una sección queda validada cuando las tres emiten veredicto (pregunta abierta 4).
- El comité **valida y presenta a Presidencia**. El portal acompaña ese paso: el cierre produce un acta y un paquete listo para presentar, y recién entonces el entregable aparece a los lectores.
- En la Fase 2 habrá **mesas de trabajo presenciales con el comité**. La secretaría técnica UCAB puede registrar veredictos y notas **a nombre de una integrante** durante la mesa (patrón `registrado_por` de Rower); la integrante recibe un aviso y tiene un plazo para confirmar o corregir lo registrado. Sin confirmación, lo registrado vale y el acta lo dice así («registrado en sesión del {fecha}»).

### 5.2 Estados

| Objeto | Estados |
|---|---|
| Ronda (entregable × versión) | `abierta → en_revision_ucab → en_confirmacion → cerrada` · también `cancelada` |
| Validación (ronda × integrante) | `pendiente → borrador → enviada → confirmada` · `reabierta` vuelve a `borrador` |
| Veredicto (sección × integrante) | `valida · ajustes · no_valida` |
| Nota | `borrador → por_revisar → se_incorpora · no_se_incorpora · requiere_consulta → confirmada` |
| Sección (consolidado) | `sin_validar → en_validacion → validada · validada_con_ajustes · no_validada` |

Regla de consolidación por sección (propuesta): tres «valida» → **validada**; ningún «no valida» y al menos un «ajustes» → **validada con ajustes** (se incorpora en la versión siguiente y se confirma); al menos un «no valida» → **no validada** (la sección se rehace y vuelve a ronda completa).

### 5.3 De punta a punta

```mermaid
sequenceDiagram
  participant PM as PM UCAB (secretaría técnica)
  participant P as Portal
  participant C as Comité (3)
  participant L as Lector (Presidencia)
  PM->>P: Abre ronda: entregable vN, secciones, plazo
  P->>C: Aviso (correo sin contenido + en la app)
  C->>P: Lee, anota, emite veredicto por sección
  C->>P: Envía (notas pasan a por_revisar, visibles al comité)
  P->>PM: Bandeja de notas por responder
  PM->>P: Responde cada nota (se incorpora / no / consulta)
  PM->>P: Publica vN+1 con lo incorporado
  P->>C: Ronda de confirmación (solo secciones con ajustes, con diferencias)
  C->>P: Confirma (reautenticación)
  P->>P: Cierra ronda, genera acta, marca vN+1 como validada
  P->>L: Aparece el entregable validado y el acta
```

| Paso | Qué pasa | Plazo (propuesto, configurable) | Recordatorios |
|---|---|---|---|
| 1. Apertura | PM elige entregable y versión, secciones en ronda, pregunta guía de cada sección, plazo, y si las notas dictadas están habilitadas. | — | Aviso inmediato a las 3 integrantes. |
| 2. Revisión | Cada integrante lee, anota y emite veredicto. Las notas son privadas hasta enviar. | 5 días hábiles del proyecto (las pausas detienen el reloj). | A la integrante: 2 días hábiles antes, el día del plazo y 2 días después. Resumen diario a la enlace de quién falta (por rol). Aviso al PM al vencer. |
| 3. Envío | Al enviar, sus notas pasan a `por_revisar` y las ven las otras dos y UCAB. Lo enviado no se edita. | — | Aviso a UCAB por cada envío; aviso a la enlace cuando las tres enviaron. |
| 4. Respuesta UCAB | La secretaría responde cada nota; «no se incorpora» exige motivo. Las consultas se resuelven y se registran. | Lo fija el PM al abrir (ej. 5 días hábiles). | Aviso al comité cuando todas las notas tienen respuesta. |
| 5. Nueva versión | UCAB publica vN+1 con lo incorporado; cada nota «se incorpora» enlaza al lugar donde quedó. | — | — |
| 6. Confirmación | Las integrantes ven las diferencias vN → vN+1 solo en las secciones con ajustes y pulsan «Confirmo» (con reautenticación por código). Una sección «no validada» vuelve al paso 1 en vez de a confirmación. | 3 días hábiles. | Igual que en el paso 2. |
| 7. Cierre | Con las tres confirmaciones, la ronda se cierra, la versión queda **validada**, se genera el acta y el entregable aparece a los lectores. | — | Aviso a comité, lectores y UCAB. |

**Vencimientos:** el plazo vencido no valida por defecto ni cierra la ronda. Avisa a la enlace y al PM, que acuerdan: ampliar plazo, sesión en vivo con registro a nombre de la integrante, o cierre con la integrante ausente si el comité lo decide por escrito (queda en el acta).

### 5.4 Acta de validación (PDF descargable)

| Contenido del acta |
|---|
| Proyecto, entregable, versión validada, huella SHA-256 del snapshot y del PDF. |
| Integrantes del comité por rol (y nombre, si el comité lo autoriza en la pregunta abierta 4), fecha de envío y de confirmación de cada una; si algo se registró en sesión, la fecha de la sesión. |
| Tabla sección × integrante con el veredicto. Veredicto consolidado por sección. |
| Notas: número por sección, estado final y respuesta de UCAB (texto completo en anexo). |
| Historial de la ronda: apertura, envíos, respuestas, versión nueva, confirmaciones. |
| Declaración: «El comité directivo valida el entregable en su versión {n} para su presentación a Presidencia». |
| Pie con marca y huella. |

La confirmación con reautenticación deja constancia electrónica de aceptación (quién, cuándo, desde qué sesión). **No es una firma electrónica certificada.** Si el cliente necesita firma con valor legal, se firma el acta en PDF por fuera.

Junto al acta, el **paquete para Presidencia**: el entregable validado, el acta y una hoja de resumen ejecutivo, en un solo PDF con la marca del portal.

### 5.5 Base de datos (esquema `portal`, adaptado de Rower)

| Tabla | Origen | Campos clave |
|---|---|---|
| `portal.ronda` | Nuevo | publicación, versión, secciones, plazo, estado, abierta_por, cerrada_en |
| `portal.validacion` | `validaciones_tobe` | ronda, perfil, veredictos jsonb por sección, estado, huella de versión, enviada_en, confirmada_en, `registrado_por` |
| `portal.nota` | `notas_tobe` | validación, sección, tipo (escrita/dictada/consulta), `ancla_id`, `ancla_texto`, versión, texto, estado, respuesta, respondido_por, `publicada_en` |
| `portal.actividad_validacion` | `actividad_tobe` | diario que solo escriben triggers, con nombres del momento |

El estado cambia solo por RPC (`validacion_enviar`, `validacion_confirmar`, `validacion_reabrir`, `nota_responder`, `ronda_cerrar`); los guardias viven en triggers (no se edita lo enviado; respuesta y estado de la nota los fija UCAB). Las notas enviadas del resto del comité se leen por una función `security definer` que nunca devuelve borradores, igual que `notas_publicadas_tobe`.

---

## 6. Notificaciones

### 6.1 Regla de contenido

El correo **no lleva contenido**: ni título de sección, ni texto de notas, ni cifras, ni nombres de unidades, ni adjuntos. Lleva el tipo de evento, el código del proyecto, la acción esperada, el plazo si existe, y el botón al portal. Ejemplo:

> **Asunto:** Portal Consultores UCAB · Tienes un entregable para validar
> Publicamos un entregable para revisión del comité directivo del proyecto {código}. El plazo de validación vence el {fecha}.
> [Entrar al portal]
> Este mensaje no contiene información del proyecto. Si no esperabas este correo, ignóralo.

El detalle se ve dentro del portal (notificación en la aplicación), con sesión iniciada.

### 6.2 Eventos

| Evento | Destinatarios | Correo | En la app | Frecuencia |
|---|---|:-:|:-:|---|
| Invitación al portal | Persona invitada | ✔ | — | Inmediata |
| Código de acceso | Quien lo pide | ✔ | — | Inmediata |
| Nuevo entregable publicado | Roles de `visible_para` | ✔ | ✔ | Según preferencia (inmediata / resumen diario) |
| Nueva versión publicada | Quienes abrieron la anterior + enlace | ✔ | ✔ | Según preferencia |
| Ronda de validación abierta | Comité | ✔ | ✔ | Inmediata, obligatoria |
| Recordatorio de plazo | Integrante con pendientes | ✔ | ✔ | 2 días hábiles antes, el día, 2 días después |
| Una integrante envió su validación | Otras integrantes + UCAB | — | ✔ | Inmediata |
| Las tres enviaron | Enlace + UCAB | ✔ | ✔ | Inmediata |
| Notas respondidas por UCAB | Autora de cada nota | ✔ | ✔ | Resumen diario |
| Ronda de confirmación abierta | Comité | ✔ | ✔ | Inmediata, obligatoria |
| Registro a tu nombre en sesión | Integrante | ✔ | ✔ | Inmediata, obligatoria |
| Entregable validado / acta disponible | Comité + lectores | ✔ | ✔ | Inmediata |
| Nueva solicitud de documentos | Enlace + colaboradores del bloque | ✔ | ✔ | Resumen diario |
| Documento aceptado / observado por UCAB | Quien lo subió + enlace | — | ✔ | Resumen diario |
| Nota de avance semanal publicada | Enlace + comité | ✔ | ✔ | Semanal |
| Publicación retirada | Quienes la abrieron o descargaron | Solo enlace | ✔ | Inmediata |
| Nuevo inicio de sesión desde otro dispositivo | Titular | ✔ | ✔ | Inmediata |
| Acceso por vencer al cierre del proyecto | Todos los miembros | ✔ | ✔ | 30 y 7 días antes |

**Para UCAB** (en el admin, no en el portal): envío de validación, nota nueva, documento subido, plazo vencido, descarga fuera de patrón (sección 7.4), invitación aceptada.

### 6.3 Preferencias y entrega

- Cada usuario elige inmediata o resumen diario para lo no obligatorio; lo de validación y seguridad no se puede apagar.
- Horario de envío de resúmenes: 8:00 hora del proyecto (America/Caracas para CCC).
- Envío por SMTP propio con dominio autenticado (SPF, DKIM, DMARC). El correo de Supabase por defecto tiene límites bajos y no sirve para producción. Antes de salir, prueba de llegada a la bandeja de entrada de las cuentas reales del comité.

---

## 7. Seguridad específica del portal

### 7.1 RLS y aislamiento

| Capa | Regla |
|---|---|
| Esquemas | El rol de cliente solo tiene `usage` sobre `portal`. `revoke` explícito sobre `evidencia`, `org`, `procesos`, `entregables`, `core` (salvo vistas puntuales que se expongan por `portal`). Una prueba verifica que un `grant ... on all tables in schema public` accidental no reabre nada (lección de Iberia). |
| Membresía | `portal.es_miembro(proyecto, rol)` es `security definer`, lee `portal.miembro` y exige perfil activo, membresía vigente y proyecto no archivado. Una baja no revoca el token de Auth (lección de Rower): lo que cierra es la función en cada política. |
| Publicaciones | Se ven si: proyecto del usuario, estado en (`publicado`, `en_validacion`, `validado`, `archivado`), y algún rol del usuario está en `visible_para`. Lectores: además estado `validado` o `archivado` de algo validado. |
| Validación | Cada integrante lee y escribe lo suyo; las notas ajenas solo por función que nunca devuelve borradores. |
| Solicitudes | Enlace: todas las del proyecto. Colaborador: las de sus bloques asignados. Subidas: solo `insert` en cuarentena; `delete` solo propio y antes de aceptación. |
| Bitácora | El cliente no lee `portal.evento` salvo sus propias filas por una vista; no puede escribir nada directamente (inserta una función). |
| Pruebas | Un guion simula las sesiones de una cuenta por rol (y una sin membresía, una de otro proyecto, una dada de baja) dentro de una transacción que se revierte, como `comprobar-validacion-comite.py` de Rower, y comprueba fila por fila qué ve cada una. |

### 7.2 Descargas

- Ningún archivo del portal tiene URL pública. El bucket `portal-publicado` es privado y sin política de lectura para el cliente.
- La descarga pasa por una ruta del servidor que: comprueba permiso, estampa la marca de agua con el ID de descarga, registra el evento y entrega el archivo, ya sea en flujo directo o por **URL firmada de vida muy corta** (60 segundos, propuesto) sobre un archivo temporal que se borra en 24 horas.
- Límite de descargas por usuario y hora; superarlo no bloquea, pero avisa a UCAB.
- Las imágenes y datos de los visores se sirven en la respuesta autenticada de la página, no como archivos sueltos.

### 7.3 Sesiones y cuentas

- Segundo factor TOTP para enlace y comité (sección 3.1). Reautenticación por código para confirmar un cierre de validación, invitar o cambiar el segundo factor.
- Duración de sesión e inactividad: valores cortos para el portal (propuesto: cierre por 30 minutos de inactividad y sesión máxima de 12 horas). Verificar qué controles de sesión ofrece el plan de Supabase contratado; si no están, se aplican en la app.
- Cabeceras: CSP estricta, `X-Frame-Options: DENY` (el portal no se incrusta), `Referrer-Policy: no-referrer` en rutas con tokens.
- Aviso de confidencialidad y uso aceptado en el primer ingreso y cada vez que cambie su versión. Informa que el portal registra accesos y descargas.

### 7.4 Bitácora de accesos y descargas (visible para UCAB)

`portal.evento` es de solo inserción (trigger que rechaza `update` y `delete`), con: usuario, proyecto, tipo, objeto, versión, ID de descarga, fecha, IP truncada o con hash, familia de navegador y dispositivo.

| Tipos de evento |
|---|
| `acceso_ok`, `acceso_fallido` (agregado por correo), `codigo_enviado`, `totp_activado` |
| `ver_publicacion`, `ver_seccion` (con tiempo en pantalla aproximado), `ver_visor` |
| `descarga` (formato, ID de marca), `descarga_paquete` |
| `subida`, `subida_retirada`, `marca_no_existe` |
| `validacion_borrador`, `validacion_enviada`, `nota_creada`, `confirmacion` |
| `invitacion_enviada`, `invitacion_aceptada`, `rol_cambiado`, `miembro_baja` |
| `publicacion_retirada`, `acceso_expirado` |

Alertas a UCAB: descargas por encima del límite, acceso desde un país no habitual para el proyecto, varios códigos fallidos, descarga de una versión retirada en los segundos previos al retiro.

### 7.5 Invitaciones y expiración

| Tema | Regla |
|---|---|
| Invitación | Token opaco (se guarda solo su hash), ligado a un correo, de un solo uso, vence en 7 días, revocable. Aceptarla exige entrar con el código enviado a **ese** correo. Quien la crea: PM o socio; la enlace para colaboradores; las solicitudes de lector las aprueba el PM. |
| Alcance | Por proyecto y rol; opcionalmente acotada a una publicación y con fecha de fin (para revisiones puntuales que pida el comité). |
| Altas y bajas | Una baja de membresía corta el acceso en la siguiente petición (RLS) y cierra las sesiones activas. |
| Cierre del proyecto | Al pasar el proyecto a `cerrado`: se entrega a la enlace el paquete final (todos los validados + actas) y el acceso queda en **solo lectura de validados** durante un periodo configurable (propuesto 90 días). Luego `archivado`: membresías vencidas, invitaciones revocadas, aviso 30 y 7 días antes. Los datos siguen en UCAB según la política de retención que se acuerde con el cliente. |

### 7.6 Notas dictadas

El dictado del navegador (Web Speech API, el patrón de Rower) es cómodo, pero en Chrome el reconocimiento suele procesarse en servidores del proveedor del navegador, fuera del control de UCAB. Para un cliente con confidencialidad estricta queda **apagado por defecto** y se activa por ronda solo si el comité lo pide. No se guarda audio.

---

## 8. Marca

| Elemento | Regla |
|---|---|
| Identidad principal | Consultores UCAB: logo y colores oficiales que entregue UCAB. Mientras no lleguen, wordmark tipográfico «Consultores UCAB» y paleta neutra. **No se generan logos con IA** ni se redibujan logos existentes. |
| Co-marca del cliente | Opcional, apagada por defecto. Se activa por proyecto solo con el archivo de logo entregado por el cliente y su autorización por escrito. Ubicación: «Preparado para {logo cliente}» en la cabecera del portal, portada del PDF y acta. Nunca en el correo. |
| Tokens | Colores definidos como variables (claro y oscuro), con el vocabulario del plan: verde validado, ámbar atención, índigo en curso, acento propuesto/nuevo. En el portal el rojo se reserva para errores del sistema y «no valida»; no se usa en variaciones de dotación ni en marcas de estructura. |
| Documentos | Plantilla PDF/DOCX de UCAB: portada, encabezado, pie con marca de confidencialidad y ID de descarga, tipografía y numeración. |
| Correos | Plantilla mínima con la marca, sin imágenes remotas de seguimiento. |
| Dominio | Subdominio institucional de UCAB si su área de tecnología lo permite (pregunta abierta 6). |

---

## 9. Métricas de uso del portal para UCAB

Pantalla «Uso del portal» en el admin del proyecto (PM y socio). Todo sale de `portal.evento`.

| Métrica | Visual | Para qué |
|---|---|---|
| Quién entró y cuándo | **Heatmap persona × día** (filas por persona con su rol, columnas por día, intensidad = minutos activos), con la pausa sombreada. | Saber si el comité está leyendo antes de una mesa. |
| Alcance de cada publicación | **Embudo por publicación**: notificados → abrieron → leyeron más de la mitad de las secciones → descargaron → validaron. | Detectar un entregable que nadie abrió. |
| Lectura por sección | **Barras horizontales** de tiempo acumulado por sección del entregable. | Ver qué secciones concentraron la atención y preparar la mesa. |
| Tiempo a primera apertura | **Tira de puntos** por integrante (días desde la publicación hasta la primera apertura). | Calibrar recordatorios. |
| Tiempos de validación | **Carriles por integrante** con la ronda en el tiempo: apertura, primera lectura, envío, confirmación; plazo marcado. **Barras** de días por ronda (revisión del comité vs respuesta de UCAB). | Saber dónde se demora el ciclo: en el cliente o en UCAB. |
| Notas | **Barras apiladas** de notas por sección y estado; porcentaje incorporado. | Medir cuánto del comité entra al modelo. |
| Descargas | **Tabla** filtrable: documento, versión, persona, fecha, formato, ID de marca. **Serie diaria** de descargas. | Trazabilidad ante una filtración. |
| Documentos del cliente | **Línea acumulada** de recepción vs esperada por bloque y **tiempo de respuesta** por bloque. | Ver el avance documental real. |

Indicadores de cabecera: usuarios activos en 7 días, publicaciones sin abrir, rondas abiertas y días al plazo, notas sin respuesta de UCAB, descargas en 7 días.

---

## 10. Fases de construcción

Alineadas al calendario de CCC (informe diagnóstico el 29-ene, pausa del 21-dic al 8-ene, Fase 2 con mesas desde febrero). Las fechas son propuestas para ajustar con el plan de sprints.

| Fase | Objetivo | Alcance | Fecha objetivo |
|---|---|---|---|
| **P0 · Puerta y documentos** | Que la enlace entre y entregue documentos por el portal. | Acceso (código + enlace, TOTP), invitaciones, membresías y roles, inicio mínimo (fase, semana, solicitudes), solicitudes de documentos con carga a cuarentena, bitácora, esquema `portal` con RLS y pruebas por rol. | Antes de la pausa (semana del 14-dic) |
| **P1 · Publicar y descargar** | Publicar el informe diagnóstico al cliente. | Flujo de publicación con guardia y snapshot, visor de entregables, PDF con texto seleccionable, marca de agua por descarga, centro de descargas, cronograma, nota de avance, notificaciones por correo y en la app. | Semana del 18-ene (antes del 29-ene) |
| **P2 · Validar** | Que el comité valide el informe y obtenga su acta. | Rondas, veredictos por sección, notas ancladas, respuestas de UCAB, nueva versión, diferencias entre versiones, confirmación con reautenticación, acta y paquete para Presidencia, recordatorios, registro en sesión. | Primera semana de febrero |
| **P3 · Visores y operación** | Acompañar la Fase 2 (modelo propuesto). | Visores de estructura, procesos y dotación con comparador, métricas de uso, co-marca, DOCX controlado, cierre y expiración de accesos, alertas de descarga. | Febrero – marzo |

### Criterios de aceptación

| Fase | Criterio medible |
|---|---|
| P0 | Con 6 cuentas de prueba (enlace, comité, lector, colaborador, sin membresía, de otro proyecto), el guion de RLS devuelve exactamente las filas esperadas en el 100 % de las tablas de `portal` y **0 filas** en `evidencia`, `org`, `procesos` y `entregables` para toda cuenta de cliente. |
| P0 | El acceso funciona aunque el enlace del correo sea abierto antes por un analizador (prueba: un GET previo al enlace no consume el token). Llegada a bandeja de entrada verificada con las cuentas reales de la enlace y del comité. |
| P0 | Un correo no invitado y uno invitado reciben la misma respuesta en pantalla. |
| P0 | La enlace sube un archivo, marca un ítem «no existe» y la coordinación UCAB lo ve en el admin; el 100 % de las subidas y cambios de estado quedan en la bitácora. |
| P1 | La guardia de publicación bloquea el 100 % de un juego de prueba con códigos de entrevista, marcas de tiempo, nombres del directorio del proyecto y términos prohibidos de CCC, y deja pasar un texto limpio de control. |
| P1 | Tras publicar, un `update` sobre el contenido del snapshot es rechazado por la base; la huella SHA-256 del PDF coincide con la registrada. |
| P1 | Cada descarga tiene un ID único que aparece en el pie del archivo y en la bitácora (verificado en 20 descargas de prueba). El PDF tiene texto seleccionable y buscable. |
| P1 | Una publicación retirada deja de responder a la cuenta del cliente en la siguiente petición y su URL firmada deja de servir en menos de 60 s. |
| P1 | Ningún correo de prueba contiene títulos de sección, cifras, texto de notas ni nombres de unidades (revisión automática del cuerpo contra el snapshot). |
| P1 | El inicio y el visor de un entregable cargan en menos de 3 s en un teléfono de gama media con red 4G simulada. |
| P2 | Una ronda completa con 3 integrantes de prueba (envío, respuestas, versión nueva, confirmación) produce un acta cuyos veredictos, conteos y huella coinciden con la base. |
| P2 | «Con ajustes» o «no valida» sin nota anclada no deja enviar; lo enviado no se puede editar desde la cuenta del cliente (comprobado por RPC directa, no solo por la interfaz). |
| P2 | Las diferencias v1 → v2 marcan el 100 % de los bloques cambiados en un caso de prueba con cambios conocidos y 0 falsos en bloques sin cambio. |
| P2 | Los recordatorios salen en los días hábiles correctos y no corren durante una pausa configurada. |
| P2 | Un lector no ve el entregable hasta que la ronda se cierra; lo ve en la petición siguiente al cierre. |
| P3 | Visores: con el umbral de dotación configurado, ninguna celda publicada muestra una unidad bajo el umbral; ningún texto de visor contiene el vocabulario prohibido. |
| P3 | Los visores de estructura y procesos son usables en un teléfono de 360 px de ancho sin desplazamiento horizontal de la página (solo dentro de matrices). |
| P3 | Al cerrar el proyecto, las cuentas del cliente pasan a solo lectura de validados y, al vencer el periodo, no ven ninguna fila; las invitaciones vivas quedan revocadas. |
| P3 | Las métricas de uso cuadran con la bitácora (conteos de accesos y descargas idénticos en una semana de prueba). |

---

## 11. Preguntas abiertas para el dueño

| # | Pregunta | Opciones | Recomendada |
|---|---|---|---|
| 1 | ¿Cómo entra el cliente? | a) Solo enlace mágico. b) Código de 6 dígitos + enlace con botón, sin segundo factor. c) Código + enlace, con TOTP obligatorio para enlace y comité y opcional para lectores. d) TOTP obligatorio para todos. | **c)**: protege a quien valida sin cargar a Presidencia; el código evita que los filtros de correo consuman el enlace. |
| 2 | ¿El cliente descarga DOCX? | a) Nunca, solo PDF. b) Solo enlace y comité, solo versiones validadas, activable por publicación. c) Todos los roles, cualquier versión. | **b)**: el DOCX es editable y sale del control del portal; el PDF con marca cubre la lectura y la presentación. |
| 3 | ¿Qué ve Presidencia? | a) No tiene cuenta: el comité le presenta con el paquete descargado. b) Lectora con acceso solo a lo validado y sus actas. c) Lectora con acceso a todo lo publicado, incluso en validación. | **b)**: respeta que el comité valida y presenta, y deja a Presidencia consultar después sin depender de correos. |
| 4 | ¿Cómo se consolida y cómo se identifica al comité en el acta? | a) Unanimidad de las 3 por sección; acta con roles. b) Unanimidad; acta con roles y nombres. c) Mayoría de 2 de 3; acta con roles. | **a)**: con 3 integrantes que validan todo, la mayoría deja a una VP fuera de una decisión que ella presenta; los roles bastan y reducen exposición si el acta circula. |
| 5 | ¿La enlace ve la agenda de entrevistas en el portal? | a) No; solo el conteo agregado de realizadas / previstas. b) Sí, solo la enlace: fecha, área y estado (agendada, realizada), sin códigos ni contenido. c) Nada sobre entrevistas. | **b)**: ella coordina las agendas; verlas en el portal le quita correos y no expone contenido. El resto del comité y los lectores ven solo el conteo. |
| 6 | ¿Desde qué dominio se sirve el portal y se envían los correos? | a) Subdominio institucional de UCAB. b) Dominio propio de la plataforma. c) Subdominio de Boosty. | **a)** si el área de tecnología de UCAB puede delegar el subdominio y autenticar el correo (SPF, DKIM, DMARC) antes de P0; si no llega a tiempo, **b)** y migrar después. Va atado a la decisión pendiente de propiedad de la plataforma. |
