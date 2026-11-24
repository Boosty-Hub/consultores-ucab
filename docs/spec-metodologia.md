# Especificación · Metodología, módulos organizativos y hoja de ruta

**Plataforma Consultores UCAB** · v0.1 · 23-nov-2026 · Boosty Digital para Consultores UCAB · Uso interno del equipo

Este documento complementa `docs/plan-plataforma.html` (v0.1). El plan fija la arquitectura, los módulos M1–M12 y los sprints. Esta especificación baja la metodología a reglas, pantallas, datos y criterios de calidad, y extiende la hoja de ruta más allá de Consorcio Credicard (CCC).

**Fuentes leídas:** el plan; la reunión de alineación del equipo para CCC (transcripción local); en Rower, el informe de Fase 1, el organigrama con capas, la estructura To-Be, el circuito, la madurez, los modelos de gerencias, el manual N0/N1, el esquema de cargo v0.2, la estructura patrón v4 y el prompt To-Be; en Iberia, la propuesta New Iberia v5 y el levantamiento ISO (ficha SIPOC/PHVA y codificación).

**Convenciones**
- `[S]` = supuesto o dato por confirmar. `R-XX-nn` = regla de negocio con identificador estable.
- Los valores marcados *(default, configurable)* son criterios de diseño que propone el equipo, no datos del cliente.
- Campos y claves de configuración en inglés (código); etiquetas de interfaz en español.
- No hay cifras de costos. Las cifras de CCC salen de la reunión; las de Rower, de sus archivos de datos.
- Sin nombres de personas.

---

## 0. Posiciones de diseño que propone este documento

1. **La metodología se guarda como datos.** Una plantilla UCAB define tipos de proyecto, fases, entregables, módulos, dimensiones e instrumentos, y cada proyecto es una instancia de esa plantilla. Nada propio de un cliente se programa a mano.
2. **El hallazgo y la propuesta se separan en los datos**, no solo con una etiqueta. En Rower ese deslinde se hizo a mano, sección por sección (27-jul). Aquí son entidades distintas, enlazadas.
3. **Toda estructura vive en escenarios:** *declarado*, *real* y *propuesto A/B/…*. Lo que se publica es una foto congelada del escenario, no el dato vivo.
4. **Conservación de funciones.** Ninguna unidad sale de un escenario sin que sus funciones queden asignadas a otra. La regla técnica y la regla de discurso de CCC (nunca hablar de desaparición de áreas) son la misma.
5. **En CCC la dotación se trabaja agregada, sin personas.** La plataforma no tiene campos de salario, de evaluación ni de asignación de una persona a una plaza cuando el proyecto lo prohíbe.
6. **Anonimizar por nivel, no por área.** Con unas 14 entrevistas, casi una por vicepresidencia, «código + área» identifica a la persona.
7. **El constructor del informe se adelanta a la pausa de fin de año.** El plan lo pone en el sprint 3 (18-ene), y eso deja día y medio de margen sobre el 29-ene.
8. **Nace un M13, Mesas de trabajo y decisiones**, transversal a M6, M7 y M8, para la fase 2 de CCC.

---

## 1. La metodología UCAB como plantilla configurable

### 1.1 Principios que la plataforma hace cumplir

| # | Principio | Origen | Cómo lo hace cumplir la plataforma |
|---|---|---|---|
| P1 | Evidencia antes que propuesta: sin cita no hay hallazgo | Iberia, Rower | Un hallazgo no pasa a `validated` sin al menos una evidencia con ancla (minuto o página) |
| P2 | Deslinde entre hallazgo y propuesta | Rower (27-jul) | `finding` y `proposal` son tablas distintas. En el informe, la propuesta va en un bloque violeta rotulado «Preborrador de propuesta» |
| P3 | Fuente única por objeto y vistas derivadas | Rower (`estructura-tobe-datos.js` alimenta organigrama, ficha y premisas) | Una unidad existe una sola vez por escenario. Organigrama, fichas, informe y mesas la leen; nadie la copia |
| P4 | La IA propone y las personas deciden | Plan, CLAUDE.md global | Todo lo que produce la IA entra como `proposed` con autor `ai` y solo cambia el dato con «Aplicar» |
| P5 | El comité valida sección por sección | Rower (validación To-Be) | M9: valida · valida con ajustes · no valida, con notas ancladas |
| P6 | Lo que sale al cliente cumple reglas | Rower, CCC | Sin nombres, citas de 15 palabras o menos, la formalización como habilitación y las reglas de discurso del proyecto (§1.7) |
| P7 | Lo que no existe también es dato | Reunión CCC | El estado documental «no existe» genera un hallazgo candidato (R-DX-09) |
| P8 | Comparar siempre | Plan | Toda vista de estructura, procesos o dotación admite actual ↔ propuesto y plan ↔ real |

### 1.2 Anatomía de la plantilla

| Objeto | Qué define | Ejemplo en CCC |
|---|---|---|
| `project_type` | Pregunta del cliente, fases, entregables y módulos por defecto | T1 Diagnóstico + T2 Rediseño (§1.3) |
| `phase_template` | Objetivo, actividades y *gate* de salida verificable | FA Arranque … FF Cierre (§1.4) |
| `deliverable_template` | Secciones tipo, módulo fuente, quién valida y si se publica | E-DIAG con sus 12 secciones (§3) |
| `module_activation` | Módulo × nivel (`off` · `read` · `full`) y sus banderas | `processes.manual = off` |
| `diagnostic_frame` | Dimensiones, tipos de hallazgo, escala de criticidad y preguntas guía | 6 dimensiones, PG-1 a PG-10 |
| `instrument` | Guion por nivel de entrevistado: secciones, preguntas y preguntas críticas | La sección «el modelo que viene» solo para VP ejecutivas |
| `doc_checklist` | Bloques e ítems de requerimiento documental | Bloques A–F |
| `discourse_rules` | Vocabulario vetado, temas prohibidos y personas que no figuran | Sin «reducción de personal» ni «desaparición de áreas» |
| `catalogs` | Tipos de instancia, denominaciones permitidas, escalones patrón, factores de cargo | Marco estatutario de CCC |
| `parameters` | Tramo objetivo, umbrales de calidad y días de pre-lectura | Tramo 4–7 *(default, configurable)* |

**Herencia y versión.** Plantilla base UCAB → plantilla por tipo → proyecto. El proyecto puede sobrescribir cualquier valor y queda anclado a la versión de la plantilla con la que nació: si la plantilla cambia, el proyecto en curso no se rompe y se le ofrece la diferencia para adoptarla.

### 1.3 Tipos de proyecto

| Tipo | Pregunta del cliente | Fases tipo | Entregables núcleo | Módulos en `full` | Referente |
|---|---|---|---|---|---|
| **T1 Diagnóstico organizacional** | ¿Qué tenemos y qué nos impide lograr lo que queremos? | FA · FB · FC · FF | Informe diagnóstico, madurez documental, circuito del negocio | M2–M5, M10; M6, M7 y M8 en el escenario actual | CCC fase 1, Rower F1 |
| **T2 Rediseño de estructura** | ¿Cómo debemos organizarnos para la nueva misión? | FA · (FB corto) · FD · FF | Modelo organizativo propuesto (unidades con objetivo, responsabilidades y decisiones, y comités) y mapa global que lo soporta | M6 completo, M7 propuesto, M13 | CCC fase 2, estructura To-Be de Rower |
| **T3 Mapa y manual de procesos** | ¿Cómo debe operar cada proceso y quién responde? | FA · FB · FE · FF | Mapa codificado, manual N0/N1, políticas, codificación documental | M7 completo (M7a–M7d) | Rower F2, frente 2 de New Iberia |
| **T4 Cargos y estructura patrón** | ¿Qué cargos necesitamos, cómo se llaman y cuántos hay? | FA · FB · FD · FE · FF | Estructura patrón, correspondencia de cargos, dotación, descripciones o fichas | M8 completo (M8a–M8d) | Rower F3, frente 4 de New Iberia |
| **T5 Mixto** | Combinación de los anteriores | Según la secuencia contratada | Los de cada tipo | Unión de los anteriores | Rower (las 4 fases) |

**Dependencias de datos que la plataforma exige en un T5, cualquiera sea el orden contratado.** Cargos necesita unidades (M8 → M6). El manual necesita el mapa (M7b → M7a). El RACI necesita un escenario de estructura (M7 → M6). Iberia secuencia procesos → estructura («la estructura se deriva del plan y de los procesos») y Rower hizo estructura → procesos. La plataforma admite los dos órdenes y solo bloquea lo que no tiene dato del que colgar.

**Configuración de CCC:** T1 (fase 1) + T2 (fase 2), con M8 limitado a estructura patrón y dotación aproximada, sin descripciones. Los frentes de New Iberia de activación de la dirección y de gestión del desempeño no son objetos de esta plataforma. Si algún día se usan, quedan como entregables documentales sin módulo.

### 1.4 Fases tipo y *gates*

| Fase | Objetivo | Actividades | *Gate* de salida (verificable en la plataforma) |
|---|---|---|---|
| **FA Arranque** | Gobierno y reglas claros antes de tocar evidencia | Ficha del proyecto, comité y enlace, reglas de discurso, plan de entrevistas, checklist documental, guion | Ficha completa, comité y enlace cargados, checklist enviado (fecha), guion en estado `approved` |
| **FB Levantamiento** | Evidencia completa y ordenada | Entrevistas → minutas; documentos; importar el conteo de personal | Las entrevistas críticas con minuta `reviewed` *(default 100 %)*; cada ítem del checklist con estado final (recibido · parcial · no existe · físico); conteo importado y conciliado |
| **FC Diagnóstico** | Responder las preguntas guía con evidencia | Banco de hallazgos, escenario actual (M6, M7, M8), informe | Cada pregunta guía con cobertura triangulada o declarada «no respondible» (R-DX-12); informe congelado y enviado a validación |
| **FD Diseño** | Elegir un modelo con el comité | Escenarios, comparador, mesas, decisiones | Un escenario `chosen`; ninguna decisión abierta sin marca «escala a Presidencia» |
| **FE Documentación** | Bajar el modelo a manuales o cargos | Manual N0/N1, descripciones, fichas, codificación | Todas las secciones de los entregables en `validated` |
| **FF Cierre** | Entregar, transferir y archivar | Informe de cierre, transferencia, política de evidencia | Entregables publicados; evidencia cruda archivada o purgada según la política del proyecto |

**CCC:** la fase 1 (semanas 1–8) es FA + FB + FC; la fase 2 (semanas 9–16) es FD + FF. FE no se activa: los procesos no se redocumentan.

### 1.5 Entregables tipo por fase

| Código | Entregable | Fase | Módulo fuente | Publicable | Valida |
|---|---|---|---|---|---|
| E-DIAG | Informe diagnóstico | FC | M10 ← M5, M6, M7, M8 | Sí | Comité |
| E-MAD | Madurez documental | FC | M5 | Sí (como sección o anexo) | Comité |
| E-CIRC | Circuito del negocio | FC | M7c | Sí | Comité |
| E-MAPA | Mapa global de procesos y sistemas (actual o propuesto) | FC / FD | M7a | Sí | Comité |
| E-MOD | Modelo organizativo propuesto: unidades, objetivos, responsabilidades, decisiones y comités | FD | M6 | Sí | Comité |
| E-PATRON | Estructura patrón de cargos y dotación aproximada | FD | M8a–M8b | Sí, sensible | Comité |
| E-ACTA | Minutas de mesa y registro de decisiones | FD | M13 | Sí, tras revisión del PM | Comité |
| E-MAN | Manual de procesos N0/N1 y políticas | FE | M7b | Sí | Comité ad hoc |
| E-DESC | Descripciones de cargo o guía de responsabilidades | FE | M8c | Sí | Comité / RR. HH. |
| E-FICHA | Fichas de cargo (versión corta) | FE | M8d | Sí | RR. HH. |
| E-CIERRE | Informe de cierre | FF | M10 | Sí | Comité |
| — | Minutas de entrevista, ficha de registro, lectura del equipo, bitácora | — | M4, M5 | **Nunca** | — |

**CCC:** el entregable 1 es E-DIAG (29-ene). El entregable 2 es E-MOD + E-MAPA (propuesto) + E-PATRON (aproximación) + E-ACTA `[S: confirmar con la PM la composición exacta del entregable 2]`.

### 1.6 Cómo un proyecto activa módulos

● `full` · ◐ `read` o parcial · ○ `off`

| Módulo | T1 | T2 | T3 | T4 | **CCC** |
|---|---|---|---|---|---|
| M3 Fuentes documentales | ● | ◐ | ● | ● | ● |
| M4 Entrevistas y minutas | ● | ◐ | ● | ◐ | ● |
| M5 Hallazgos y diagnóstico | ● | ◐ | ◐ | ◐ | ● |
| M6 Estructura | ◐ actual | ● | ○ | ◐ | ● |
| M7a Mapa global y sistemas | ◐ actual | ● | ● | ○ | ● |
| M7b Manual N0/N1 | ○ | ○ | ● | ○ | ○ |
| M7c Circuito del negocio | ● | ◐ | ● | ○ | ● |
| M7d SIPOC/PHVA y codificación | ○ | ○ | ◐ | ○ | ○ |
| M8a Estructura patrón | ◐ actual | ◐ | ○ | ● | ● |
| M8b Dotación | ◐ actual | ◐ | ○ | ● | ◐ agregada |
| M8c Descripciones v0.2 | ○ | ○ | ○ | ● | ○ |
| M8d Fichas de cargo | ○ | ○ | ○ | ◐ | ○ |
| M13 Mesas y decisiones | ○ | ● | ◐ | ◐ | ● |

**Banderas del proyecto CCC**

| Clave | Valor CCC | Valor en Rower | Efecto |
|---|---|---|---|
| `diagnosis.dimensions` | estrategia, estructura, gobernanza, procesos, sistemas, talento | 6 aspectos (§1.7) | Columnas del heatmap y del marco del informe |
| `structure.layers` | declarado, real, propuesto | igual | Capas del organigrama |
| `structure.statutory_frame` | `true` | `false` | Activa el catálogo de denominaciones y R-ES-01 a 03 |
| `structure.span_target` | [4, 7] `[S]` | [4, 7] | Banda de R-ES-05 |
| `structure.country_mirror` | `false` | `true` | Modelo corporativo–país (gerencias país, «otros países») |
| `processes.levels` | [0, 1] | [0, 1] | El N2 queda apagado |
| `processes.manual` | `off` | `full` | M7b |
| `processes.raci` | `summary` (proceso × VP) | `full` (proceso × cargo) | Granularidad de la matriz |
| `positions.staffing` | `aggregate` | `nominal` | Sin persona → plaza en CCC |
| `positions.descriptions` | `off` | `full` | M8c |
| `positions.salary` | bloqueado | bloqueado | El campo no existe en el esquema |
| `portal.ai` | `off` | — | Ninguna función de IA de cara al cliente (Venezuela, §6) |
| `discourse.banned_terms` | ver §1.7 | lista propia | Revisión automática de textos que salen al cliente |

### 1.7 Marco de diagnóstico y reglas de discurso

**Dimensiones.** CCC usa seis dimensiones; Rower usó seis aspectos centrales (informe F1, §2.2). La correspondencia permite comparar proyectos más adelante (F8):

| Dimensión (plantilla UCAB) | Aspecto en Rower | Nota |
|---|---|---|
| Estrategia | 1 · Gobierno, decisiones y fundamentos (misión, visión, planes) | En Rower, el aspecto 1 se divide entre dos dimensiones |
| Gobernanza | 1 (parte de decisiones y comités) | |
| Estructura | 3 · Estructura organizativa (7 principios de diseño) | Los principios pasan a la plantilla (§2.2.3) |
| Procesos | 2 · Mapa de procesos | |
| Sistemas | 6 · Soporte técnico e IA | En CCC la IA se evalúa como área, no se diseña |
| Talento | 4 · Estructura del talento | |
| *(etiqueta transversal)* Clima y cambio | 5 · Gestión del cambio | En CCC es etiqueta, no dimensión: el cliente ya corrió un estudio de clima |

**Tipos de hallazgo:** brecha · duplicidad · vacío · cuello de botella · tensión · fortaleza.

**Criticidad** (escala de Rower §11): Alta · Media-Alta · Media · Oportunidad. Se asigna **a escala de la organización**. La criticidad a escala de una función se guarda aparte y no sustituye a la primera.

**Reglas de discurso de CCC**, cargadas en `discourse_rules` y visibles en la ficha del proyecto y en cada guion:
- Nunca hablar de reducción de personal, despidos ni desaparición de áreas. La eficiencia se puede tratar; el recorte, no.
- El marco estatutario no cambia con este proyecto.
- No anticipar la estructura propuesta, no opinar ni corregir durante la entrevista, y no nombrar a otros entrevistados.
- El especialista externo del equipo no figura en nada publicable.
- Confidencialidad estricta; grabar después de que la persona diga su nombre.

**Vocabulario vetado** *(default, editable)*: «reducción de personal», «despido», «recorte», «excedente», «sobra personal», «desaparece», «se elimina el área», «suprimir». La revisión automática propone sustitutos: «se integra en», «sus funciones pasan a», «se reorienta», «redistribución de capacidades».

---

## 2. Módulos organizativos

### 2.1 Diagnóstico (M5 + M10)

#### 2.1.1 Datos

| Campo (`finding`) | Contenido | Regla |
|---|---|---|
| `code` | H-CCC-0001: estable, nunca se renumera | R-DX-11 |
| `dimension`, `tags[]` | Una dimensión principal y etiquetas transversales (clima y cambio) | |
| `type` | brecha · duplicidad · vacío · cuello de botella · tensión · fortaleza | |
| `statement` | Una o dos líneas, en tono neutro y descriptivo | R-DX-07, R-DX-08 |
| `evidence[]` | `{source_type: interview\|document\|headcount\|session, source_id, anchor (mm:ss o página), quote_raw, quote_client (15 palabras o menos, anonimizada)}` | R-DX-01, 02 |
| `units[]`, `processes[]`, `systems[]` | Vínculos con M6 y M7 (escenario actual) | |
| `guiding_questions[]` | PG a las que responde | R-DX-12 |
| `criticality`, `criticality_scope` | Escala de la organización y escala de la función | R-DX-04, 10 |
| `sensitive` | Dotación, personas, clima | R-DX-06 |
| `status` | `proposed` → `validated` · `discarded` · `merged` | |
| `origin` | `ai` · `consultant` | |
| `thread_id` | Hilo o tesis del diagnóstico (Rower: «dos hilos») | |
| `implication` | Implicación hacia el diseño (interna) | |
| `proposal_ids[]` | Enlace a `proposal`, que es otra entidad | P2 |

Las «ideas para el modelo» de la ficha de registro de cada entrevista van a `proposal` en estado `idea`, nunca a `finding`.

#### 2.1.2 Pasos del consultor

1. Revisar la minuta (M4). Aceptar, editar o descartar los hallazgos que propone la IA, cada uno con su cita y su marca de tiempo.
2. Registrar hallazgos de contraste con los documentos (M3): lo que dice el documento frente a lo que se dijo en la entrevista.
3. Vincular cada hallazgo a unidades, procesos, sistemas y preguntas guía.
4. En la sesión semanal del equipo, revisar los grupos de duplicados que sugiere la IA, fusionar y validar (PM).
5. Asignar la criticidad a escala de la organización.
6. Revisar la cobertura de preguntas guía y abrir pedidos de evidencia: una pregunta para la próxima entrevista o un documento faltante.
7. Agrupar en hilos o tesis.
8. Armar el informe en M10 (§3).

#### 2.1.3 Pantallas

| Pantalla | Para qué | Componentes |
|---|---|---|
| Banco de hallazgos | Trabajar el volumen | Tabla densa con filtros (dimensión, unidad, tipo, estado, criticidad, fuente, sensible), acciones masivas y conteos en la cabecera |
| Ficha de hallazgo | Ver y defender un hallazgo | Evidencias con salto al punto de la transcripción, vínculos e historial |
| Tablero de diagnóstico | «¿Cómo vamos y dónde se concentra?» | V-D1, V-D3, V-D4, V-D9 |
| Duplicados | Depurar | Grupos que sugiere la IA, fusión con conservación de evidencias |
| Cobertura de preguntas guía | Saber si el informe podrá responder | V-D4 y pedidos de evidencia abiertos |
| Coherencia de discursos | Contrastar lo que dicen las áreas | V-D5 |
| Hilos | Construir la tesis | Hilo → hallazgos → secciones del informe |
| Madurez documental | Sostener la premisa documental | V-D8 y la tabla de criterios |

#### 2.1.4 Visuales

| Id | Visual | Datos | Pregunta que responde | Interacción |
|---|---|---|---|---|
| V-D1 | Heatmap área × dimensión (ECharts) | Hallazgos `validated` por unidad de primer nivel (VPE o VP) × dimensión. Color = suma ponderada por criticidad (Alta 3, Media-Alta 2, Media 1); las fortalezas, en una fila aparte | ¿Dónde se concentran los problemas? | Clic en la celda → lista → cita |
| V-D2 | Sankey fuente → dimensión → hilo | Evidencias de hallazgos validados | ¿De dónde sale cada conclusión? | Clic en un flujo → hallazgos |
| V-D3 | Ranking de tensiones recurrentes (barras horizontales, top 15) | Número de **entrevistas distintas** que sostienen cada tema, no número de menciones | ¿Qué se repite en toda la organización? | Clic → hallazgos |
| V-D4 | Matriz pregunta guía × tipo de fuente (semáforo) | Rojo sin evidencia · ámbar 1 fuente · verde ≥ 2 fuentes de tipo distinto (triangulada) | ¿Podemos responder cada pregunta? | Clic → abrir pedido de evidencia |
| V-D5 | Coherencia de discursos (matriz tema × entrevista) | ● coincide · ◑ matiza · ○ contradice | ¿Hay versiones distintas del mismo hecho? | Solo interno |
| V-D6 | Mapa de citas | Tarjetas de cita por hallazgo | ¿Qué lo sostiene literalmente? | Cita cliente o cita cruda (solo interna) |
| V-D7 | Barras apiladas tipo × dimensión | Hallazgos validados por tipo | ¿Hay fortalezas o solo brechas? | |
| V-D8 | Madurez documental (barras horizontales, nivel 1–5 por criterio) | Esquema de Rower: criterio, lo que exige, lo hallado y el nivel, con su referencia (ISO 9001 7.5, ARMA, BPMM, PEMM) | ¿Hay un sistema documental o solo documentos? | |
| V-D9 | Embudo de hallazgos | Propuesto → validado → en el informe | ¿Cuánto de lo que propone la IA sobrevive? | |
| V-D10 | Hallazgos validados por semana (plan vs real) | Serie semanal | ¿Llegamos al 29-ene? | |

#### 2.1.5 Reglas de negocio

| Id | Regla |
|---|---|
| R-DX-01 | Un hallazgo sin evidencia con ancla no pasa a `validated`. |
| R-DX-02 | La cita que va al cliente tiene 15 palabras o menos y no lleva nombres. La IA propone la versión anonimizada y el consultor la confirma. |
| R-DX-03 | **Anonimización por nivel.** Si en un área hay menos de 2 entrevistados *(default k = 2)*, lo que va al cliente atribuye la cita al nivel («una vicepresidencia del área operativa»), nunca al área. |
| R-DX-04 | La criticidad del informe se asigna a escala de la organización; la criticidad funcional se guarda aparte. |
| R-DX-05 | La tabla de síntesis lleva un bloque de fortalezas. Si no hay fortalezas, el bloque lo dice; no se omite. |
| R-DX-06 | Un hallazgo `sensitive` no se publica sin la aprobación explícita del PM, y nunca con una combinación de área y nivel que identifique a alguien. |
| R-DX-07 | La revisión de vocabulario vetado corre sobre `statement` e `implication` en todo bloque que sale al cliente. |
| R-DX-08 | Un hallazgo no prescribe. Si el enunciado contiene un verbo prescriptivo (crear, fusionar, integrar, separar), la revisión sugiere moverlo a `proposal`. |
| R-DX-09 | Un ítem documental en estado «no existe» crea un hallazgo candidato de tipo vacío. El consultor decide si lo valida. |
| R-DX-10 | Un hallazgo de criticidad Alta exige al menos 2 fuentes independientes: dos entrevistas, o una entrevista y un documento *(default)*. |
| R-DX-11 | Fusionar conserva todas las evidencias. Los códigos no se renumeran ni se reutilizan (lección de los frenos de Rower). |
| R-DX-12 | Cada pregunta guía termina con una respuesta (sección del informe) o con la declaración «no respondible con la evidencia disponible». Ninguna se omite en silencio. |

#### 2.1.6 Importaciones, exportaciones y calidad

- **Importa:** hallazgos propuestos por M4 (minuta) y M3 (contraste), y un CSV de hallazgos de proyectos que trabajaron fuera de la plataforma.
- **Exporta:** XLSX del banco (interno), DOCX de la tabla de síntesis por criticidad (anexo) y JSON.
- **Criterios de calidad:**
  - 100 % de los validados con evidencia; 100 % de los de criticidad Alta con al menos 2 fuentes.
  - Ninguna cita de más de 15 palabras ni con nombres en lo que sale al cliente.
  - Cada dimensión con al menos un hallazgo validado o una justificación.
  - Cada pregunta guía cerrada según R-DX-12.
  - **Precisión de la IA medida:** muestra aleatoria de hallazgos propuestos *(default 10 por cada 5 entrevistas)* contrastada con la transcripción, y la tasa registrada en el proyecto. Lo que no se mide se convierte en entusiasmo tecnológico.

---

### 2.2 Estructura (M6)

#### 2.2.1 Datos

| Entidad | Campos clave |
|---|---|
| `scenario` | `kind` (declared · real · proposed), nombre, `base_scenario_id`, estado (`draft` · `in_session` · `chosen` · `published` · `discarded`), versión, `frozen_at` |
| `unit` | `lineage_id` (la misma unidad a través de los escenarios), escenario, padre, denominación, `instance_type` (catálogo estatutario), nivel jerárquico, carácter (negocio · staff · apoyo · control), objetivo, `responsibilities[]`, `decisions_owned[]`, `functions[]`, comités, `change_mark`, `pending_decisions[]` (FK a M13), evidencia, nota de diseño (interna) |
| `relation` | Tipo: línea · funcional · staff o asesoría · coordinación; origen → destino |
| `committee` | Nombre, propósito, lidera, `core[]` (2–4 unidades), `extended[]`, cadencia, decide, insumo, salida (esquema de Rower) |
| `function` | Catálogo de funciones del proyecto (verbo + objeto) asignadas a unidades. Es la base de la regla de conservación |
| `delta_mark` (capa real) | DS doble sombrero · DR doble reporte · FE fuera de estructura · VA vacante · SO solape (tipos de Rower). En CCC se expresan por cargo o unidad, nunca por persona |

**Capas:**
- *Declarado:* lo que dicen el organigrama vigente, el manual de organización y el estatuto (bloques A y B).
- *Real:* el declarado más la capa de hecho, con evidencia de entrevistas y del conteo.
- *Propuesto:* copia del real (o del declarado) que se edita.

`change_mark` toma uno de estos valores: sin cambio · nueva · integra a otras · se integra en · cambia de dependencia · cambia de denominación · cambia de alcance. **No existe «elimina».**

#### 2.2.2 Marco estatutario, tramos y principios

**Catálogo `statutory_name`:** tipo de instancia (Presidencia, VP ejecutiva, VP, gerencia, …), patrón de denominación («Vicepresidencia de {ámbito}»), nivel, fuente (artículo del estatuto, documento del bloque A), estado (`statutory` · `adapted_in_use` · `not_provided`) y nota. Se carga desde el estatuto con extracción propuesta por la IA y confirmación del consultor.

| Id | Regla |
|---|---|
| R-ES-01 | Toda unidad propuesta usa un tipo de instancia del catálogo. Si no, el escenario no se puede publicar (error bloqueante). |
| R-ES-02 | Una denominación `adapted_in_use` se permite con advertencia y una nota que la justifique. Es el caso de la VP creada por el tema de IA, que los estatutos no prevén. |
| R-ES-03 | El proyecto no propone reformas estatutarias. Si un diseño las necesita, queda como decisión del comité «requiere adecuación estatutaria», fuera del entregable. |
| R-ES-04 | Una unidad hija no puede tener nivel igual o superior al de su padre, salvo el staff configurado. |
| R-ES-05 | **Tramo de control** = reportes directos en línea (el staff y la asesoría cuentan aparte, según configuración). Alerta fuera de `span_target` *(default 4–7, el criterio que usó Rower)*. |
| R-ES-06 | **Profundidad:** niveles entre la Presidencia y la unidad más baja de cada rama. Alerta por encima del máximo configurado. |
| R-ES-07 | **Unidad de mando:** una sola línea de reporte. Las relaciones funcionales se permiten y quedan marcadas. |
| R-ES-08 | **Conservación de funciones:** cada función del escenario base queda asignada en el propuesto o marcada «se descontinúa», con una justificación interna. Al cliente se le dice «sus funciones pasan a X». |
| R-ES-09 | Una unidad sin funciones genera alerta. Una función en más de una unidad sin relación explícita genera alerta de duplicidad. |
| R-ES-10 | Una unidad con decisiones pendientes se pinta en rojo. El escenario no pasa a `chosen` con decisiones abiertas, salvo las marcadas «escala a Presidencia». Cada decisión vive en un solo sitio (lección de Rower): si tiene unidad, va en la unidad. |
| R-ES-11 | Todo `change_mark` distinto de «sin cambio» se enlaza a al menos un hallazgo validado: la propuesta debe salir del diagnóstico. |
| R-ES-12 | Un escenario publicado es inmutable. Cambiarlo crea una versión nueva. |
| R-ES-13 | Toda instancia del propuesto tiene objetivo y entre 3 y 7 responsabilidades *(default)* antes de publicarse. Es el alcance de CCC: «objetivos y responsabilidades por instancia». |
| R-ES-14 | Un comité tiene una unidad líder del mismo escenario y un núcleo de 2 a 4 unidades *(default, de Rower)*. |

**Principios de diseño** (de la plantilla, tomados de Rower §2.2): especialización y división del trabajo; unidad de mando; tramo de control; equilibrio entre autoridad y responsabilidad; homogeneidad operativa; flexibilidad y adaptabilidad; escalabilidad y canales claros. Cada escenario propuesto completa, por principio, **«cómo lo cumple»** y **«tensión»**, como en `PRINCIPIOS` de Rower. Sin eso no entra a una mesa.

#### 2.2.3 Pasos del consultor

1. Cargar el marco estatutario (bloque A) en el catálogo.
2. Importar el conteo de personal (§2.4.5), que crea el escenario *real* con unidades y plazas. Construir el *declarado* desde el organigrama vigente (bloque B), importado como padre–hijo o dibujado.
3. Conciliar el declarado con el conteo: unidades que no están en el papel, cargos sin unidad.
4. Marcar la capa real (DS, DR, FE, VA, SO) con su evidencia.
5. Cargar el catálogo de funciones (manual de organización y entrevistas) y asignarlas.
6. Revisar los indicadores estructurales (V-E3 a V-E6).
7. Crear el escenario propuesto A como copia y editarlo: mover, crear, integrar, renombrar; objetivo, responsabilidades, decisiones y comités.
8. Completar los principios (cómo y tensión) y la tabla «conserva / cambia / por qué», como los `CAMBIOS` de Rower.
9. Pedir a la IA movimientos sugeridos con su justificación y cita a hallazgos. Se aplican solo con «Aplicar» y crean una versión nueva.
10. Preparar la mesa (M13, §4).

#### 2.2.4 Pantallas y visuales

| Pantalla | Componentes |
|---|---|
| Organigrama | Lienzo con selector de escenario y capa, ficha lateral de la unidad, escenas guardadas |
| Editor de escenario | Árbol + lienzo, arrastrar para mover, acciones con marca, validación en vivo (R-ES) |
| Capas de la estructura | Vista lógica sin unidades: niveles, qué hace cada uno y piezas que los cruzan (`CAPAS` de Rower) |
| Catálogo estatutario | Tabla editable con fuente |
| Funciones | V-E6 |
| Comités | V-E7 y fichas |
| Decisiones y premisas | Lista enlazada a M13 |
| Indicadores estructurales | V-E3 a V-E5, por escenario |

| Id | Visual | Datos | Pregunta |
|---|---|---|---|
| V-E1 | Organigrama interactivo (React Flow, de arriba abajo). Caja: denominación, tipo, insignia de dotación y marcas. Color por carácter. Zoom, colapso y escenas | `unit`, `relation` | ¿Cómo está organizada? |
| V-E2 | Capas declarado / real / propuesto + modo «Δ diferencias» | `scenario`, `delta_mark` | ¿Qué dice el papel y qué pasa en realidad? |
| V-E3 | Histograma de tramos: barras de reportes directos por unidad, con la banda objetivo sombreada y los valores fuera de banda en rojo | R-ES-05 | ¿Dónde se satura o se diluye el mando? |
| V-E4 | Profundidad jerárquica: barras por VPE con el número de niveles hasta la base | R-ES-06 | ¿Cuántos escalones hay hasta la ejecución? |
| V-E5 | Staff y negocio: barras apiladas por escenario (unidades y dotación) | carácter | ¿Cuánto de la estructura soporta y cuánto produce? |
| V-E6 | Matriz función × unidad: huecos en rojo, duplicidades en ámbar | `function` | ¿Qué hace nadie y qué hacen dos? |
| V-E7 | Grafo unidad–comité: núcleo con línea sólida, ampliado con línea punteada | `committee` | ¿Dónde se coordina lo transversal? |
| V-E8 | Tabla conserva / cambia (antes → ahora → por qué → hallazgo) | `proposal`, R-ES-11 | ¿Por qué cada cambio? |
| V-E9 | Evolución histórica: unidades por tipo en cada organigrama de los últimos 2 años (bloque B) | escenarios `declared` fechados | ¿Cómo ha cambiado la estructura con la estrategia? |
| V-E10 | Mapa de decisiones pendientes sobre el organigrama | M13 | ¿Qué falta decidir y dónde? |

#### 2.2.5 Importaciones, exportaciones y calidad

- **Importa:** el conteo de personal (§2.4.5); el organigrama en XLSX padre–hijo (`unit_code`, `unit_name`, `instance_type`, `parent_code`, `character`); el estatuto (texto → catálogo); los datos de Rower en F7.
- **Exporta:** SVG, PNG y PDF del organigrama por escenario y capa; XLSX de unidades padre–hijo; DOCX de fichas de instancia (objetivo, responsabilidades, decisiones, comités); JSON del escenario.
- **Calidad:**
  - Ningún error bloqueante de R-ES; toda alerta con justificación.
  - 100 % de las unidades del propuesto con objetivo y responsabilidades.
  - 100 % de las funciones conservadas o justificadas.
  - Los 7 principios completos.
  - 100 % de los cambios enlazados a hallazgos.

---

### 2.3 Procesos y sistemas (M7)

Submódulos:
- **M7a** Mapa global y sistemas: siempre activo.
- **M7b** Manual N0/N1: activable.
- **M7c** Circuito del negocio: activable.
- **M7d** SIPOC/PHVA y codificación documental: activable.

#### 2.3.1 Datos

| Entidad | Campos clave |
|---|---|
| `process` | Escenario, `code` (patrón configurable, M.N por defecto), nivel 0/1/2, banda (estratégico · operativo · soporte), nombre, dueño (unidad A), participantes, entradas y salidas, disparador, cadencia, producto, `maturity` (as-is · híbrido · to-be), fuente (entrevista, documento, buena práctica como APQC PCF o CIPS), sistemas |
| `system` | Nombre, tipo (núcleo transaccional, ERP, CRM, ofimática, desarrollo propio, SaaS externo), propio o de tercero, unidad dueña, estado (en uso · en implantación · en retiro), `nature_confirmed` (bool) |
| `process_unit` | Rol RACI (R · A · C · I) |
| `process_system` | Rol (registra · consulta · automatiza), o `none` («sin sistema») |
| `process_interface` | Proceso → proceso, sentido, intercambio |
| `station` (M7c) | `id`, ramal, etapa, título, unidad, jefe y tripulación (**roles**), pasos, `brakes[]` `{id fijo, grade: stops\|slow, text, evidence}`, señal de paso, `handoffs {ofi, ext, inf}`, procesos, fuentes, por confirmar |

#### 2.3.2 Reglas

| Id | Regla |
|---|---|
| R-PR-01 | El código es único y estable. Renumerar exige una tabla de equivalencias y propagar todas las referencias (lección de Rower). |
| R-PR-02 | Todo N1 cuelga de un N0. El N2 existe solo si `processes.levels` lo incluye. |
| R-PR-03 | RACI: exactamente una A por proceso, al menos una R, y la A coincide con el dueño. Una R sin A en su cadena genera alerta. |
| R-PR-04 | Un proceso sin sistema se marca «sin sistema» de forma explícita; el vacío no vale. |
| R-PR-05 | Dos o más sistemas con el mismo rol en un proceso generan alerta de duplicidad (el ejemplo del plan: tres herramientas para registrar requerimientos). |
| R-PR-06 | Un sistema sin procesos queda «huérfano». Un sistema sin unidad dueña genera alerta. Si no hay evidencia de qué es un sistema, `nature_confirmed = false` y así se dice. |
| R-PR-07 | En el mapa propuesto, cada dueño es una unidad del escenario de estructura elegido. Si cambia el escenario, la plataforma pide reasignar dueños. |
| R-PR-08 | **CCC:** procesos no se redocumentan. M7b está apagado y la ficha mínima es nombre, dueño, sistemas e interfaces. |
| R-PR-09 | Los frenos del circuito tienen código fijo y no se renumeran ni se reutilizan. Nombran roles, nunca personas, y están en tono formal. |
| R-PR-10 | Manual (M7b): secciones fijas (N0: 7; N1: 6); estado por sección; entre 5 y 8 políticas con evidencia; entre 4 y 6 riesgos; entre 2 y 5 indicadores. Tareas en imperativo (verbo + objeto). Los sistemas van como objetos de datos, no como carriles. Los ids de actividad son estables (`a5b`) para que las notas del comité no se desanclen. |
| R-PR-11 | La madurez no se muestra al lector del manual; alimenta la agenda de mejora. |
| R-PR-12 | Codificación (M7d): patrón configurable `{ORG}-{PROC}-{TIPO}-{NNN}`, con una tabla de tipos por nivel de la pirámide documental (modelo Iberia). La versión nace en 0, un cambio mayor crea versión nueva y los correlativos no se reutilizan. Son las fallas documentadas en el levantamiento ISO. |

#### 2.3.3 Pasos del consultor

1. Cargar el mapa vigente (bloque C) como escenario actual. Si no existe, se construye desde las entrevistas y la ausencia queda como hallazgo.
2. Cargar el inventario de sistemas (bloque D) y completarlo con los sistemas que la IA extrae de las minutas.
3. Relacionar proceso × unidad (RACI resumido por VP en CCC) y proceso × sistema.
4. Dibujar el flujo entre áreas. En CCC, la **autopista de transacciones** y la **autopista de proyectos** comparten personas.
5. Marcar cuellos de botella (frenos) con su evidencia.
6. Evaluar la madurez documental (V-D8).
7. En FD, copiar a mapa propuesto, reasignar dueños al escenario elegido y crear o integrar procesos.

#### 2.3.4 Visuales

| Id | Visual | Datos | Pregunta |
|---|---|---|---|
| V-P1 | Mapa tipo cadena de valor: 3 bandas (estratégicos arriba, operativos al centro con flecha, soporte abajo); cajas N0 con el conteo de N1 | `process` | ¿Qué hace la organización? |
| V-P2 | Matriz proceso × unidad (RACI): filas N1 agrupadas por N0, columnas por VP; al pie, una barra con las A de cada unidad | `process_unit` | ¿Quién responde por qué, y quién responde por demasiado? |
| V-P3 | Matriz proceso × sistema: fila «sin sistema» en rojo, celdas con duplicidad en ámbar | `process_system` | ¿Qué está sin soporte y qué está duplicado? |
| V-P4 | Grafo bipartito sistema–unidad | `system`, uso | ¿Qué sistemas son de todos y cuáles de nadie? |
| V-P5 | Circuito tipo línea de tren: troncal y ramales; frenos que detienen (rojo) o hacen lento (ámbar); una capa de sistemas con donut de traspasos por estación y un panel con el % de traspasos sin sistema (**cuenta traspasos, no volumen**) | `station` | ¿Dónde se frena el flujo? |
| V-P6 | **Dos autopistas (CCC):** carriles de operación regular y de portafolio de proyectos. Por unidad, cuántos procesos operativos lleva como R y en cuántos proyectos del portafolio (bloque A) participa. Las unidades que están en ambas se resaltan | `process_unit` + portafolio | ¿Dónde compiten la operación y los proyectos por la misma gente? |
| V-P7 | Sankey de traspasos entre VPs | `process_interface` | ¿Cómo fluye el trabajo entre áreas? |
| V-P8 | Madurez por N0: barras apiladas as-is, híbrido y to-be | `maturity` | ¿Cuánto del mapa opera hoy? |

#### 2.3.5 Importaciones, exportaciones y calidad

- **Importa:**
  - el mapa en XLSX (`code`, `level`, `name`, `parent_code`, `band`, `owner_unit`, `participants`, `systems`, `inputs`, `outputs`, `source`);
  - el JSON del mapa v18 de Rower (20 macroprocesos y 182 procesos);
  - el inventario de sistemas en XLSX (`system`, `type`, `vendor_or_own`, `owner_unit`, `processes`, `user_units`, `status`).
- **Exporta:** PDF del mapa, XLSX de las matrices, DOCX del manual (M7b) y, en F5, el XML BPMN de los diagramas.
- **Calidad:**
  - 100 % de los N1 con dueño (A).
  - 100 % de los N1 con sistema o con «sin sistema».
  - Ningún sistema huérfano sin nota.
  - 100 % de los frenos con evidencia.
  - Ningún dueño inexistente en el mapa propuesto.

---

### 2.4 Cargos y dotación (M8)

Submódulos:
- **M8a** Estructura patrón.
- **M8b** Dotación.
- **M8c** Descripciones v0.2.
- **M8d** Fichas de cargo.

#### 2.4.1 Datos

| Entidad | Campos clave |
|---|---|
| `job_family` | Código, nombre, unidad ancla |
| `job_level` | Orden, nombre, descripción, rango de competencias. Escalones por defecto, tomados del `PATRON` de Rower: director · gerente corporativo · gerente · coordinador o jefe · supervisor o especialista · analista III · II · I · auxiliar · operario. En CCC se construyen desde las escaleras de cargos vigentes (bloque B) |
| `pattern_position` | Familia × nivel → denominación; `variants[]` (matices por unidad, como el «Asistente de Gestión» de Rower en 8 familias) |
| `current_position` | El cargo como se llama hoy (del Excel), su versión normalizada y sus variantes de escritura |
| `crosswalk` | Cargo actual → cargo patrón, confianza y nota |
| `seat` | Unidad × cargo patrón × escenario: `current_qty`, `projected_min`, `projected_max`, `external_stable_qty`, `driver` (supuesto de cálculo), estado |
| `job_description` (M8c) | Esquema v0.2: encabezado; I objetivo; II responsabilidades agrupadas por proceso del mapa; III competencias genéricas y del cargo, con nivel; IV formación, experiencia y habilidades, y factores (dinero y bienes, equipos, gestión de procesos, personas, atención a clientes, información confidencial, resguardo de documentos); V riesgos laborales; relaciones internas y externas; marco normativo; pie automático |
| `job_card` (M8d) | Objetivo, entre 5 y 8 responsabilidades, reporta a, supervisa a, requisitos mínimos |

**Referencia Rower** (estructura patrón v4): 426 registros, **192 cargos actuales → 63 cargos patrón**, 15 familias y 8 niveles. Es la simplificación que V-C5 debe hacer visible.

#### 2.4.2 Reglas

| Id | Regla |
|---|---|
| R-CA-01 | Cada cargo actual corresponde a exactamente un cargo patrón, o queda «sin correspondencia» con nota. |
| R-CA-02 | Un cargo patrón por familia × nivel, salvo los matices declarados (parte común y matiz por unidad). |
| R-CA-03 | La denominación sigue el patrón del nivel («Coordinador(a) de {familia} II») y es coherente con la unidad y el marco estatutario: un VP dirige una Vicepresidencia. |
| R-CA-04 | Los niveles I · II · III existen solo si hay un criterio diferenciador documentado (escalera vigente o criterio propuesto). |
| R-CA-05 | **Prohibido por esquema:** salario, banda, grado salarial, evaluación de personas y, en CCC, asignar una persona a una plaza. Con `positions.staffing = aggregate`, esas columnas no existen. |
| R-CA-06 | La dotación proyectada es un rango con su `driver` explícito. Al cliente se le presenta como redistribución por VP y nunca como «excedente». |
| R-CA-07 | Una diferencia negativa de dotación en una unidad es `sensitive`. Solo se publica con la aprobación del PM y con visibilidad limitada al comité. |
| R-CA-08 | El personal externo estable se cuenta aparte; nunca se suma sin avisar. |
| R-CA-09 | El diagrama de posición se deriva de `reports_to` y `supervises`. Un cargo de mando supervisa al menos a un cargo. |
| R-CA-10 | Descripciones: sin nombres, tono formal y cláusula final automática. Las responsabilidades citan códigos de proceso de M7. |
| R-CA-11 | En CCC, los datos personales del Excel se descartan al importar. En modo nominal (Rower) viven en una tabla aparte con RLS restrictiva y nunca llegan al portal ni a una exportación para el cliente. |

#### 2.4.3 Pasos del consultor

1. Importar el conteo (§2.4.5).
2. Normalizar los cargos actuales: la IA agrupa variantes de escritura y el consultor confirma.
3. Definir familias y niveles desde las escaleras vigentes.
4. Armar la correspondencia actual → patrón.
5. Revisar la matriz familia × nivel (V-C3): huecos e inflación de denominaciones.
6. Con el escenario propuesto de M6, proyectar plazas por unidad con su `driver`.
7. Consolidar la aproximación de dotación por VP (mesa 2).
8. Si están activas, redactar descripciones o fichas (M8c/M8d), con borrador de IA y validación.

#### 2.4.4 Pantallas y visuales

Pantallas: importador · normalizador de cargos · familias y niveles · correspondencia · matriz familia × nivel · dotación por escenario · portada de descripciones por familia, con avance · editor de descripción v0.2 · fichas.

| Id | Visual | Datos | Pregunta | Portal |
|---|---|---|---|---|
| V-C1 | Treemap de dotación por unidad (área = dotación actual; color = VPE) | `seat.current_qty` | ¿Dónde está la gente? | Sí |
| V-C2 | Barras pareadas actual vs proyectado por VP, con el proyectado como rango | `seat` | ¿Cómo se redistribuye? | Solo para el comité |
| V-C3 | Heatmap familia × nivel: plazas por celda; celdas vacías; celdas con muchas variantes de cargo actual | `crosswalk`, `seat` | ¿Hay huecos o inflación de denominaciones? | Sí |
| V-C4 | Pirámide de niveles, actual superpuesto al propuesto | `job_level`, `seat` | ¿La forma tiene sentido? | Sí |
| V-C5 | Sankey cargo actual → cargo patrón → nivel | `crosswalk` | ¿Cuánto se simplifica? | Sí |
| V-C6 | Barras apiladas interno y externo estable por unidad | `seat` | ¿Cuánta operación depende de externos? | Comité |
| V-C7 | Tramo por cargo de mando | `reports_to` | ¿Supervisión razonable? | Interno |
| V-C8 | Avance de descripciones por familia | `job_description.status` | ¿Cómo vamos? | Interno |

#### 2.4.5 Importación del Excel de conteo de personal

**Proceso:**
1. Subir el archivo.
2. Detectar la hoja y la fila de encabezados.
3. Mapear columnas, y guardar ese mapeo como plantilla del cliente.
4. Ver la vista previa.
5. Correr las validaciones.
6. Confirmar como «Conteo {fecha de corte}».
7. Crear o actualizar las unidades del escenario *real* y las plazas `current_qty`.

| Columna esperada | Oblig. | Tipo | Uso | Validación |
|---|---|---|---|---|
| `fecha_corte` (nivel archivo) | Sí | fecha | Versión del conteo | Una por archivo |
| `vp_ejecutiva` | Sí | texto | Primer nivel del árbol | Contra el catálogo estatutario |
| `vicepresidencia` | Sí, si aplica | texto | Segundo nivel | La misma VP no puede colgar de dos VPE |
| `gerencia_o_direccion` | No | texto | Tercer nivel | Coherencia de ruta |
| `unidad_base` | No | texto | Cuarto nivel | Coherencia de ruta |
| `codigo_unidad` | No | texto | Llave estable si el cliente la tiene | Única |
| `cargo_actual` | Sí | texto | Normalización y correspondencia | No vacío |
| `codigo_cargo` | No | texto | Llave del cargo del cliente | |
| `nivel_o_escalon` | No | texto | Indicador de escalera (**nunca** salarial) | Se rechaza si parece monto |
| `tipo_vinculo` | Sí | lista | fijo · contratado · externo estable · pasante | Valores del catálogo |
| `estado_plaza` | No | lista | ocupada · vacante | |
| `cantidad` | Sí, si viene agregado | entero | Si es una fila por persona, vale 1 | Mayor que 0 |
| `sede` | No | texto | Caracas u otras | |
| `reporta_a_cargo` | No | texto | Sirve para diagrama y tramo | Debe existir en el archivo |

**Columnas que se descartan al importar** (se detectan por nombre y por patrón de contenido): nombre, apellido, cédula, correo, teléfono, número de ficha o de empleado, salario y fecha de nacimiento. Nunca se guardan. La bitácora de importación registra *qué columnas* se descartaron, no sus valores.

**Validaciones:**
- Los totales por VPE coinciden con los subtotales del archivo, si existen.
- Sin rutas incoherentes ni filas duplicadas.
- Los cargos sin correspondencia van a la cola del normalizador.

**Dato de CCC a conciliar:** en la reunión se dijeron dos composiciones del nivel de confianza (26 VP + 4 VPE y 24 VP + 6 VPE), las dos con 30 perfiles. El importador debe dar el número exacto.

#### 2.4.6 Exportaciones y calidad

- **Exporta:**
  - XLSX de estructura patrón: familia, nivel, cargo patrón, cargos actuales que le corresponden y plazas actuales y proyectadas por unidad;
  - DOCX y PDF de descripciones y fichas;
  - JSON.
- **Calidad:**
  - 100 % de los cargos actuales con correspondencia o con nota.
  - Toda familia con su cargo de mando.
  - Denominaciones coherentes con R-CA-03.
  - Cada rango proyectado con su `driver`.
  - Una prueba automática confirma que no hay columnas personales en la base del proyecto CCC.

---

## 3. Estructura del informe diagnóstico (CCC)

### 3.1 Preguntas guía

`[S]` La lámina de preguntas guía de la presentación de metodología no está en la transcripción. Esta lista se reconstruye del alcance acordado y de las secciones del instrumento, y se reemplaza al cargar la versión oficial en `guiding_question`.

| Id | Pregunta guía |
|---|---|
| PG-1 | ¿Qué retos estratégicos trae el cambio de misión (de prestar servicios de medios de pago a crear tecnología) y qué efecto tienen en la gobernanza y la estructura? |
| PG-2 | ¿Cómo está diseñada hoy la organización (VPs, unidades, relaciones, control y toma de decisiones) y dónde difiere lo declarado de lo real? |
| PG-3 | ¿Dónde ayuda y dónde limita la estructura actual: funciones duplicadas o que nadie hace, cuellos de botella, niveles, denominaciones que no reflejan el rol? |
| PG-4 | ¿Cómo se decide, dónde se escala y cómo se coordina, incluida la prioridad entre proyectos? |
| PG-5 | ¿Cómo fluye el trabajo entre áreas (la autopista de transacciones) y qué sistemas lo soportan? |
| PG-6 | ¿Cómo conviven los procesos regulares y la autopista de proyectos con la misma gente, y qué capacidad hay para la fábrica de software? |
| PG-7 | ¿Qué estructura de cargos y dotación tiene cada área y cómo corresponde a la estructura organizativa? |
| PG-8 | ¿Qué conviene mantener, qué crear y qué genera fricción en el modelo actual? |
| PG-9 | ¿Qué enseñan organizaciones homólogas, nacionales e internacionales? |
| PG-10 | Las tres preguntas principales que el patrocinador quiere responder con el proyecto (se piden en la primera entrevista, como se acordó en la reunión) |

### 3.2 Secciones y de dónde sale cada una

Esta estructura parte del informe de Fase 1 de Rower (12 secciones y anexos), adaptado al alcance de CCC. Se quita la arquitectura de IA (fuera de alcance), el cambio y la cultura pasan a etiqueta transversal, y se agregan homólogas e implicaciones para el diseño.

| § | Sección | Responde | Datos y visuales desde la plataforma | Reglas |
|---|---|---|---|---|
| 0 | Portada, control de versiones, confidencialidad | — | `deliverable.version`, fecha de corte | Destinatario: el comité directivo |
| 1 | **Resumen ejecutivo** (se redacta al final): 1.1 qué encontró (hilos) · 1.2 respuesta corta a cada PG · 1.3 decisiones que eleva al comité · 1.4 qué sigue | Todas | Hilos (M5), tabla PG → respuesta → sección, decisiones (M13) | Ninguna afirmación sin remisión a su sección; no se publica antes de que 3–11 estén validadas internamente |
| 2 | **Metodología y fuentes:** 2.1 enfoque · 2.2 marco de 6 dimensiones (tabla dimensión → sección) · 2.3 fuentes vivas · 2.4 fuentes documentales · 2.5 limitaciones | — | Cobertura de entrevistas por VPE (barras), línea de tiempo de entrevistas, barras apiladas del checklist A–F con «no existe» | 2.5 declara que la muestra es el nivel de máxima confianza y que no se entrevistaron niveles inferiores |
| 3 | **Contexto estratégico y retos** | PG-1 | Plan estratégico, líneas de negocio y portafolio (bloque A); hallazgos de estrategia; tabla reto → capacidad requerida | Lenguaje de proyección, no de «cambio» |
| 4 | **Diseño organizativo actual:** 4.1 declarado vs real · 4.2 dotación por VP · 4.3 tramos y niveles · 4.4 marco estatutario y denominaciones · 4.5 evolución en dos años · 4.6 duplicidades y vacíos de funciones | PG-2, PG-3 | V-E1/V-E2 (capas), V-C1, V-E3, V-E4, catálogo estatutario, V-E9, V-E6 | 4.2 sin diferencias de dotación; 4.6 con lenguaje de integración |
| 5 | **Gobernanza y toma de decisiones** | PG-4 | Matriz de autoridades (bloque A), comités actuales (V-E7), rutas de escalamiento, priorización del portafolio | |
| 6 | **Procesos y flujo entre áreas:** 6.1 mapa global actual · 6.2 autopista de transacciones · 6.3 dos autopistas · 6.4 traspasos entre VPs · 6.5 madurez documental · 6.6 indicadores existentes (fortaleza) | PG-5, PG-6 | V-P1, V-P5, V-P6, V-P7, V-D8 | Sin redocumentar procesos (R-PR-08) |
| 7 | **Sistemas que soportan la operación:** inventario, proceso × sistema, modelo de atención de requerimientos tecnológicos, gobierno y adopción de IA como área evaluada | PG-5 | Tabla de `system`, V-P3, V-P4 | No se diseña arquitectura de IA |
| 8 | **Talento, cargos y capacidad:** estructura de cargos y escaleras, correspondencia preliminar, externos estables, indicadores de talento, clima (referencia al estudio existente), carga frente a capacidad (cualitativo) | PG-7, PG-6 | V-C3, V-C5, V-C6, V-C4 | Sin salarios ni evaluación de personas; un indicador que no se entregó aparece como «no disponible» |
| 9 | **Buenas prácticas de organizaciones homólogas** | PG-9 | Entidad `benchmark` (referente, práctica, fuente pública citada, aplicabilidad) | El especialista externo no se menciona; toda práctica con fuente |
| 10 | **Síntesis de hallazgos:** 10.1 criterios de lectura · 10.2 tabla por criticidad · 10.3 fortalezas · 10.4 lectura transversal (hilos) | Todas | V-D1, V-D2, V-D3; tabla hallazgo · dimensiones · criticidad · implicación | R-DX-04, R-DX-05, R-DX-10 |
| 11 | **Implicaciones para el diseño del modelo** (preborrador rotulado) | PG-8 | Principios de diseño, tabla mantener / crear / revisar, criterios para la fase 2 | No incluye organigrama propuesto; bloque violeta; revisión de vocabulario |
| 12 | **Próximos pasos: la fase 2** | — | Mesas (temas y fechas), insumos pendientes del cliente, decisiones previas | |
| A | Inventario de entrevistas | — | Código, nivel, fecha, duración; el área agregada si hay menos de 2 entrevistados | R-DX-03 |
| B | Inventario documental A–F con estado | — | Checklist de M3 | |
| C | Glosario | — | Plantilla y proyecto | |
| D | Método: escalas de criticidad y madurez | — | Plantilla | |
| E | *(interno, no publicable)* Datos por verificar y alertas | — | Bloques `internal` | Se excluye por tipo de bloque |

### 3.3 Reglas del constructor (M10)

- **Tipos de bloque:** texto · gráfico vivo · tabla viva · cita · hallazgo · propuesta (violeta, «preborrador») · remisión · interno.
- **Congelamiento:** al enviar a validación del comité, cada gráfico y tabla vivos se guardan como foto (datos + SVG) con la versión. El PDF del 29-ene se puede reproducir meses después.
- **Indicador de evidencia por párrafo:** número de fuentes que lo sostienen. Un párrafo sin evidencia en las secciones 3 a 10 genera alerta.
- **Numeración calculada:** las secciones tienen id estable y número derivado. Reordenar propaga las referencias sola; en Rower eso fue trabajo manual con tabla de equivalencias.
- **Versión cliente y versión interna** se distinguen por el tipo de bloque, no editando a mano (lo que Rower dejó pendiente como «script que ampute anexos»).
- **IA:** borrador por sección **solo desde hallazgos `validated`**, con su cita. El consultor edita.
- **Exportación:** PDF y DOCX con la plantilla de UCAB.

### 3.4 Calendario propuesto del informe

| Ventana | Hito en la plataforma |
|---|---|
| 25-nov – 18-dic | Banco de hallazgos alimentado cada semana; esqueleto del informe con las PG cargadas; V-D4 revisado en cada sesión semanal |
| 21-dic – 8-ene (pausa del cliente) | Constructor M10 operativo con exportación (F3 núcleo); escenario actual de M6, M7 y M8 conciliado |
| 11 – 15-ene | Secciones 2 a 8 en borrador |
| 18 – 22-ene | Secciones 9 a 11 y revisión interna completa |
| 25 – 28-ene | Resumen ejecutivo, congelamiento y exportación final |
| 29-ene | Entrega o presentación al comité (modo presentación, §4.3) |

---

## 4. Soporte a las mesas de trabajo de la fase 2 (M13)

### 4.1 Formato de mesas

Participan el comité directivo (tres VPs) y el equipo consultor; las demás vicepresidencias no participan. La reunión planteó entre dos y tres mesas temáticas más una de cierre, o una sola mesa. La plataforma soporta los dos formatos (pregunta Q3, §6).

| Mesa | Objetivo | Pre-lectura en el portal | Insumos de la plataforma | Decisiones esperadas |
|---|---|---|---|---|
| M-1 Estructura | Elegir el modelo de estructura | Escenarios A/B congelados, principios, conserva / cambia | Comparador, V-E3 a V-E8, catálogo estatutario | Escenario base, ubicación de la fábrica de software, comités |
| M-2 Talento y dotación | Validar la estructura patrón y la aproximación de dotación | Estructura patrón, V-C3, V-C5 | V-C2 (solo comité), V-C4, drivers | Familias y niveles, denominaciones, criterios de dotación |
| M-3 Cierre | Consolidar el modelo y la hoja de decisiones | Modelo consolidado, decisiones abiertas | Escenario `chosen`, mapa propuesto, registro de decisiones | Decisiones que se elevan a Presidencia |

**Pre-lectura:** se publica en el portal *(default 3 días hábiles antes)*.

**Ciclo de cada mesa:**
1. Preparar el paquete: escenarios congelados, guion de vistas, preguntas de decisión con opciones.
2. Conducir la mesa en modo presentación y registrar en vivo.
3. Cerrar: minuta, decisiones y acciones.
4. Aplicar: versión nueva del escenario con las decisiones.
5. Confirmar: el comité valida la minuta en el portal.

### 4.2 Modo presentación en vivo

| Función | Detalle |
|---|---|
| Guion de vistas | Secuencia de vistas vivas (escena del organigrama, comparador, tabla, pregunta de decisión), armada desde los datos, no como láminas estáticas |
| Filtro para el cliente automático | Oculta evidencia interna, notas, lectura del equipo, nombres, hallazgos sensibles sin aprobar y bloques `internal` |
| Doble pantalla | El presentador ve notas privadas, el temporizador por punto de agenda, la vista siguiente y el checklist de decisiones; la proyección ve solo la vista |
| Interacción | Cambiar capa, zoom y escenas, resaltar una unidad, abrir su ficha |
| Hipótesis en vivo | Las ediciones van a una **rama de sesión** con marca de agua «borrador de sesión». El escenario oficial no cambia |
| Captura rápida | Un atajo registra una decisión, un acuerdo o un pendiente, anclado a la vista actual (unidad, plaza o proceso) |
| Respaldo sin conexión | PDF prerenderizado del guion para la sala del cliente si falla la red |
| Grabación | Si se graba, entra al pipeline de M4 con la plantilla «minuta de mesa» |

### 4.3 Comparador de escenarios

- **Modos:**
  - *lado a lado*, con zoom sincronizado;
  - *superpuesto*, con colores por `change_mark`;
  - *lista de diferencias* (unidad · antes · ahora · por qué · hallazgo).
- **Alcance:** hasta 3 escenarios a la vez (actual + A + B).
- **Tablero de métricas:** una columna por escenario, con semáforo contra el criterio de la plantilla.

| Métrica | Fuente | Criterio |
|---|---|---|
| Unidades por tipo y nivel | `unit` | — |
| Reportes directos a la Presidencia y por VPE | R-ES-05 | `span_target` |
| Tramo medio, máximo y unidades fuera de banda | R-ES-05 | 0 sin justificar |
| Profundidad máxima por rama | R-ES-06 | Máximo configurado |
| Proporción de staff y negocio | carácter | Informativo |
| Comités y unidades sin comité | `committee` | Informativo |
| Funciones sin asignar o duplicadas | R-ES-08/09 | 0 |
| Procesos sin dueño válido | R-PR-07 | 0 |
| Denominaciones fuera del catálogo | R-ES-01 | 0 |
| Dotación aproximada por VPE (solo M-2, en rango) | `seat` | Sensible |
| Decisiones abiertas | M13 | 0 al cierre |

Cada diferencia lleva su enlace a los hallazgos que la motivan (R-ES-11). Así la mesa discute evidencia, no preferencias.

### 4.4 Registro de acuerdos y decisiones

| Objeto | Qué es |
|---|---|
| Decisión | Pregunta con opciones y resultado |
| Acuerdo | Consenso sin opciones formales |
| Acción | Compromiso con rol responsable y fecha |
| Pendiente | Lo que no se resolvió o se eleva |

| Campo (`decision`) | Contenido |
|---|---|
| `code` | D-CCC-001, estable |
| `session_id`, `topic` | Mesa y tema |
| `question`, `options[]` | Cada opción con pros, contras e impacto en las métricas del comparador (calculado) |
| `team_recommendation` | Recomendación del equipo y su criterio |
| `outcome`, `stated_criterion` | Lo decidido y el criterio que expresó el comité |
| `status` | abierta · acordada · aplazada · escala a Presidencia · descartada |
| `links` | Unidades, plazas, procesos, hallazgos |
| `evidence` | Marca de tiempo en la grabación o en la minuta |
| `applied_in` | Versión del escenario donde se aplicó |

| Id | Regla |
|---|---|
| R-ME-01 | Una decisión acordada no cambia el escenario hasta que el PM pulsa «Aplicar», que crea una versión nueva con referencia a D-xxx. |
| R-ME-02 | Una decisión con impacto en dotación es `sensitive`. |
| R-ME-03 | La minuta se publica en el portal solo tras revisión del PM. El comité la confirma (valida · valida con ajustes · no valida). |
| R-ME-04 | Los `pending_decisions` de una unidad apuntan a la decisión; el texto no se duplica. |
| R-ME-05 | Las decisiones que se elevan a Presidencia se exportan en una hoja propia, «Decisiones que eleva el comité». |

**Visuales:** tablero por estado; decisiones abiertas por semana hasta la mesa de cierre; matriz decisión × unidades afectadas.

**Salida de la fase 2:** el entregable 2 compila el escenario `chosen`, sus fichas de instancia, el mapa propuesto, la estructura patrón con la dotación aproximada y el registro de decisiones.

---

## 5. Hoja de ruta por fases de producto

**Estimación relativa:** S < M < L, donde cada talla es aproximadamente el doble de la anterior. No incluye horas ni costos.

**Calendario CCC asumido** `[S]`: si la semana 1 es la del kickoff (16-nov), la semana 6 empieza el 11-ene (como se dijo en la reunión), el informe del 29-ene cierra la semana 8 y la fase 2 corre del 1-feb al 26-mar. El plan v0.1 dibuja hasta el 15-mar: hay que confirmar con la PM.

| Fase | Ventana | Objetivo | Talla | Depende de | Hito CCC que sostiene |
|---|---|---|---|---|---|
| F0 Arranque CCC | 24 – 25-nov | Que el equipo trabaje desde el día 1 | S | — | 1.ª entrevista, 25-nov |
| F1 Evidencia | 26-nov – 18-dic | Evidencia ordenada y diagnóstico en curso | M | F0 | 14 entrevistas antes de la pausa |
| F2 Organizativo actual | 14-dic – 8-ene | Escenario actual completo y visual | L | F1 (conteo, bloques B–D) | Insumo de las secciones 4 a 8 |
| F3 Informe y portal | 4 – 29-ene (núcleo antes del 11-ene) | Informe armado y publicado desde la plataforma | L | F1, F2 | Informe, 29-ene |
| F4 Modelo propuesto y mesas | 1-feb – cierre de la fase 2 | Diseñar y decidir con el comité | L | F2, F3 | Mesas y entregable 2 |
| F5 Manuales y cargos completos | Después de CCC | Módulos de documentación | L | F4 | — (Rower F3, futuros T3/T4) |
| F6 Multi-cliente y plantillas | Después de CCC, en paralelo con F5 | La metodología como plantilla editable | M | F4 | — |
| F7 Migración de Rower | Tras cerrar la fase en curso de Rower | Segundo cliente real | L | F5, F6 | — |
| F8 Analítica de portafolio y benchmarks | Con 3 o más proyectos cerrados | Ver el portafolio y comparar sin exponer clientes | M | F6, F7 | — |
| F9 Productización | Tras F8 | Producto para otras firmas | L | F6 a F8 y decisión de propiedad | — |

### F0 · Arranque CCC (S)
- **Objetivo:** acceso del equipo y la minuta funcionando antes del 25-nov.
- **Entregables:** repo, Supabase, auth y RLS base; cliente y proyecto CCC con su ficha (alcance, fuera de alcance, comité, reglas de discurso); usuarios del equipo; M4 mínimo (subir JSON → limpieza → anonimización → minuta con la plantilla actual); M3 mínimo (checklist A–F y carga); video de uso.
- **Dependencias:** token, correos del equipo, prompt de síntesis, un JSON de ejemplo.
- **Aceptación:**
  - Un consultor sube un JSON y obtiene la minuta con código CCC-Exx y sin nombres propios en menos de 5 minutos *(default)*.
  - Ninguna persona fuera del proyecto ve una fila (prueba de RLS).

### F1 · Evidencia (M)
- **Objetivo:** que la evidencia se ordene sola y el diagnóstico avance cada semana.
- **Entregables:**
  - M2 tablero;
  - plan de entrevistas con guion por nivel y preguntas críticas, y V de cobertura del guion;
  - ficha de registro (las ideas para el modelo van a `proposal`);
  - M5 banco de hallazgos con R-DX-01 a 12;
  - V-D1, V-D3, V-D4;
  - preguntas guía cargadas;
  - sesión semanal (agenda y acuerdos);
  - **importador del conteo, versión mínima** (el Excel ya está en manos del equipo).
- **Dependencias:** F0, instrumento final, lista de requerimientos final.
- **Aceptación:**
  - 100 % de las entrevistas realizadas con minuta `reviewed` en 72 h *(default)*.
  - Matriz de cobertura de PG visible.
  - Conteo importado y conciliado, sin columnas personales.

### F2 · Organizativo actual (L)
- **Objetivo:** aprovechar la pausa para tener la organización actual completa en la plataforma.
- **Entregables:**
  - M6 declarado y real: catálogo estatutario, capas, marcas Δ, funciones, V-E1 a V-E7 y V-E9;
  - M7a actual: mapa, sistemas, matrices V-P2 y V-P3, V-P6 dos autopistas, V-P7;
  - M7c circuito de la autopista de transacciones;
  - M8a lectura: familias, niveles, correspondencia preliminar, V-C1, V-C3, V-C5;
  - V-D8 madurez documental.
- **Dependencias:** bloques A–D recibidos; conteo conciliado.
- **Aceptación:**
  - Organigrama real navegable por las 30 posiciones de confianza.
  - Tramos y profundidad calculados.
  - Ningún N1 sin dueño o «sin sistema».
  - El equipo valida el escenario actual el 11-ene.

### F3 · Informe y portal (L)
- **Objetivo:** que el informe del 29-ene salga de la plataforma.
- **Entregables:**
  - **núcleo de M10 antes del 11-ene:** bloques, gráficos vivos, congelamiento, exportación a PDF y DOCX con la plantilla UCAB;
  - indicador de evidencia por párrafo;
  - borrador por IA desde hallazgos validados;
  - M9 validación por sección;
  - M11 portal (enlace mágico, publicado, descargas, subida de documentos, **sin IA**);
  - M1 portafolio ligero;
  - modo presentación, versión 1.
- **Dependencias:** F1, F2, plantilla visual de UCAB, decisión de propiedad antes de abrir el portal.
- **Aceptación:**
  - Informe exportado el 28-ene con todas las PG cerradas (R-DX-12).
  - Cero hallazgos sensibles sin aprobación.
  - Comité con acceso al portal probado en sus equipos.
  - Si el núcleo de M10 no está el 11-ene, se activa el respaldo: el informe se redacta en DOCX y la plataforma solo provee los gráficos exportados.

### F4 · Modelo propuesto y mesas (L)
- **Objetivo:** diseñar con el comité y salir con decisiones trazables.
- **Entregables:**
  - escenarios propuestos con R-ES-01 a 14 y principios;
  - comparador (§4.3);
  - **M13** completo (§4.4) y modo presentación con rama de sesión;
  - M7a propuesto con reasignación de dueños;
  - M8a/M8b estructura patrón y dotación agregada con drivers (V-C2, V-C4);
  - IA de movimientos sugeridos con «Aplicar»;
  - M12 asistente;
  - exportación del entregable 2.
- **Dependencias:** F2, F3, fecha de la primera mesa.
- **Aceptación:**
  - Escenario `chosen` sin errores bloqueantes.
  - 100 % de los cambios con hallazgo.
  - Decisiones abiertas = 0, o elevadas.
  - Minutas confirmadas por el comité.
  - Entregable 2 exportado.

### F5 · Manuales y cargos completos (L)
- **Objetivo:** que los proyectos T3 y T4 se lleven completos en la plataforma.
- **Entregables:**
  - M7b manual N0/N1 (secciones fijas, estado por sección, editor de flujo con carriles y exportación BPMN, validación por sección con notas ancladas a ids de actividad estables);
  - M7d ficha SIPOC/PHVA (entradas → proceso → salidas, clientes, proveedores, dueño, documentos, requisitos legales y técnicos, indicador, PHVA) y codificación documental;
  - M8c descripciones v0.2 con portada por familias y matices;
  - M8d fichas.
- **Dependencias:** F4 (escenarios), M9.
- **Aceptación:**
  - Una familia completa de cargos y un macroproceso completo de Rower reproducidos con paridad de contenido respecto a sus archivos actuales.
  - R-PR-10 y R-CA-10 automatizadas.

### F6 · Multi-cliente y plantillas (M)
- **Objetivo:** abrir un proyecto nuevo de cualquier tipo sin escribir código.
- **Entregables:**
  - editor de plantilla (tipos, fases, entregables, módulos, dimensiones, instrumentos, checklist, discurso, catálogos, parámetros);
  - herencia y versión (§1.2);
  - asistente de alta de proyecto;
  - biblioteca de instrumentos y de checklists.
- **Dependencias:** F4. La plantilla se extrae de CCC, no se diseña en abstracto.
- **Aceptación:** un PM crea un proyecto T3 de prueba con su guion y su checklist sin intervención técnica, y el proyecto CCC sigue intacto tras cambiar la plantilla base.

### F7 · Migración de Rower como segundo cliente (L)
- **Objetivo:** validar el modelo multi-cliente con el proyecto más rico que tiene UCAB.
- **Entregables:** ETL desde:
  - `estructura-tobe-datos.js` → M6;
  - `manual-procesos-datos.js` y `manual-contenido.js` → M7b;
  - `circuito-datos.js` → M7c;
  - `madurez-datos.js` → M5;
  - `descripciones-datos.js` y `estructura-patron-cargos-v4.json` → M8 en modo nominal y aislado;
  - entrevistas desde su Supabase → M4.

  Además, un modelo corporativo–país (`country_mirror`), una tabla de paridad y operación en paralelo.
- **Dependencias:** F5, F6; que cierre la fase en curso de Rower (no migrar en medio de un entregable).
- **Aceptación:**
  - Paridad en las vistas clave (organigrama To-Be, un manual de macroproceso, el circuito, una familia de cargos).
  - Ningún dato personal fuera de su tabla aislada.
  - El sitio actual de Rower sigue publicado hasta que el equipo apruebe el cambio.

### F8 · Analítica de portafolio y benchmarks (M)
- **Objetivo:** ver todo el portafolio y comparar proyectos sin exponer a ningún cliente.
- **Entregables:**
  - M1 completo (salud, carga por consultor, Gantt multi-proyecto);
  - métricas metodológicas: días de entrevista a minuta, precisión de la IA por proyecto, hallazgos por entrevista, ciclos de validación;
  - **benchmarks estructurales anonimizados:** tramo, profundidad, proporción de staff, cargos actuales por cargo patrón y madurez documental por sector y tamaño, con un mínimo de proyectos por agregado *(default k = 5)*.
- **Dependencias:** F6, F7 y una cláusula de uso agregado en los contratos (Q6).
- **Aceptación:** ningún agregado se muestra con menos de k proyectos, y no hay forma de entrar desde el benchmark al proyecto de origen (prueba de RLS).

### F9 · Productización (L)
- **Objetivo:** que otras firmas o unidades usen la plataforma.
- **Entregables:**
  - el inquilino pasa a ser la firma consultora (`firm`), con marca propia;
  - alta autoservicio;
  - documentación;
  - auditoría de seguridad;
  - política de retención y purga de evidencia;
  - términos de IA por país;
  - modelo comercial (por definir, sin cifras aquí).
- **Dependencias:** F6 a F8 y la decisión de propiedad (Q6).
- **Aceptación:** una segunda firma completa un proyecto T1 sin soporte de desarrollo y sin acceso a datos de UCAB.

---

## 6. Riesgos metodológicos y preguntas abiertas

### 6.1 Riesgos

| Id | Riesgo | Mitigación en la plataforma | Acción |
|---|---|---|---|
| RM-1 | **Reidentificación de entrevistados.** Con unas 14 entrevistas, casi una por VP, «código + área» identifica a la persona | R-DX-03 (k = 2), cita de 15 palabras o menos, anexo A agregado | Q1 |
| RM-2 | **Sesgo de la IA en minutas y hallazgos.** El semáforo de tono es subjetivo y sobre VPs con nombre es material sensible | El tono es solo interno y nunca se publica; los hallazgos de IA quedan en `proposed`; se mide la precisión | Muestreo desde F1 |
| RM-3 | **Sobreajuste a Rower** (holding familiar multipaís) en un consorcio con otra lógica | `country_mirror = off`, catálogos del cliente, la plantilla se extrae de CCC en F6 | — |
| RM-4 | **Dotación leída como reducción de personal** | R-CA-06/07, rango con driver, visibilidad limitada al comité, revisión de vocabulario | Q2 |
| RM-5 | **Estatuto incompleto o tardío:** propuestas sin denominación posible | R-ES-01 a 03; el estatuto es prioridad del bloque A | Pedirlo explícitamente en la semana 2 |
| RM-6 | **Muestra limitada al nivel de confianza:** la capa real por debajo de las VP no tiene testimonio | La capa real por debajo de VP solo con conteo y documentos; la limitación se declara en 2.5 | — |
| RM-7 | **Calendario:** el constructor del informe llega tarde (sprint 3 del plan), la pausa corta el trabajo del equipo y la numeración de semanas está sin confirmar (fin de la fase 2: 26-mar frente al 15-mar del plan) | F3 núcleo antes del 11-ene, con respaldo DOCX | Q5 y confirmar con la PM |
| RM-8 | **Cifras base inconsistentes:** 26 + 4 frente a 24 + 6 perfiles de confianza | El importador da el número exacto | Conciliar con el conteo |
| RM-9 | **Comité exigente y decisiones habladas sin registro** | M13, minuta confirmada por el comité y R-ME-01 | Q3, Q4 |
| RM-10 | **Desborde de alcance:** la plataforma «invita» a redocumentar procesos o diseñar IA | `processes.manual = off`, IA solo como área evaluada, R-PR-08 | — |
| RM-11 | **Datos personales en el Excel del conteo** | R-CA-11, descarte al importar, prueba automática | — |
| RM-12 | **Claude no figura como disponible en Venezuela** para usuarios finales del cliente | `portal.ai = off`; la IA corre del lado del servidor, solo en el admin | Revisar términos antes de F3 |
| RM-13 | **Grabaciones en cuentas personales** de un servicio de transcripción gratuito | Purga tras exportar; código sin nombre desde el origen | Cuenta del proyecto (ya está en el plan) |

### 6.2 Preguntas abiertas para el dueño

**Q1. ¿Cómo se atribuyen las citas en el informe?**
- A) Por área («VP de Tecnología»).
- B) Por nivel («una vicepresidencia del área operativa»), con k = 2.
- C) Sin citas textuales, solo paráfrasis.
- **Recomendada: B.** Mantiene la fuerza de la evidencia sin exponer a nadie en un cliente que pidió confidencialidad estricta.

**Q2. ¿Con qué granularidad se muestra la dotación proyectada?**
- A) Plazas exactas por cargo patrón y unidad.
- B) Rangos por VP, con su driver.
- C) Solo totales por VP ejecutiva.
- **Recomendada: B hacia el comité y A como cálculo interno.** Es la «aproximación» que se comprometió sin abrir la lectura de reducción.

**Q3. ¿Qué formato tienen las mesas de la fase 2?**
- A) Una sola mesa consolidada.
- B) Tres mesas: estructura · talento y dotación · cierre.
- C) Dos mesas: estructura con talento, y cierre.
- **Recomendada: B.** El intervalo entre mesas permite aplicar las decisiones como versión nueva y llevar a la siguiente mesa un escenario ya ajustado.

**Q4. ¿Dónde valida el comité?**
- A) En el portal, sección por sección (M9).
- B) En las mesas, con la secretaría registrando en vivo.
- C) Híbrido: se registra en la mesa y el comité confirma en el portal.
- **Recomendada: C.** Respeta cómo trabaja este comité (sesiones) y deja trazabilidad sin exigirle una herramienta nueva.

**Q5. ¿Adelantamos el núcleo del constructor del informe a la pausa?**
- A) Mantener el plan: M10 en el sprint 3, desde el 18-ene.
- B) Adelantar el núcleo (bloques, gráficos vivos, congelamiento, exportación) a antes del 11-ene.
- C) Redactar el informe del 29-ene en DOCX; la plataforma solo aporta gráficos.
- **Recomendada: B, con C como respaldo automático** si el núcleo no está listo el 11-ene.

**Q6. ¿De quién es la metodología y qué se puede agregar entre proyectos (F6 a F9)?**
- A) Todo es de UCAB.
- B) La plataforma es de Boosty; la metodología, las plantillas y los datos de clientes son de UCAB; los benchmarks son agregados anonimizados con cláusula contractual.
- C) Copropiedad.
- **Recomendada: B, decidida antes de abrir el portal al cliente (F3).** Además, a partir de las próximas propuestas, se incluye una cláusula de uso agregado y anonimizado. Sin esa cláusula, F8 no se construye.

---

## Anexo A · Entidades nuevas o ajustadas respecto al modelo del plan

| Entidad | Esquema | Módulo | Nota |
|---|---|---|---|
| `methodology_template`, `project_type`, `phase_template`, `deliverable_template`, `section_template`, `module_activation` | `core` | F6 (la semilla en F0) | La plantilla como datos |
| `diagnostic_dimension`, `guiding_question`, `finding_question` | `evidencia` | M5 | PG y cobertura |
| `proposal` (idea → preborrador → propuesta) | `org` | M5, M6 | Deslinde con `finding` |
| `thread` | `evidencia` | M5 | Hilos o tesis |
| `statutory_name` | `org` | M6 | Marco estatutario |
| `function`, `unit_function` | `org` | M6 | Conservación de funciones |
| `committee`, `committee_member` | `org` | M6 | Núcleo y ampliado |
| `delta_mark` | `org` | M6 | Capa real |
| `system`, `process_system`, `process_unit`, `process_interface` | `procesos` | M7a | Matrices |
| `station`, `brake` | `procesos` | M7c | Circuito |
| `doc_code_scheme`, `doc_type` | `procesos` | M7d | Codificación |
| `job_family`, `job_level`, `pattern_position`, `current_position`, `crosswalk`, `seat` | `org` | M8 | `seat` reemplaza a «plaza», con rango y driver |
| `job_description`, `job_card` | `org` | M8c/d | Esquema v0.2 |
| `work_session`, `decision`, `agreement`, `action_item`, `session_branch` | `entregables` | M13 | Mesas |
| `benchmark` | `evidencia` | M5 (§9 del informe) | Práctica de homólogas con fuente |
| `import_log` | `core` | Importadores | Columnas descartadas, sin valores |

## Anexo B · Trazabilidad

| Requisito CCC | Regla o visual | Fase |
|---|---|---|
| Confidencialidad, sin nombres | R-DX-02/03, R-CA-11, R-PR-09 | F0–F1 |
| Nunca hablar de reducción ni de desaparición de áreas | §1.7, R-ES-08, R-CA-06/07, R-DX-07 | F1–F4 |
| El marco estatutario no cambia | R-ES-01 a 03 | F2 |
| Mapa global sin redocumentar | R-PR-08, `processes.manual = off` | F2 |
| Estructura patrón espejo con dotación aproximada, sin reclasificar | R-CA-05/06, V-C2 | F4 |
| «No existe» también es información | R-DX-09, anexo B del informe | F1 |
| Procesos regulares y proyectos con la misma gente | V-P6 | F2 |
| Revisa el comité, no las VPs de área | M9, M13, §4.1 | F3–F4 |
| Objetivos y responsabilidades por instancia | R-ES-13 | F4 |
| Informe al 29-ene | §3, F3 | F3 |
