# Plataforma Consultores UCAB · Especificación del modelo de datos

**v0.1 · 23-nov-2026 · Boosty Digital para Consultores UCAB**
Base: `docs/plan-plataforma.html` (v0.1). Stack: Next.js 16 + Supabase (Postgres 17, RLS, Storage, Edge Functions) + Claude API.
Referencias reutilizadas: Rower (`proyectorower/supabase/schema.sql`, `migraciones/`, `informe/fase3/descripciones-datos.js`, `Insumos/mapa-procesos-kennex-v18.json`) e Iberia (`supabase/migrations/`).

---

## 0. Cómo leer este documento

- Cada tabla trae: columnas (tipo, nulabilidad, FK, CHECK), índices clave y **origen** (Rower / Iberia / nuevo).
- Para no repetir, las columnas estándar se resumen como **`+std`** (ver §1.6) y el aislamiento como **`+pid`** (`proyecto_id uuid not null references core.proyecto(id)`, desnormalizado a propósito para que la RLS no haga joins).
- Los nombres de tablas y columnas van en español, como en Rower e Iberia, para que el equipo consultor lea el esquema sin traducción.
- Lo que está marcado **[S0]…[S4]** indica en qué sprint nace (ver §9).

---

## 1. Principios

### 1.1 Multi-tenant por firma → cliente → proyecto
- `core.firma` es la raíz (hoy una sola: Consultores UCAB). Un `cliente` pertenece a una firma; un `proyecto` a un cliente.
- **Todo dato de trabajo cuelga de un proyecto** y lleva `proyecto_id` propio (aunque pueda deducirse por join). La RLS decide con una sola comparación indexada: `proyecto_id = any(core.mis_proyectos())`.
- El equipo consultor ve solo sus proyectos (salvo socio/admin, que ve toda la firma). El cliente ve solo **lo publicado** de los proyectos a los que fue invitado.
- El corpus de IA se indexa y consulta **por proyecto**; nunca hay búsqueda que cruce clientes (la función de búsqueda exige `proyecto_id`).

### 1.2 Escenarios para lo organizativo y los procesos
- Lo modelable (unidades, relaciones, comités, cargos, plazas, procesos, RACI, sistemas por proceso) vive dentro de un `core.escenario`: **Declarado**, **Real** (ambos "actual") y **Propuesto A/B…**
- Cada fila modelable tiene `id` (fila dentro del escenario) y **`ref`** (identidad estable entre escenarios, patrón de Iberia). Clonar un escenario copia filas con `id` nuevo y **el mismo `ref`**; comparar es un `full outer join` por `ref` (§6).
- A diferencia de Iberia, **no** usamos `vigencia daterange` ni `escenario_id null = realidad`: en consultoría no se administra la estructura del cliente en el tiempo, se la modela. Cada escenario es explícito.
- Las FK internas de un escenario son compuestas `(escenario_id, x_id)` para que la base **impida** que una unidad del Propuesto A cuelgue de una del Actual.

### 1.3 Snapshots inmutables al publicar
- Lo que llega al cliente nunca es una fila viva: es un **snapshot** (`entregables.snapshot`) con el contenido ya resuelto (texto, datos de gráficos, organigrama, mapa), su hash SHA-256 y sus archivos PDF/DOCX.
- Un snapshot no se edita ni se borra (trigger, patrón `flujos_tobe` / `estructura_tobe` de Rower). Corregir = congelar otra versión.
- Consecuencia de seguridad: las políticas del cliente solo tocan `portal.*` y `entregables.snapshot*`. **Ninguna política de cliente existe sobre `evidencia`, `org`, `procesos` ni `ia`.**

### 1.4 Auditoría
- `auditoria.evento`: solo inserción, encadenada por hash **por proyecto** (patrón `control.auditoria` de Iberia, con candado por proyecto en vez de global para no serializar toda la plataforma).
- Se auditan escrituras (trigger) y además lecturas sensibles explícitas: abrir transcripción, emitir URL firmada, publicar, descargar, ejecutar IA.

### 1.5 Soft delete
- Tablas editables: `eliminado_en timestamptz null`, `eliminado_por uuid null`. La RLS filtra `eliminado_en is null` con una política **restrictiva**.
- Borrado físico solo por `service_role` (procedimiento administrativo firmado, como `rower.actor`).
- No llevan soft delete (son inmutables o bitácoras): `snapshot`, `snapshot_seccion`, `veredicto` (se reemplaza, no se borra), `evento`, `descarga`, `ia.ejecucion`.
- Los códigos legibles **no se reutilizan** aunque la fila se elimine.

### 1.6 Convenciones
| Convención | Regla |
|---|---|
| PK | `id uuid primary key default gen_random_uuid()` (PG17 no trae `uuidv7()`; se ordena por `creado_en`). Bitácoras de alto volumen: `bigint generated always as identity`. |
| `+std` | `creado_en timestamptz not null default now()`, `creado_por uuid null default auth.uid() references core.perfil(id)`, `actualizado_en timestamptz not null default now()` (trigger `core.tocar()`), `actualizado_por uuid null`, `eliminado_en timestamptz null`, `eliminado_por uuid null`. |
| `+pid` | `proyecto_id uuid not null references core.proyecto(id)` + índice. |
| Estados | `text` + `CHECK` (máquinas de estado cerradas). Las transiciones las valida un trigger `guardia_*` (patrón Rower). |
| Vocabularios | `core.catalogo(tipo, clave)` editable por socio/admin, con FK vía columna generada (patrón Iberia `tipo_cat text generated always as ('…') stored`). Aplica a dimensión, tipo de hallazgo, tipo de unidad, bloque documental, tipo de entregable, nivel de entrevista. |
| Texto libre largo | `text` con `check (length(...) <= N)`; listas pequeñas de lectura entera en `jsonb` / `text[]` (patrón `fichas_perfil`). |
| Búsqueda | `tsvector generated always as (to_tsvector('spanish', …)) stored` + GIN (patrón Iberia/Rower). |
| Funciones de seguridad | `security definer stable set search_path = ''`, nombres calificados. |

### 1.7 Códigos legibles
Cada objeto que se menciona en reuniones tiene código humano (`CCC-E03`, `CCC-H-012`…), asignado por `core.siguiente_codigo()` con contador por proyecto y serie, **inmutable** una vez asignado (§7).

---

## 2. Esquemas y tablas

| Esquema | Contenido | Visible al cliente |
|---|---|---|
| `core` | firma, usuarios, clientes, proyectos, equipo, calendario, escenarios, catálogos, archivos, contadores, notificaciones | Solo `proyecto` (ficha resumida vía vista), `hito` publicable y su propio perfil |
| `evidencia` | guiones, entrevistas, transcripciones, minutas, hallazgos, requerimientos documentales, documentos | **Nunca** (solo vía función `portal.mis_solicitudes()`) |
| `org` | unidades, relaciones, comités, decisiones, cargos, plazas, importaciones | Nunca directo (solo snapshot publicado) |
| `procesos` | procesos por nivel, sistemas, RACI, proceso-sistema, cruces, flujos N0/N1 | Nunca directo (solo snapshot publicado) |
| `entregables` | plantillas, entregables, secciones, bloques, snapshots, validación (envío, veredicto, nota, respuesta) | Snapshot publicado; validación si es comité |
| `portal` | invitación, publicación, descarga | Sí, filtrado |
| `ia` | plantillas de prompt, ejecuciones, propuestas, corpus, embeddings, conversaciones | Nunca |
| `auditoria` | evento | Nunca |

---

### 2.1 Esquema `core`

#### `core.firma` [S0] · nuevo
| Columna | Tipo | Null | Notas |
|---|---|---|---|
| id | uuid | no | PK |
| slug | text | no | unique, `check (slug ~ '^[a-z0-9-]{3,40}$')` (`ucab-consultores`) |
| nombre | text | no | |
| identificador_fiscal | text | sí | |
| marca | jsonb | no | `default '{}'`: `{logo_archivo_id, colores{primario,…}}`. Logo lo entrega UCAB; no se genera. |
| config | jsonb | no | `default '{}'`: TTL de URLs, retención, modelo IA por defecto |
| +std | | | |

#### `core.perfil` [S0] · Rower `perfiles` generalizado
| Columna | Tipo | Null | Notas |
|---|---|---|---|
| id | uuid | no | PK, FK `auth.users(id) on delete cascade` |
| tipo | text | no | `check (tipo in ('equipo','cliente','servicio'))` |
| nombre | text | no | |
| correo | citext | no | unique |
| activo | boolean | no | default true |
| ultimo_acceso_en | timestamptz | sí | |
| +std | | | |

Se crea por trigger en `auth.users` con `tipo` tomado de la invitación; una cuenta sin invitación queda `activo=false` (patrón rol `pendiente` de Rower).

#### `core.miembro_firma` [S0] · nuevo
| Columna | Tipo | Null | Notas |
|---|---|---|---|
| id | uuid | no | PK |
| firma_id | uuid | no | FK `core.firma` |
| perfil_id | uuid | no | FK `core.perfil` |
| rol | text | no | `check (rol in ('socio_admin','miembro'))` |
| activo | boolean | no | default true |
| +std | | | unique `(firma_id, perfil_id)` |

#### `core.cliente` [S0] · nuevo
| Columna | Tipo | Null | Notas |
|---|---|---|---|
| id | uuid | no | PK |
| firma_id | uuid | no | FK `core.firma` |
| siglas | text | no | `check (siglas ~ '^[A-Z]{3,5}$')`, unique `(firma_id, siglas)` → `CCC` |
| razon_social | text | no | |
| nombre_corto | text | no | |
| identificador_fiscal | text | sí | |
| sector | text | sí | |
| pais | text | sí | ISO-3166 alfa-2 |
| marco_estatutario | text | sí | Resumen; las denominaciones permitidas van en `org.denominacion_permitida` |
| +std | | | |

#### `core.proyecto` [S0] · nuevo
| Columna | Tipo | Null | Notas |
|---|---|---|---|
| id | uuid | no | PK |
| firma_id | uuid | no | FK `core.firma` (desnormalizado para RLS de socio) |
| cliente_id | uuid | no | FK `core.cliente` |
| codigo | text | no | `check (codigo ~ '^[A-Z]{3,5}[0-9]?$')`, unique `(firma_id, codigo)`. Por defecto = siglas del cliente; segundo proyecto `CCC2` |
| nombre | text | no | |
| tipo | text | no | catálogo `tipo_proyecto` (diagnostico, rediseno, manual_procesos, cargos) |
| objetivo | text | no | |
| alcance | text[] | no | default `'{}'` |
| fuera_alcance | text[] | no | default `'{}'` |
| reglas_discurso | text[] | no | default `'{}'`. Se muestran en la ficha y en cada guion |
| modulos | text[] | no | default `'{}'`; `check (modulos <@ array['manual_procesos','descripciones_cargo','asistente','portal'])` |
| estado | text | no | `check (estado in ('propuesta','activo','pausado','cerrado','cancelado'))` |
| fecha_inicio | date | sí | |
| fecha_fin_prevista | date | sí | `check (fecha_fin_prevista >= fecha_inicio)` |
| confidencialidad | text | no | default `'estricta'`, `check in ('normal','estricta')`. Estricta: TTL corto, sin exportar transcripciones |
| config | jsonb | no | default `'{}'`: plantilla de minuta activa, umbrales del heatmap |
| +std | | | idx `(cliente_id)`, `(firma_id, estado)` |

#### `core.miembro_proyecto` [S0] · Rower `roles` + Iberia `profiles.rol`, llevado a proyecto
| Columna | Tipo | Null | Notas |
|---|---|---|---|
| id | uuid | no | PK |
| +pid | | | |
| perfil_id | uuid | no | FK `core.perfil` (tipo = 'equipo', validado por trigger) |
| rol | text | no | `check (rol in ('pm','consultor','coordinacion','especialista'))` |
| visible_en_publicables | boolean | no | default true. `especialista` → false: no figura en nada publicable (regla del plan) |
| desde | date | no | default current_date |
| hasta | date | sí | |
| activo | boolean | no | default true |
| +std | | | unique parcial `(proyecto_id, perfil_id) where activo and eliminado_en is null`; idx `(perfil_id) where activo` |

#### `core.usuario_cliente` [S0 tabla vacía, uso S3] · nuevo
| Columna | Tipo | Null | Notas |
|---|---|---|---|
| id | uuid | no | PK |
| perfil_id | uuid | no | FK `core.perfil` (tipo = 'cliente') |
| cliente_id | uuid | no | FK `core.cliente` |
| cargo_texto | text | sí | "VP de Arquitectura Empresarial" |
| activo | boolean | no | default true |
| +std | | | unique `(perfil_id, cliente_id)` |

#### `core.rol_cliente_proyecto` [S0 vacía, uso S3] · nuevo
| Columna | Tipo | Null | Notas |
|---|---|---|---|
| id | uuid | no | PK |
| +pid | | | |
| usuario_cliente_id | uuid | no | FK `core.usuario_cliente` |
| rol | text | no | `check (rol in ('enlace','comite','lector'))` |
| activo | boolean | no | default true |
| +std | | | unique `(proyecto_id, usuario_cliente_id)`; **unique parcial `(proyecto_id) where rol='enlace' and activo`** (enlace único, regla CCC). Trigger: el cliente del usuario = cliente del proyecto |

> El comité del cliente que valida entregables se modela como `rol='comite'`. No confundir con `org.comite` (comités de la organización que se diseñan).

#### `core.area` [S0] · nuevo (puente)
Áreas/VPs del cliente para etiquetar entrevistas y hallazgos **antes** de importar la estructura (S2).
| Columna | Tipo | Null | Notas |
|---|---|---|---|
| id | uuid | no | PK |
| +pid | | | |
| codigo | text | no | `check (codigo ~ '^[A-Z0-9-]{2,12}$')`, unique `(proyecto_id, codigo)` (`TEC`, `TH`) |
| nombre | text | no | |
| unidad_ref | uuid | sí | se casa con `org.unidad.ref` del escenario Real tras la importación |
| orden | int | no | default 0 |
| +std | | | |

#### `core.fase` [S1] · Rower `hitos` (Iberia) generalizado
| Columna | Tipo | Null | Notas |
|---|---|---|---|
| id | uuid | no | PK |
| +pid | | | |
| orden | smallint | no | unique `(proyecto_id, orden)` |
| nombre | text | no | "Fase 1 · entrevistas + documentos" |
| inicio | date | no | |
| fin | date | no | `check (fin >= inicio)` |
| +std | | | |

#### `core.semana` [S1] · nuevo
| Columna | Tipo | Null | Notas |
|---|---|---|---|
| id | uuid | no | PK |
| +pid | | | |
| fase_id | uuid | sí | FK `core.fase` |
| numero | smallint | sí | **null en pausas** (la numeración alrededor de la pausa está por confirmar con la PM) ; unique parcial `(proyecto_id, numero) where numero is not null` |
| tipo | text | no | `check (tipo in ('trabajo','pausa'))`, `check (tipo='trabajo' or numero is null)` |
| inicio | date | no | lunes; unique `(proyecto_id, inicio)` |
| fin | date | no | |
| seguimiento | text | sí | Notas de la agenda semanal del equipo (interno) |
| +std | | | |

#### `core.hito` [S1] · Iberia `control.hito_plataforma` generalizado
| Columna | Tipo | Null | Notas |
|---|---|---|---|
| id | uuid | no | PK |
| +pid | | | |
| fase_id | uuid | sí | FK `core.fase` |
| tipo | text | no | `check (tipo in ('entrega','comite','reunion','corte'))` |
| titulo | text | no | "Informe diagnóstico" |
| fecha | date | no | |
| entregable_id | uuid | sí | FK `entregables.entregable` (se agrega en S3) |
| publicable | boolean | no | default false. Solo `true` aparece en la línea de tiempo del portal |
| estado | text | no | `check (estado in ('previsto','cumplido','reprogramado','cancelado'))` |
| +std | | | idx `(proyecto_id, fecha)` |

#### `core.escenario` [S2] · Iberia `org.escenario` + Rower capas declarado/real/propuesto
| Columna | Tipo | Null | Notas |
|---|---|---|---|
| id | uuid | no | PK |
| +pid | | | |
| codigo | text | no | `ACT-D`, `ACT-R`, `PROP-A`…; unique `(proyecto_id, codigo)` |
| nombre | text | no | "Propuesto A" |
| tipo | text | no | `check (tipo in ('declarado','real','propuesto'))` |
| alcance | text[] | no | default `'{org,procesos}'`, `check (alcance <@ '{org,procesos,cargos}')` |
| origen_escenario_id | uuid | sí | FK `core.escenario` (de qué se clonó) |
| estado | text | no | `check (estado in ('borrador','en_revision','aprobado_interno','congelado','descartado'))` |
| congelado_en | timestamptz | sí | Congelado = no admite cambios (trigger en tablas hijas) |
| descripcion | text | sí | |
| +std | | | unique parcial `(proyecto_id) where tipo='real' and eliminado_en is null` (un solo Real) |

#### `core.catalogo` [S0] · Iberia `control.catalogo`
| Columna | Tipo | Null | Notas |
|---|---|---|---|
| tipo | text | no | PK compuesta `(tipo, clave)`: `dimension`, `tipo_hallazgo`, `tipo_unidad`, `bloque_documental`, `tipo_entregable`, `nivel_entrevista`, `tipo_proyecto` |
| clave | text | no | `check (clave ~ '^[a-z0-9_]+$' or tipo='bloque_documental')` (bloque: `A`…`F`) |
| nombre | text | no | |
| orden | int | no | |
| activo | boolean | no | Las claves en uso no se borran: se desactivan |
| meta | jsonb | no | default `'{}'` (color, icono) |

Semillas: dimensión = estrategia, estructura, gobernanza, procesos, sistemas, talento. Tipo de hallazgo = brecha, duplicidad, vacio, cuello_botella, fortaleza. Bloques = A estrategia y gobierno, B estructura y talento, C procesos, D sistemas, E marco normativo, F gobierno del proyecto.

#### `core.contador` [S0] · nuevo
| Columna | Tipo | Null | Notas |
|---|---|---|---|
| proyecto_id | uuid | no | PK compuesta `(proyecto_id, serie)` |
| serie | text | no | `E`, `H`, `DOC-B`, `ENT`, `SIS`, `DP`, `REQ-A`… |
| ultimo | int | no | default 0 |

#### `core.archivo` [S0] · Rower/Iberia `archivos` generalizado
Metadatos de todo objeto en Storage.
| Columna | Tipo | Null | Notas |
|---|---|---|---|
| id | uuid | no | PK |
| +pid | | | |
| bucket | text | no | `check (bucket in ('evidencia','documentos-cliente','entregables-publicados'))` |
| ruta | text | no | unique `(bucket, ruta)`; primer segmento = `proyecto_id` (check) |
| nombre_original | text | no | Se muestra al equipo, nunca al cliente si es evidencia |
| mime | text | no | |
| bytes | bigint | no | `check (bytes > 0)` |
| sha256 | text | no | `check (sha256 ~ '^[0-9a-f]{64}$')`; idx `(proyecto_id, sha256)` para detectar duplicados |
| origen | text | no | `check (origen in ('admin','portal','sistema','ia'))` |
| contiene_pii | text | no | default `'sin_revisar'`, `check in ('sin_revisar','no','si_retirada','si')` |
| retener_hasta | date | sí | Política de retención (ver §10) |
| +std | | | |

#### `core.notificacion` [S1] · Iberia `nucleo.notificacion`
| Columna | Tipo | Null | Notas |
|---|---|---|---|
| id | bigint | no | identity PK |
| proyecto_id | uuid | sí | FK `core.proyecto` |
| destinatario_id | uuid | no | FK `core.perfil`; idx `(destinatario_id, leida_en)` |
| tipo | text | no | `minuta_lista`, `documento_recibido`, `envio_validacion`, `nota_respondida`, `publicacion_nueva`… |
| titulo | text | no | |
| enlace | text | sí | ruta interna de la app |
| payload | jsonb | no | default `'{}'`; **nunca** contenido de evidencia si el destinatario es cliente |
| canal | text[] | no | default `'{inapp}'`, `<@ '{inapp,email}'` |
| enviada_en | timestamptz | sí | |
| leida_en | timestamptz | sí | |
| creado_en | timestamptz | no | |

---

### 2.2 Esquema `evidencia`

Todo `+pid`. **Política restrictiva "solo equipo" en todas las tablas** (§4).

#### `evidencia.guion` [S1] · Iberia guías por nivel
| Columna | Tipo | Null | Notas |
|---|---|---|---|
| id | uuid | no | PK |
| +pid | | | |
| codigo | text | no | `G-VP`, `G-GER`; unique `(proyecto_id, codigo, version)` |
| nombre | text | no | |
| nivel | text | no | catálogo `nivel_entrevista` (vp_ejecutiva, vp, gerencia, especialista) |
| version | smallint | no | default 1 |
| estado | text | no | `check in ('borrador','vigente','retirado')`; unique parcial `(proyecto_id, codigo) where estado='vigente'` |
| +std | | | |

#### `evidencia.guion_seccion` [S1] · nuevo
| Columna | Tipo | Null | Notas |
|---|---|---|---|
| id | uuid | no | PK |
| +pid | | | |
| guion_id | uuid | no | FK `evidencia.guion on delete cascade` |
| orden | smallint | no | unique `(guion_id, orden)` |
| titulo | text | no | "Estructura y capacidad". Es el "bloque" del semáforo de tono |
| dimension | text | sí | catálogo `dimension` |

#### `evidencia.pregunta` [S1] · nuevo
| Columna | Tipo | Null | Notas |
|---|---|---|---|
| id | uuid | no | PK |
| +pid | | | |
| seccion_id | uuid | no | FK `evidencia.guion_seccion on delete cascade` |
| orden | smallint | no | unique `(seccion_id, orden)` |
| texto | text | no | `check (length(texto) between 5 and 600)` |
| critica | boolean | no | default false. Base de la "cobertura de preguntas críticas" |
| dimension | text | sí | catálogo `dimension` |

#### `evidencia.entrevista` [S0] · Rower `entrevistas` + Iberia `entrevistas`
| Columna | Tipo | Null | Notas |
|---|---|---|---|
| id | uuid | no | PK |
| +pid | | | |
| codigo | text | no | `CCC-E03` (§7), unique, inmutable. **Sin nombre de la persona** |
| area_id | uuid | sí | FK `core.area` |
| nivel | text | sí | catálogo `nivel_entrevista` |
| cargo_generico | text | sí | "VP de área". Nunca nombre propio |
| guion_id | uuid | sí | FK `evidencia.guion` |
| consultor_id | uuid | sí | FK `core.perfil` (entrevistador principal) |
| programada_para | timestamptz | sí | |
| realizada_en | timestamptz | sí | |
| duracion_min | smallint | sí | `check (duracion_min between 1 and 600)` |
| modalidad | text | sí | `check in ('presencial','remota')` |
| estado | text | no | `check in ('por_agendar','agendada','grabada','transcrita','minuta','revisada','cancelada')`. Transiciones validadas por `evidencia.guardia_entrevista()` |
| etiquetas | text[] | no | default `'{}'` |
| notas_agenda | text | sí | Lo único libre que edita Coordinación |
| busqueda | tsvector | no | generada (codigo, cargo_generico, etiquetas) |
| +std | | | idx `(proyecto_id, estado)`, `(consultor_id, programada_para)`, GIN `busqueda` |

> El nombre del entrevistado **no se guarda** en la plataforma. Si el equipo necesita la correspondencia código ↔ persona, vive fuera (decisión §10).

#### `evidencia.transcripcion` [S0] · Iberia `fireflies_meta` + Rower `dialogo`
| Columna | Tipo | Null | Notas |
|---|---|---|---|
| id | uuid | no | PK |
| +pid | | | |
| entrevista_id | uuid | no | FK `evidencia.entrevista` |
| version | smallint | no | unique `(entrevista_id, version)` |
| vigente | boolean | no | unique parcial `(entrevista_id) where vigente` |
| origen | text | no | `check in ('fireflies_json','audio','manual')` |
| archivo_crudo_id | uuid | sí | FK `core.archivo` (bucket `evidencia`) |
| idioma | text | no | default `'es'` |
| hablantes | jsonb | no | `[{"etiqueta":"C1","rol":"consultor"},{"etiqueta":"E","rol":"entrevistado"}]` |
| dialogo | text | no | Texto limpio y anonimizado ("E: …") para la IA (patrón Rower: leer el JSON crudo triplica tokens) |
| anonimizada | boolean | no | default false; `check (not vigente or anonimizada)` (no hay vigente sin anonimizar) |
| ia_ejecucion_id | uuid | sí | FK `ia.ejecucion` |
| +std | | | |

#### `evidencia.transcripcion_segmento` [S0] · Iberia `transcripcion_segmentos`
| Columna | Tipo | Null | Notas |
|---|---|---|---|
| id | bigint | no | identity PK |
| proyecto_id | uuid | no | FK |
| transcripcion_id | uuid | no | FK `evidencia.transcripcion on delete cascade` |
| indice | int | no | unique `(transcripcion_id, indice)` |
| hablante | text | no | etiqueta anónima (`E`, `C1`) |
| inicio_seg | numeric(9,2) | no | `check (inicio_seg >= 0)` |
| fin_seg | numeric(9,2) | no | `check (fin_seg >= inicio_seg)` |
| texto | text | no | ya anonimizado |
| seccion_guion_id | uuid | sí | FK `evidencia.guion_seccion` (asignada por IA; habilita tono y cobertura por bloque) |
| tsv | tsvector | no | generada `spanish` |
| | | | idx `(transcripcion_id, inicio_seg)`, GIN `tsv` |

#### `evidencia.minuta` [S0] · prompt de síntesis actual + Rower ficha de registro
| Columna | Tipo | Null | Notas |
|---|---|---|---|
| id | uuid | no | PK |
| +pid | | | |
| entrevista_id | uuid | no | FK; unique parcial `(entrevista_id) where eliminado_en is null` |
| transcripcion_id | uuid | sí | FK (de qué versión salió) |
| plantilla_prompt_id | uuid | sí | FK `ia.plantilla_prompt` |
| estado | text | no | `check in ('borrador_ia','en_revision','revisada')` |
| resumen | text | sí | |
| hallazgos_por_dimension | jsonb | no | default `'{}'`: `{dimension: [texto…]}` (los hallazgos formales van a `evidencia.hallazgo`) |
| actores | text[] | no | cargos/áreas, nunca nombres |
| procesos_mencionados | text[] | no | |
| sistemas_mencionados | text[] | no | |
| fechas | jsonb | no | `[{fecha, evento}]` |
| tensiones | jsonb | no | `[{tema, t_seg}]` |
| tono_por_bloque | jsonb | no | `[{seccion_id, semaforo, nota}]`, semáforo ∈ verde / ámbar / rojo |
| cobertura | jsonb | no | resumen; el detalle está en `entrevista_cobertura` |
| recomendaciones | text | sí | |
| pendientes | text | sí | |
| contraste_documentos | text | sí | |
| ideas_modelo | text | sí | |
| lectura_equipo | text | sí | **Interna siempre**; nunca entra a un snapshot (check en `congelar_version`) |
| ia_ejecucion_id | uuid | sí | FK `ia.ejecucion` |
| revisada_por | uuid | sí | FK `core.perfil`; `check (estado <> 'revisada' or revisada_por is not null)` |
| revisada_en | timestamptz | sí | |
| +std | | | |

#### `evidencia.entrevista_cobertura` [S1] · nuevo
| Columna | Tipo | Null | Notas |
|---|---|---|---|
| entrevista_id | uuid | no | PK compuesta `(entrevista_id, pregunta_id)` |
| pregunta_id | uuid | no | FK `evidencia.pregunta` |
| proyecto_id | uuid | no | |
| estado | text | no | `check in ('cubierta','parcial','no_cubierta')` |
| segmento_id | bigint | sí | FK `evidencia.transcripcion_segmento` (dónde se cubrió) |
| origen | text | no | `check in ('ia','consultor')` |

#### `evidencia.hallazgo` [S1] · Iberia `hallazgos` (cita obligatoria) + Rower `hallazgos`/`fricciones`
| Columna | Tipo | Null | Notas |
|---|---|---|---|
| id | uuid | no | PK |
| +pid | | | |
| codigo | text | no | `CCC-H-012`, unique, inmutable |
| titulo | text | no | `check (length(titulo) between 5 and 200)` |
| enunciado | text | no | `check (length(enunciado) <= 2000)` |
| dimension | text | no | catálogo `dimension` |
| tipo | text | no | catálogo `tipo_hallazgo` |
| area_id | uuid | sí | FK `core.area` |
| impacto | text | sí | `check in ('alto','medio','bajo')` (intensidad del heatmap) |
| estado | text | no | `check in ('propuesto','validado','descartado','fusionado')` |
| fusionado_en_id | uuid | sí | FK `evidencia.hallazgo`; `check ((estado='fusionado') = (fusionado_en_id is not null))` |
| sensible | boolean | no | default false. Dotación/personas: no sale al portal sin aprobación del PM |
| publicable_aprobado_por | uuid | sí | FK `core.perfil`. Solo aplica si `sensible`; lo fija el PM vía RPC `evidencia.aprobar_publicacion(hallazgo)` (trigger rechaza que lo escriba otro rol) |
| origen | text | no | `check in ('ia','consultor')` |
| ia_ejecucion_id | uuid | sí | |
| validado_por | uuid | sí | |
| validado_en | timestamptz | sí | |
| busqueda | tsvector | no | generada |
| +std | | | idx `(proyecto_id, dimension, estado)`, `(proyecto_id, area_id)`, GIN `busqueda` |

**Regla "sin cita no hay hallazgo"** (Iberia): constraint trigger diferido que exige ≥1 `hallazgo_fuente` al commit.

```sql
create constraint trigger hallazgo_exige_fuente
  after insert or update of estado on evidencia.hallazgo
  deferrable initially deferred for each row
  execute function evidencia.verificar_fuente_hallazgo();
-- verificar_fuente_hallazgo(): si new.eliminado_en is null y no existe fila en
-- evidencia.hallazgo_fuente con hallazgo_id = new.id → raise exception
-- 'Un hallazgo necesita al menos una cita con su fuente'.
```

#### `evidencia.hallazgo_fuente` [S1] · Iberia `cita_textual` + `segmento_id`
| Columna | Tipo | Null | Notas |
|---|---|---|---|
| id | uuid | no | PK |
| +pid | | | |
| hallazgo_id | uuid | no | FK `evidencia.hallazgo on delete cascade` |
| tipo | text | no | `check in ('entrevista','documento')` |
| entrevista_id | uuid | sí | FK `evidencia.entrevista` |
| segmento_id | bigint | sí | FK `evidencia.transcripcion_segmento` |
| t_inicio_seg | int | sí | `[00:23:10]` = 1390 |
| t_fin_seg | int | sí | |
| documento_version_id | uuid | sí | FK `evidencia.documento_version` |
| pagina | int | sí | `check (pagina > 0)` |
| ubicacion | text | sí | Hoja/celda/lámina cuando no hay página |
| cita_textual | text | no | `check (length(btrim(cita_textual)) between 10 and 2000)` |
| cita_verificada | boolean | no | default false. La Edge Function comprueba que la cita exista en el segmento/página (guard contra citas inventadas por la IA) |
| +std | | | idx `(hallazgo_id)`, `(entrevista_id)`, `(documento_version_id)` |

```sql
check (
  (tipo = 'entrevista' and entrevista_id is not null and t_inicio_seg is not null
     and documento_version_id is null)
  or
  (tipo = 'documento' and documento_version_id is not null
     and (pagina is not null or ubicacion is not null) and entrevista_id is null)
)
```

#### `evidencia.hallazgo_vinculo` [S2] · Rower `fricciones.macro_id` generalizado
| Columna | Tipo | Null | Notas |
|---|---|---|---|
| hallazgo_id | uuid | no | PK compuesta `(hallazgo_id, objeto_tipo, objeto_ref)` |
| proyecto_id | uuid | no | |
| objeto_tipo | text | no | `check in ('unidad','proceso','sistema','cargo_patron','pregunta_guia','decision')` |
| objeto_ref | uuid | no | `ref` estable (vale en todos los escenarios) o `id` para pregunta_guia/decision |

#### `evidencia.requerimiento_documental` [S0] · lista de requerimientos CCC (bloques A–F)
| Columna | Tipo | Null | Notas |
|---|---|---|---|
| id | uuid | no | PK |
| +pid | | | |
| bloque | text | no | catálogo `bloque_documental` (`A`…`F`) |
| numero | smallint | no | unique `(proyecto_id, bloque, numero)` → `B-07` |
| descripcion | text | no | |
| estado | text | no | `check in ('solicitado','recibido','parcial','no_existe','fisico')`. "No existe" también es dato |
| solicitado_en | date | no | |
| fecha_limite | date | sí | |
| visible_portal | boolean | no | default true. Si false, el cliente no lo ve en "lo solicitado" |
| nota_interna | text | sí | |
| nota_cliente | text | sí | Lo que sí ve el enlace |
| +std | | | idx `(proyecto_id, bloque, estado)` |

#### `evidencia.documento` [S0] · Iberia `sgc.documento` simplificado
| Columna | Tipo | Null | Notas |
|---|---|---|---|
| id | uuid | no | PK |
| +pid | | | |
| codigo | text | no | `CCC-DOC-B-07` unique, inmutable |
| requerimiento_id | uuid | sí | FK `evidencia.requerimiento_documental` (null = aportado sin solicitud) |
| bloque | text | no | catálogo `bloque_documental` |
| titulo | text | no | |
| fecha_documento | date | sí | Fecha del propio documento |
| version_vigente | smallint | sí | |
| clasificacion_ia | text | sí | bloque sugerido por IA |
| +std | | | |

#### `evidencia.documento_version` [S0] · nuevo
| Columna | Tipo | Null | Notas |
|---|---|---|---|
| id | uuid | no | PK |
| +pid | | | |
| documento_id | uuid | no | FK `evidencia.documento` |
| numero | smallint | no | unique `(documento_id, numero)` |
| archivo_id | uuid | no | FK `core.archivo` |
| recibido_en | timestamptz | no | |
| recibido_via | text | no | `check in ('portal','correo','fisico','reunion')` |
| verificacion | text | no | `check in ('pendiente','aprobado','rechazado_pii','rechazado_marca_agua','rechazado_otro')` |
| verificado_por | uuid | sí | |
| paginas | int | sí | |
| texto_extraido | boolean | no | default false (el texto vive en `ia.corpus_*`) |
| +std | | | |

---

### 2.3 Esquema `org`

Todas las tablas modelables: `+pid`, `escenario_id uuid not null`, `ref uuid not null default gen_random_uuid()`, `unique (escenario_id, ref)`, `unique (escenario_id, id)` (para FK compuestas), trigger `org.bloqueo_escenario()` que rechaza cambios si el escenario está `congelado`.

#### `org.unidad` [S2] · Iberia `org.unidad` + Rower `estructura_tobe.DIRECCIONES`
| Columna | Tipo | Null | Notas |
|---|---|---|---|
| id, +pid, escenario_id, ref | | no | ver arriba |
| padre_id | uuid | sí | FK `(escenario_id, padre_id) → org.unidad(escenario_id, id)`. Línea jerárquica principal (árbol del organigrama). Trigger anti-ciclo (patrón `evitar_ciclo_gerente` de Rower) |
| codigo | text | sí | `VPE-OPS`; unique parcial `(escenario_id, codigo)` |
| nombre | text | no | |
| tipo | text | no | catálogo `tipo_unidad` (presidencia, vp_ejecutiva, vp, gerencia, coordinacion, comite_staff…) |
| caracter | text | no | `check in ('negocio','staff','soporte')` |
| objetivo | text | sí | |
| responsabilidades | text[] | no | default `'{}'` |
| decisiones | text[] | no | default `'{}'` |
| marca | text | no | default `'sin_cambio'`, `check in ('sin_cambio','nueva','fusiona','cambia','se_integra','elimina')` (intención declarada; el diff real se calcula, §6) |
| orden | int | no | default 0 |
| certeza | text | no | default `'hecho'`, `check in ('hecho','inferencia')` (Iberia) |
| fuente | text | sí | "Excel conteo 20-nov, hoja VPs" |
| +std | | | idx `(escenario_id, padre_id)`, `(proyecto_id, ref)` |

#### `org.unidad_linaje` [S4] · nuevo
Fusiones y divisiones, donde el `ref` no basta.
| Columna | Tipo | Null | Notas |
|---|---|---|---|
| id | uuid | no | PK |
| +pid | | | |
| escenario_id | uuid | no | escenario propuesto donde ocurre |
| origen_ref | uuid | no | ref en el escenario base |
| destino_ref | uuid | no | ref en el propuesto |
| tipo | text | no | `check in ('fusiona','divide','integra','renombra')` |
| nota | text | sí | |

#### `org.relacion` [S2] · Rower `org_flujos` / `org_flujo_pares`
Relaciones no jerárquicas (la jerárquica principal es `padre_id`).
| Columna | Tipo | Null | Notas |
|---|---|---|---|
| id, +pid, escenario_id, ref | | | |
| origen_id | uuid | no | FK compuesta a `org.unidad` |
| destino_id | uuid | no | FK compuesta a `org.unidad`; `check (origen_id <> destino_id)` |
| tipo | text | no | `check in ('reporta','funcional','coordina','presta_servicio')`. `reporta` aquí = línea secundaria (doble reporte) |
| descripcion | text | sí | |
| +std | | | unique `(escenario_id, origen_id, destino_id, tipo)` |

#### `org.comite` [S2] · Rower `org_comites` / `estructura_tobe.COMITES`
| Columna | Tipo | Null | Notas |
|---|---|---|---|
| id, +pid, escenario_id, ref | | | |
| nombre | text | no | |
| tipo | text | no | `check in ('directivo','tactico','operativo','proyecto')` |
| objetivo | text | sí | |
| decide | text[] | no | default `'{}'` |
| preside_unidad_id | uuid | sí | FK compuesta a `org.unidad` |
| frecuencia | text | sí | |
| marca | text | no | igual que unidad |
| +std | | | |

#### `org.comite_miembro` [S2] · nuevo
| Columna | Tipo | Null | Notas |
|---|---|---|---|
| comite_id | uuid | no | PK compuesta `(comite_id, unidad_id)` |
| escenario_id | uuid | no | FK compuestas a comité y unidad (mismo escenario) |
| unidad_id | uuid | no | |
| rol | text | no | `check in ('preside','miembro','secretaria','invitado')` |

#### `org.decision_pendiente` [S2] · Iberia `control.decision_plataforma` + plan M6
| Columna | Tipo | Null | Notas |
|---|---|---|---|
| id | uuid | no | PK |
| +pid | | | |
| codigo | text | no | `CCC-DP-03` |
| escenario_id | uuid | sí | FK `core.escenario` |
| objeto_tipo | text | sí | `check in ('unidad','comite','proceso','cargo_patron')` |
| objeto_ref | uuid | sí | |
| pregunta | text | no | |
| opciones | jsonb | no | default `'[]'`: `[{clave, texto, pros, contras}]` |
| decide | text | no | `check in ('equipo','comite_cliente')` |
| estado | text | no | `check in ('abierta','resuelta','descartada')` |
| resolucion | text | sí | `check (estado <> 'resuelta' or resolucion is not null)` |
| hito_id | uuid | sí | FK `core.hito` (en qué mesa se resuelve) |
| +std | | | |

#### `org.denominacion_permitida` [S2] · nuevo (marco estatutario)
| Columna | Tipo | Null | Notas |
|---|---|---|---|
| id | uuid | no | PK |
| cliente_id | uuid | no | FK `core.cliente` (vale para todos sus proyectos) |
| tipo_unidad | text | no | catálogo |
| denominacion | text | no | "Vicepresidencia Ejecutiva" ; unique `(cliente_id, tipo_unidad, denominacion)` |
| fuente | text | sí | artículo/estatuto |

Una vista `org.v_denominacion_fuera_de_marco` lista unidades cuyo `nombre` no empieza por una denominación permitida de su tipo.

#### `org.familia` · `org.nivel` [S2 tablas, UI S4] · Rower patrón v4 (`descripciones-datos.js: familias`) + Iberia `org.cargo.familia/nivel`
`org.familia`: `id`, `+pid`, `codigo text not null check (codigo ~ '^[A-Z]{2,4}$')` unique `(proyecto_id, codigo)` (`PRE`, `JUR`), `nombre`, `orden`, `+std`.
`org.nivel`: `id`, `+pid`, `codigo text` (`N1`…), `nombre` ("Supervisión y coordinación"), `orden smallint` (1 = más alto; alimenta la pirámide), `tramo text`, `+std`, unique `(proyecto_id, codigo)`.

#### `org.cargo_patron` [S2 tablas, UI S4] · Rower patrón v4 + Iberia `org.cargo`
| Columna | Tipo | Null | Notas |
|---|---|---|---|
| id, +pid, escenario_id, ref | | | escenario Real = estructura de cargos actual; Propuesto = estructura patrón |
| codigo | text | sí | `SSG-35` (código del cliente) |
| denominacion | text | no | "Coordinador(a) de Servicios Generales II" |
| familia_id | uuid | sí | FK `org.familia` |
| nivel_id | uuid | sí | FK `org.nivel` |
| sinonimos | text[] | no | default `'{}'` (Iberia; cruza denominaciones del Excel) |
| proposito | text | sí | |
| marca | text | no | igual que unidad |
| +std | | | unique parcial `(escenario_id, codigo)` |

#### `org.plaza` [S2 tablas, UI S4] · Iberia `org.plaza` (conteo, sin personas)
| Columna | Tipo | Null | Notas |
|---|---|---|---|
| id, +pid, escenario_id, ref | | | |
| unidad_id | uuid | no | FK compuesta a `org.unidad` |
| cargo_patron_id | uuid | no | FK compuesta a `org.cargo_patron` |
| reporta_a_id | uuid | sí | FK compuesta a `org.plaza` |
| dotacion | int | no | `check (dotacion >= 0)` |
| externos_estables | int | no | default 0, `check (>= 0)` (personal externo estable del plan) |
| certeza | text | no | `check in ('hecho','aproximacion')`. En Propuesto: "aproximación, no reclasificación" |
| fuente | text | sí | |
| +std | | | unique `(escenario_id, unidad_id, cargo_patron_id)` |

Dotación actual vs proyectada = misma consulta en escenario Real y Propuesto, unidas por `ref` (§6). **Sin salarios ni personas** (fuera de alcance CCC).

#### `org.descripcion_cargo` [S4, módulo `descripciones_cargo`] · Rower esquema v0.2
| Columna | Tipo | Null | Notas |
|---|---|---|---|
| id | uuid | no | PK |
| +pid | | | |
| cargo_patron_ref | uuid | no | |
| version | smallint | no | unique `(proyecto_id, cargo_patron_ref, version)` |
| estado | text | no | `check in ('borrador','revision','validada')` |
| contenido | jsonb | no | Esquema v0.2: `{objetivo, reporta_a, supervisa_a[], responsabilidades[{proceso, titulo?, items[]}], competencias{tramo, nivel{genericas,del_cargo}, del_cargo[]}, tecnicas{formacion, experiencia, habilidades[]}, especificas{factor: valor}, relaciones{internas[], externas[]}, riesgos[]}`. CHECK de claves mínimas con `jsonb_typeof` |
| +std | | | |

#### `org.import_lote` / `org.import_fila` [S2] · Rower `personal` (staging) generalizado
`org.import_lote`: `id`, `+pid`, `tipo check in ('conteo_personal','mapa_procesos','fireflies')`, `archivo_id` FK `core.archivo`, `sha256` (unique `(proyecto_id, tipo, sha256)` → idempotencia), `escenario_id` destino, `estado check in ('cargado','validado','con_errores','aplicado','revertido')`, `resumen jsonb` (conteos, advertencias), `columnas_descartadas text[]` (PII detectada), `+std`.
`org.import_fila`: `id bigint identity`, `lote_id` FK cascade, `numero int`, `datos jsonb` (fila normalizada **sin PII**), `errores text[]`, `destino_ref uuid` (qué creó).

---

### 2.4 Esquema `procesos`

Mismo patrón de escenario que `org` (`escenario_id`, `ref`, FK compuestas, bloqueo por congelado).

#### `procesos.proceso` [S2] · Rower `macroprocesos`/`procesos`/`procedimientos` + mapa v18 + Iberia `sgc.proceso`
| Columna | Tipo | Null | Notas |
|---|---|---|---|
| id, +pid, escenario_id, ref | | | |
| padre_id | uuid | sí | FK compuesta a `procesos.proceso`; `check ((nivel = 0) = (padre_id is null))` |
| nivel | smallint | no | `check (nivel between 0 and 2)` (0 macro, 1 proceso, 2 subproceso) |
| codigo | text | no | `M.N` (§7). `check (codigo ~ '^[0-9]{1,2}(\.[0-9]{1,2}){0,2}$')`, y nº de puntos = nivel (trigger). unique `(escenario_id, codigo)` |
| nombre | text | no | |
| categoria | text | no | `check in ('estrategico','operativo','soporte')` (en nivel 1–2 se hereda del macro por trigger) |
| alcance | text | sí | |
| dueno_unidad_id | uuid | sí | FK compuesta a `org.unidad` (mismo escenario) |
| dueno_texto | text | sí | Lo que dice la fuente hasta casarlo con una unidad (Iberia) |
| participantes | text[] | no | default `'{}'` |
| cadencia | text | sí | |
| disparador | text | sí | |
| entradas | text[] | no | default `'{}'` |
| salidas | text[] | no | default `'{}'` (mapa v18 `output`) |
| madurez | text | sí | `check in ('as_is','hibrido','to_be','sin_determinar')` (mapa v18) |
| naturaleza | text | no | default `'levantado'`, `check in ('levantado','propuesta_consultora','sin_determinar')` (Rower `procedimientos.naturaleza`: no hacer pasar una propuesta por hallazgo) |
| marca | text | no | igual que unidad |
| fuentes_texto | text | sí | Referencias **anonimizadas** ("E-01 · líneas 35-37") |
| ficha | jsonb | no | default `'{}'`. Manual N0/N1 si el módulo está activo: `{objetivo, riesgos[], kpis[], excepciones[]}` (Iberia ficha PHVA) |
| orden | int | no | |
| +std | | | idx `(escenario_id, padre_id, orden)`, GIN trigram opcional en `nombre` |

#### `procesos.sistema` [S2] · Rower `macroproceso_sistemas` / `sistemas_por_pais`
Inventario **por proyecto** (no por escenario): un sistema existe o se propone; su uso por proceso sí es por escenario.
| Columna | Tipo | Null | Notas |
|---|---|---|---|
| id | uuid | no | PK |
| +pid | | | |
| codigo | text | no | `CCC-SIS-04` |
| nombre | text | no | unique `(proyecto_id, lower(nombre))` |
| tipo | text | sí | `check in ('erp','core','crm','bpm','colaboracion','desarrollo','analitica','propio','otro')` |
| proveedor | text | sí | |
| estado | text | no | `check in ('existente','propuesto','a_retirar')` |
| unidad_responsable_ref | uuid | sí | |
| +std | | | |

#### `procesos.proceso_unidad` (RACI) [S2] · Rower RACI del manual + plan M7
| Columna | Tipo | Null | Notas |
|---|---|---|---|
| escenario_id | uuid | no | |
| proceso_id | uuid | no | FK compuesta `(escenario_id, proceso_id)` |
| unidad_id | uuid | no | FK compuesta `(escenario_id, unidad_id)` → **imposible cruzar escenarios** |
| rol | text | no | `check in ('R','A','C','I')` |
| proyecto_id | uuid | no | |
| nota | text | sí | |
| | | | PK `(escenario_id, proceso_id, unidad_id, rol)`; unique parcial `(escenario_id, proceso_id) where rol='A'` (un solo A) |

#### `procesos.proceso_sistema` [S2] · nuevo
| Columna | Tipo | Null | Notas |
|---|---|---|---|
| escenario_id | uuid | no | |
| proceso_id | uuid | no | FK compuesta |
| sistema_id | uuid | no | FK `procesos.sistema` |
| proyecto_id | uuid | no | |
| uso | text | no | `check in ('principal','apoyo','manual_paralelo')` (detecta duplicidades y huecos) |
| | | | PK `(escenario_id, proceso_id, sistema_id)` |

#### `procesos.cruce` [S2] · Rower `cruces_procesos` (autopista de transacciones)
`id`, `+pid`, `escenario_id`, `origen_id`/`destino_id` (FK compuestas a proceso), `tipo check in ('troncal','cruce_documentado','externa')`, `etiqueta`, `cuello_botella boolean default false`, `hallazgo_ref uuid null`, `+std`.

#### `procesos.flujo_version` [S4, módulo `manual_procesos`] · Rower `flujos_tobe`
`id`, `+pid`, `escenario_id`, `proceso_ref`, `version int` (fija el trigger con `pg_advisory_xact_lock`), `flujo jsonb` (`check jsonb_typeof(flujo->'actividades')='array' and …diagrama.nodos/aristas`), `resumen`, `origen check in ('ia','manual')`, `ia_propuesta_id`, `creado_en`, `creado_por`. **Inmutable**: una versión no se edita, se publica otra.

---

### 2.5 Esquema `entregables`

#### `entregables.plantilla` [S3] · nuevo (metodología por tipo de proyecto)
`id`, `firma_id` FK, `tipo` (catálogo `tipo_entregable`: informe_diagnostico, modelo_propuesto, mapa_global, estructura_patron), `nombre`, `version smallint`, `estructura jsonb` (`[{codigo:'3.2', titulo, pregunta_guia?, bloques_sugeridos[]}]`), `activa boolean`, `+std`.

#### `entregables.pregunta_guia` [S1] · plan M5/M10
`id`, `+pid`, `codigo` (`PG-01`), `texto`, `origen check in ('cliente','equipo')`, `orden`, `+std`. Alimenta las secciones del informe y el vínculo de hallazgos.

#### `entregables.entregable` [S3] · Rower validación To-Be + plan
| Columna | Tipo | Null | Notas |
|---|---|---|---|
| id | uuid | no | PK |
| +pid | | | |
| codigo | text | no | `CCC-ENT-01` |
| tipo | text | no | catálogo `tipo_entregable` |
| titulo | text | no | |
| plantilla_id | uuid | sí | FK |
| escenario_id | uuid | sí | escenario que muestra (modelo propuesto, mapa) |
| hito_id | uuid | sí | FK `core.hito` |
| estado | text | no | `check in ('borrador','revision_interna','en_validacion','validado','publicado','cerrado')` (agregado de secciones + envíos) |
| responsable_id | uuid | sí | FK `core.perfil` |
| +std | | | |

#### `entregables.seccion` [S3] · Rower `secciones` / `informe_estructura`
| Columna | Tipo | Null | Notas |
|---|---|---|---|
| id | uuid | no | PK |
| +pid | | | |
| entregable_id | uuid | no | FK cascade |
| padre_id | uuid | sí | FK (subsecciones) |
| codigo | text | no | `3.2`; unique `(entregable_id, codigo)` |
| titulo | text | no | |
| pregunta_guia_id | uuid | sí | FK |
| orden | int | no | |
| estado | text | no | `check in ('borrador','revision','validado')` |
| responsable_id | uuid | sí | |
| +std | | | |

#### `entregables.bloque_contenido` [S3] · nuevo
| Columna | Tipo | Null | Notas |
|---|---|---|---|
| id | uuid | no | PK |
| +pid | | | |
| seccion_id | uuid | no | FK cascade |
| orden | int | no | unique `(seccion_id, orden)` diferible |
| tipo | text | no | `check in ('texto','grafico','tabla','cita','organigrama','mapa_procesos','matriz','nota_interna')` |
| contenido | jsonb | no | texto: `{md}`; gráfico: `{visual:'heatmap_area_dimension', filtros, escenario_id}` (consulta viva hasta congelar); cita: `{hallazgo_id}` |
| hallazgo_ids | uuid[] | no | default `'{}'` → "indicador de evidencia por párrafo" |
| generado_por_ia | boolean | no | default false |
| ia_ejecucion_id | uuid | sí | |
| +std | | | GIN `hallazgo_ids` |

`nota_interna` nunca se copia al snapshot.

#### `entregables.snapshot` [S3; tipo escenario en S4] · Rower `estructura_tobe`/`flujos_tobe` (versión inmutable con huella)
| Columna | Tipo | Null | Notas |
|---|---|---|---|
| id | uuid | no | PK |
| +pid | | | |
| tipo | text | no | `check in ('entregable','escenario')` |
| entregable_id | uuid | sí | `check ((tipo='entregable') = (entregable_id is not null))` |
| escenario_id | uuid | sí | |
| numero | int | no | correlativo por objeto (trigger con advisory lock) |
| etiqueta | text | no | `v0.3`, `v1.0` |
| motivo | text | no | "Envío a comité", "Ajustes post-comité 12-feb" |
| contenido | jsonb | no | Todo resuelto: secciones, bloques, datos de gráficos, organigrama/mapa serializado, citas de hallazgos validados (solo enunciado + cita aprobada). Sin transcripciones, minutas ni `lectura_equipo` |
| hash | text | no | sha256 del `contenido` canónico |
| base_snapshot_id | uuid | sí | versión anterior (para diferencias) |
| archivo_pdf_id | uuid | sí | FK `core.archivo` (bucket `entregables-publicados`) |
| archivo_docx_id | uuid | sí | |
| congelado_por | uuid | no | |
| congelado_en | timestamptz | no | |
| | | | unique `(entregable_id, numero)`, `(escenario_id, numero)`. **Trigger: ni UPDATE (salvo completar archivos PDF/DOCX una vez) ni DELETE** |

#### `entregables.snapshot_seccion` [S3] · nuevo
`id`, `snapshot_id` FK, `proyecto_id`, `seccion_id` (origen), `codigo`, `titulo`, `orden`, `contenido jsonb`, `hash`, unique `(snapshot_id, codigo)`. Inmutable. Es el ancla de veredictos y notas.

#### `entregables.envio_validacion` [S3] · Rower `validaciones_tobe` (cabecera)
| Columna | Tipo | Null | Notas |
|---|---|---|---|
| id | uuid | no | PK |
| +pid | | | |
| entregable_id | uuid | no | FK |
| snapshot_id | uuid | no | FK (lo que se valida es una versión congelada) |
| instrucciones | text | sí | |
| fecha_limite | date | sí | |
| estado | text | no | `check in ('abierto','cerrado','anulado')`; unique parcial `(entregable_id) where estado='abierto'` |
| enviado_por | uuid | no | PM |
| enviado_en | timestamptz | no | |
| cerrado_en | timestamptz | sí | |
| +std | | | |

#### `entregables.envio_validador` [S3] · Rower `validadores_tobe` + `validaciones_tobe.estado`
`envio_id` FK, `usuario_cliente_id` FK, `proyecto_id`, `estado check in ('pendiente','en_revision','enviada')`, `enviada_en`, PK `(envio_id, usuario_cliente_id)`. Trigger: el usuario debe tener `rol='comite'` activo en el proyecto.

#### `entregables.veredicto` [S3] · Rower `validaciones_tobe.veredictos` (normalizado)
| Columna | Tipo | Null | Notas |
|---|---|---|---|
| id | uuid | no | PK |
| proyecto_id | uuid | no | |
| envio_id | uuid | no | FK |
| snapshot_seccion_id | uuid | no | FK |
| usuario_cliente_id | uuid | no | FK |
| valor | text | no | `check in ('valida','valida_con_ajustes','no_valida')` |
| registrado_por | uuid | no | default `auth.uid()` (la secretaría técnica puede registrar a nombre de un miembro, como en Rower) |
| emitido_en | timestamptz | no | |
| | | | unique `(envio_id, snapshot_seccion_id, usuario_cliente_id)`; editable mientras `envio_validador.estado <> 'enviada'`; `check (valor <> 'valida_con_ajustes' or …)` → trigger exige ≥1 nota del mismo autor en la sección |

#### `entregables.nota` [S3] · Rower `notas_tobe`
| Columna | Tipo | Null | Notas |
|---|---|---|---|
| id | uuid | no | PK |
| +pid | | | |
| codigo | text | no | `CCC-ENT-01-N-015` |
| envio_id | uuid | no | FK |
| snapshot_seccion_id | uuid | no | FK |
| autor_usuario_cliente_id | uuid | sí | comité |
| autor_perfil_id | uuid | no | quien la escribió |
| tipo | text | no | `check in ('escrita','voz')` |
| ancla | jsonb | sí | `{bloque_orden, texto_citado ≤600}` |
| texto | text | no | `check (length(btrim(texto)) between 1 and 4000)` (si es voz: transcripción) |
| audio_archivo_id | uuid | sí | `check (tipo <> 'voz' or audio_archivo_id is not null)` |
| estado | text | no | `check in ('borrador','enviada','respondida','retirada')` |
| enviada_en | timestamptz | sí | |
| +std | | | idx `(envio_id, estado)` |

#### `entregables.respuesta` [S3] · Rower `notas_tobe.respuesta` (separada: historial)
`id`, `+pid`, `nota_id` FK, `decision check in ('se_incorpora','no_se_incorpora','requiere_consulta')`, `texto check (length ≤ 4000)`, `aplicada_en_snapshot_id uuid null` (en qué versión se incorporó), `publicada boolean default false` (el comité la ve solo si true), `respondido_por`, `respondido_en`, `+std`. unique parcial `(nota_id) where publicada and eliminado_en is null` (una respuesta oficial vigente).

---

### 2.6 Esquema `portal`

#### `portal.invitacion` [S3] · Rower `fichas_tokens` (token acotado y revocable)
| Columna | Tipo | Null | Notas |
|---|---|---|---|
| id | uuid | no | PK |
| +pid | | | |
| correo | citext | no | |
| rol | text | no | `check in ('enlace','comite','lector')` |
| cargo_texto | text | sí | |
| token_hash | text | no | sha256 del token (a diferencia de Rower, no se guarda el token en claro: el portal no necesita re-exportarlo) |
| expira_en | timestamptz | no | default `now() + interval '7 days'` |
| aceptada_en | timestamptz | sí | |
| revocada_en | timestamptz | sí | |
| invitado_por | uuid | no | PM o socio |
| +std | | | unique parcial `(proyecto_id, correo) where aceptada_en is null and revocada_en is null` |

Aceptar (Edge Function): crea `auth.users` vía enlace mágico, `core.perfil(tipo='cliente')`, `core.usuario_cliente`, `core.rol_cliente_proyecto`.

#### `portal.publicacion` [S3] · plan "Publicación" (nuevo)
| Columna | Tipo | Null | Notas |
|---|---|---|---|
| id | uuid | no | PK |
| +pid | | | |
| snapshot_id | uuid | no | FK `entregables.snapshot` |
| titulo | text | no | |
| visible_para | text[] | no | `check (visible_para <@ '{enlace,comite,lector}' and cardinality(visible_para) > 0)` |
| permite_descarga | text[] | no | default `'{pdf}'`, `<@ '{pdf,docx}'` |
| publicado_por | uuid | no | PM (o socio) |
| publicado_en | timestamptz | no | |
| retirada_en | timestamptz | sí | |
| motivo_retiro | text | sí | `check (retirada_en is null or motivo_retiro is not null)` |
| reemplaza_id | uuid | sí | FK `portal.publicacion` |
| | | | idx `(proyecto_id) where retirada_en is null`. Trigger: rechaza si el snapshot contiene hallazgos `sensible` sin `publicable_aprobado_por` |

#### `portal.descarga` [S3] · nuevo (bitácora)
`id bigint identity`, `proyecto_id`, `publicacion_id` FK, `perfil_id`, `formato check in ('pdf','docx')`, `archivo_id`, `url_expira_en`, `ip_hash text` (sha256 con sal, no IP en claro), `user_agent text`, `en timestamptz`. Solo inserción (la escribe la Edge Function que firma la URL).

---

### 2.7 Esquema `ia`

#### `ia.plantilla_prompt` [S0] · prompt de síntesis del equipo + Rower `conocimiento`
`id`, `firma_id`, `proyecto_id null` (null = plantilla de la firma; con valor = ajuste del proyecto), `clave check in ('minuta','extraccion_hallazgos','clasificar_documento','diagnostico','propuesta_estructura','asistente')`, `version smallint`, `texto text`, `esquema_salida jsonb` (JSON schema esperado), `modelo text` (id del modelo Claude), `activa boolean`, `+std`. unique parcial `(firma_id, coalesce(proyecto_id, '0…'), clave) where activa`.

#### `ia.ejecucion` [S0] · Iberia `ia.actividad`
| Columna | Tipo | Null | Notas |
|---|---|---|---|
| id | uuid | no | PK |
| +pid | | | |
| tipo | text | no | igual a `plantilla_prompt.clave` |
| plantilla_id | uuid | sí | FK |
| objeto_tipo / objeto_id | text / uuid | sí | qué procesó (entrevista, documento…) |
| modelo | text | no | id exacto devuelto por la API |
| tokens_entrada / tokens_salida / tokens_cache | int | sí | del `usage` de la respuesta; el costo se calcula con la tabla de precios vigente, no se guarda fijo |
| estado | text | no | `check in ('en_cola','ejecutando','ok','error','descartada')` |
| error | text | sí | |
| duracion_ms | int | sí | |
| solicitado_por | uuid | sí | |
| creado_en / terminado_en | timestamptz | | idx `(proyecto_id, tipo, creado_en desc)` |

#### `ia.propuesta` [S4] · Rower `agente_propuestas`
`id`, `+pid`, `tipo check in ('estructura','proceso','flujo','hallazgos','seccion')`, `escenario_id`, `payload jsonb` (operaciones propuestas con justificación), `base_hash` (huella de lo que había al proponer), `estado check in ('pendiente','aplicada','rechazada','obsoleta')`, `aplicada_por`, `aplicada_en`, `motivo`, `ia_ejecucion_id`, `+std`. "Aplicar" corre una función que verifica `base_hash` (si cambió → `obsoleta`).

#### `ia.corpus_documento` [S4] · Rower `fragmentos` (léxico) + pgvector
`id`, `+pid`, `fuente_tipo check in ('transcripcion','minuta','documento_version','hallazgo')`, `fuente_id uuid`, `titulo` (código, nunca nombre), `hash_texto`, `estado check in ('pendiente','indexado','error','retirado')`, `indexado_en`, unique `(fuente_tipo, fuente_id)`.

#### `ia.corpus_fragmento` [S4]
| Columna | Tipo | Null | Notas |
|---|---|---|---|
| id | bigint | no | identity PK |
| proyecto_id | uuid | no | **obligatorio en cada búsqueda** |
| corpus_documento_id | uuid | no | FK cascade |
| orden | int | no | unique `(corpus_documento_id, orden)` |
| texto | text | no | |
| meta | jsonb | no | `{codigo:'CCC-E03', t_inicio_seg, pagina, bloque}` → tarjeta de fuente |
| tsv | tsvector | no | generada `spanish`, GIN |
| embedding | vector(1024) | sí | Dimensión según proveedor elegido (§10). Índice HNSW `vector_cosine_ops` |

```sql
create function ia.buscar(p_proyecto uuid, p_consulta text, p_embedding vector, p_k int default 12)
returns setof ia.corpus_fragmento
language sql stable security invoker as $$
  select f.* from ia.corpus_fragmento f
   where f.proyecto_id = p_proyecto            -- nunca cruza clientes
     and core.es_miembro(p_proyecto)           -- además de la RLS
   order by (f.embedding <=> p_embedding) nulls last,
            ts_rank(f.tsv, websearch_to_tsquery('spanish', p_consulta)) desc
   limit p_k;
$$;
```

#### `ia.conversacion` / `ia.mensaje` [S4] · Rower `agente_sesiones`
`ia.conversacion`: `id`, `+pid`, `perfil_id`, `titulo`, `modo check in ('pregunta','preparar_entrevista')`, `+std`.
`ia.mensaje`: `id bigint identity`, `conversacion_id`, `proyecto_id`, `rol check in ('usuario','asistente')`, `texto`, `citas jsonb` (`[{fragmento_id, codigo, t_inicio_seg|pagina, cita}]`; `check` de que un mensaje del asistente con afirmaciones tenga ≥1 cita lo hace la Edge Function), `ia_ejecucion_id`, `creado_en`.

---

### 2.8 Esquema `auditoria`

#### `auditoria.evento` [S0] · Iberia `control.auditoria` (hash encadenado)
| Columna | Tipo | Null | Notas |
|---|---|---|---|
| id | bigint | no | identity PK |
| firma_id | uuid | no | |
| proyecto_id | uuid | sí | null = evento de firma |
| actor_id | uuid | sí | `auth.uid()`; null = servicio |
| actor_tipo | text | no | `check in ('equipo','cliente','servicio','ia')` |
| accion | text | no | `check in ('insert','update','delete','ver','url_firmada','publicar','retirar','descargar','exportar','ia','login','invitar')` |
| esquema / tabla / registro_id | text | sí | |
| antes / despues | jsonb | sí | En tablas de evidencia se guardan solo columnas cambiadas, **nunca** `dialogo`/`texto` completos (evita duplicar contenido sensible en la bitácora) |
| detalle | jsonb | no | default `'{}'` |
| en | timestamptz | no | `clock_timestamp()` |
| hash_previo | text | sí | |
| hash | text | no | sha256(hash_previo ‖ campos) |
| | | | idx `(proyecto_id, id desc)`, `(esquema, tabla, registro_id)`, `(actor_id, en)` |

Trigger `auditoria.inmutable()` bloquea UPDATE/DELETE. Candado: `pg_advisory_xact_lock(hashtext('aud:' || coalesce(proyecto_id::text,'firma')))`. Función `auditoria.verificar_cadena(proyecto)` recalcula hashes. Se inserta con `auditoria.registrar(accion, …)` (security definer) desde triggers y Edge Functions.

---

## 3. Diagramas ER (mermaid)

### 3.1 core
```mermaid
erDiagram
  FIRMA ||--o{ MIEMBRO_FIRMA : tiene
  FIRMA ||--o{ CLIENTE : atiende
  PERFIL ||--o{ MIEMBRO_FIRMA : es
  CLIENTE ||--o{ PROYECTO : contrata
  PROYECTO ||--o{ MIEMBRO_PROYECTO : equipo
  PERFIL ||--o{ MIEMBRO_PROYECTO : participa
  CLIENTE ||--o{ USUARIO_CLIENTE : agrupa
  PERFIL ||--o| USUARIO_CLIENTE : es
  USUARIO_CLIENTE ||--o{ ROL_CLIENTE_PROYECTO : accede
  PROYECTO ||--o{ ROL_CLIENTE_PROYECTO : expone
  PROYECTO ||--o{ FASE : divide
  FASE ||--o{ SEMANA : agrupa
  PROYECTO ||--o{ HITO : marca
  PROYECTO ||--o{ AREA : etiqueta
  PROYECTO ||--o{ ESCENARIO : modela
  ESCENARIO ||--o{ ESCENARIO : clona
  PROYECTO ||--o{ ARCHIVO : guarda
  PROYECTO ||--o{ CONTADOR : numera
  PERFIL ||--o{ NOTIFICACION : recibe
  PROYECTO {
    uuid id PK
    uuid cliente_id FK
    text codigo "CCC"
    text estado
    text_arr modulos
  }
  ESCENARIO {
    uuid id PK
    uuid proyecto_id FK
    text tipo "declarado real propuesto"
    text estado
  }
  ROL_CLIENTE_PROYECTO {
    uuid proyecto_id FK
    uuid usuario_cliente_id FK
    text rol "enlace comite lector"
  }
```

### 3.2 evidencia
```mermaid
erDiagram
  GUION ||--o{ GUION_SECCION : tiene
  GUION_SECCION ||--o{ PREGUNTA : contiene
  GUION ||--o{ ENTREVISTA : guia
  AREA ||--o{ ENTREVISTA : cubre
  ENTREVISTA ||--o{ TRANSCRIPCION : versiona
  TRANSCRIPCION ||--o{ TRANSCRIPCION_SEGMENTO : divide
  GUION_SECCION ||--o{ TRANSCRIPCION_SEGMENTO : clasifica
  ENTREVISTA ||--o| MINUTA : genera
  ENTREVISTA ||--o{ ENTREVISTA_COBERTURA : mide
  PREGUNTA ||--o{ ENTREVISTA_COBERTURA : cubierta_en
  HALLAZGO ||--|{ HALLAZGO_FUENTE : cita
  ENTREVISTA ||--o{ HALLAZGO_FUENTE : sostiene
  TRANSCRIPCION_SEGMENTO ||--o{ HALLAZGO_FUENTE : ancla
  DOCUMENTO_VERSION ||--o{ HALLAZGO_FUENTE : contrasta
  HALLAZGO ||--o{ HALLAZGO_VINCULO : toca
  REQUERIMIENTO_DOCUMENTAL ||--o{ DOCUMENTO : satisface
  DOCUMENTO ||--|{ DOCUMENTO_VERSION : versiona
  DOCUMENTO_VERSION }o--|| ARCHIVO : binario
  HALLAZGO {
    uuid id PK
    text codigo "CCC-H-012"
    text dimension
    text tipo
    text estado
    bool sensible
  }
  HALLAZGO_FUENTE {
    uuid hallazgo_id FK
    text tipo "entrevista documento"
    int t_inicio_seg
    int pagina
    text cita_textual
  }
```

### 3.3 org
```mermaid
erDiagram
  ESCENARIO ||--o{ UNIDAD : contiene
  UNIDAD ||--o{ UNIDAD : padre_de
  UNIDAD ||--o{ RELACION : origen
  UNIDAD ||--o{ RELACION : destino
  ESCENARIO ||--o{ COMITE : contiene
  COMITE ||--o{ COMITE_MIEMBRO : integra
  UNIDAD ||--o{ COMITE_MIEMBRO : participa
  ESCENARIO ||--o{ UNIDAD_LINAJE : registra
  ESCENARIO ||--o{ DECISION_PENDIENTE : plantea
  FAMILIA ||--o{ CARGO_PATRON : agrupa
  NIVEL ||--o{ CARGO_PATRON : escala
  ESCENARIO ||--o{ CARGO_PATRON : contiene
  UNIDAD ||--o{ PLAZA : dotacion
  CARGO_PATRON ||--o{ PLAZA : ocupa
  PLAZA ||--o{ PLAZA : reporta_a
  CARGO_PATRON ||--o{ DESCRIPCION_CARGO : describe
  IMPORT_LOTE ||--o{ IMPORT_FILA : trae
  CLIENTE ||--o{ DENOMINACION_PERMITIDA : estatuto
  UNIDAD {
    uuid id PK
    uuid escenario_id FK
    uuid ref "estable entre escenarios"
    uuid padre_id FK
    text tipo
    text marca
  }
  PLAZA {
    uuid unidad_id FK
    uuid cargo_patron_id FK
    int dotacion
    int externos_estables
  }
```

### 3.4 procesos
```mermaid
erDiagram
  ESCENARIO ||--o{ PROCESO : mapea
  PROCESO ||--o{ PROCESO : nivel
  UNIDAD ||--o{ PROCESO : es_dueno
  PROCESO ||--o{ PROCESO_UNIDAD : raci
  UNIDAD ||--o{ PROCESO_UNIDAD : raci
  PROCESO ||--o{ PROCESO_SISTEMA : soportado
  SISTEMA ||--o{ PROCESO_SISTEMA : soporta
  PROCESO ||--o{ CRUCE : origen
  PROCESO ||--o{ CRUCE : destino
  PROCESO ||--o{ FLUJO_VERSION : manual
  PROCESO {
    uuid id PK
    uuid ref
    smallint nivel "0 1 2"
    text codigo "M.N"
    text categoria
    text madurez
  }
  PROCESO_UNIDAD {
    uuid proceso_id FK
    uuid unidad_id FK
    text rol "R A C I"
  }
```

### 3.5 entregables
```mermaid
erDiagram
  PLANTILLA ||--o{ ENTREGABLE : base
  ENTREGABLE ||--o{ SECCION : compone
  SECCION ||--o{ SECCION : subseccion
  PREGUNTA_GUIA ||--o{ SECCION : guia
  SECCION ||--o{ BLOQUE_CONTENIDO : contiene
  ENTREGABLE ||--o{ SNAPSHOT : congela
  SNAPSHOT ||--|{ SNAPSHOT_SECCION : fija
  SNAPSHOT ||--o{ ENVIO_VALIDACION : se_valida
  ENVIO_VALIDACION ||--o{ ENVIO_VALIDADOR : asigna
  ENVIO_VALIDACION ||--o{ VEREDICTO : recibe
  SNAPSHOT_SECCION ||--o{ VEREDICTO : sobre
  SNAPSHOT_SECCION ||--o{ NOTA : anclada
  ENVIO_VALIDACION ||--o{ NOTA : agrupa
  NOTA ||--o{ RESPUESTA : responde
  SNAPSHOT {
    uuid id PK
    text tipo "entregable escenario"
    text etiqueta "v1.0"
    jsonb contenido
    text hash
  }
  VEREDICTO {
    uuid snapshot_seccion_id FK
    uuid usuario_cliente_id FK
    text valor
  }
```

### 3.6 portal
```mermaid
erDiagram
  PROYECTO ||--o{ INVITACION : emite
  SNAPSHOT ||--o{ PUBLICACION : publica
  PUBLICACION ||--o{ PUBLICACION : reemplaza
  PUBLICACION ||--o{ DESCARGA : registra
  PERFIL ||--o{ DESCARGA : hace
  PUBLICACION {
    uuid snapshot_id FK
    text_arr visible_para
    timestamptz retirada_en
  }
```

### 3.7 ia
```mermaid
erDiagram
  PLANTILLA_PROMPT ||--o{ EJECUCION : usa
  EJECUCION ||--o{ PROPUESTA : produce
  CORPUS_DOCUMENTO ||--|{ CORPUS_FRAGMENTO : divide
  CONVERSACION ||--o{ MENSAJE : contiene
  EJECUCION ||--o{ MENSAJE : genera
  CORPUS_FRAGMENTO {
    bigint id PK
    uuid proyecto_id
    text texto
    vector embedding
  }
```

### 3.8 auditoria
```mermaid
erDiagram
  PROYECTO ||--o{ EVENTO : bitacora
  EVENTO ||--o| EVENTO : hash_previo
  EVENTO {
    bigint id PK
    uuid proyecto_id
    text accion
    text hash_previo
    text hash
  }
```

---

## 4. RLS

### 4.1 Roles efectivos

| Rol | Dónde vive | Espacio |
|---|---|---|
| socio_admin | `core.miembro_firma.rol` | Admin, toda la firma |
| pm, consultor, coordinacion, especialista | `core.miembro_proyecto.rol` | Admin, sus proyectos |
| enlace, comite, lector | `core.rol_cliente_proyecto.rol` | Portal, sus proyectos |

Todos son `authenticated` para Postgres; la diferencia la hacen las funciones helper. `service_role` (Edge Functions) salta la RLS: **cada Edge Function valida el rol explícitamente** y, cuando puede, opera con el JWT del usuario en lugar de la clave de servicio.

### 4.2 Funciones helper

```sql
-- ¿Socio/admin de la firma del proyecto?
create function core.es_socio(p_proyecto uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from core.proyecto p
      join core.miembro_firma m on m.firma_id = p.firma_id
     where p.id = p_proyecto and m.perfil_id = (select auth.uid())
       and m.rol = 'socio_admin' and m.activo);
$$;

-- Rol del equipo en el proyecto: 'socio' | 'pm' | 'consultor' | 'coordinacion' | 'especialista' | null
create function core.rol_en_proyecto(p_proyecto uuid) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select 'socio' where core.es_socio(p_proyecto)),
    (select mp.rol from core.miembro_proyecto mp
       where mp.proyecto_id = p_proyecto and mp.perfil_id = (select auth.uid())
         and mp.activo and mp.eliminado_en is null
         and (mp.hasta is null or mp.hasta >= current_date)));
$$;

create function core.es_miembro(p_proyecto uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select core.rol_en_proyecto(p_proyecto) is not null;
$$;

-- Rol del cliente en el proyecto: 'enlace' | 'comite' | 'lector' | null
create function core.rol_cliente_en(p_proyecto uuid) returns text
language sql stable security definer set search_path = '' as $$
  select r.rol from core.rol_cliente_proyecto r
    join core.usuario_cliente u on u.id = r.usuario_cliente_id
    join core.perfil pf on pf.id = u.perfil_id
   where r.proyecto_id = p_proyecto and u.perfil_id = (select auth.uid())
     and r.activo and u.activo and pf.activo and r.eliminado_en is null;
$$;

create function core.es_cliente_de(p_proyecto uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select core.rol_cliente_en(p_proyecto) is not null;
$$;

-- Para SELECT masivos: se evalúa una vez por consulta (initPlan), no por fila.
create function core.mis_proyectos() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(distinct x.id), '{}') from (
    select mp.proyecto_id as id from core.miembro_proyecto mp
     where mp.perfil_id = (select auth.uid()) and mp.activo and mp.eliminado_en is null
    union
    select p.id from core.proyecto p
      join core.miembro_firma m on m.firma_id = p.firma_id
     where m.perfil_id = (select auth.uid()) and m.rol = 'socio_admin' and m.activo) x;
$$;

-- Edición técnica (contenido): socio, pm, consultor, especialista.
create function core.edita_contenido(p_proyecto uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select core.rol_en_proyecto(p_proyecto) in ('socio','pm','consultor','especialista');
$$;
```

Patrón de uso: en `SELECT` → `proyecto_id = any ((select core.mis_proyectos()))`; en escrituras → `core.edita_contenido(proyecto_id)` (fila única, costo bajo). Índice en `proyecto_id` en todas las tablas.

### 4.3 Matriz de permisos (S = select, I = insert, U = update, D = soft delete vía update; — = nada)

| Objeto | socio | PM | consultor / especialista | coordinación | enlace | comité | lector |
|---|---|---|---|---|---|---|---|
| core.proyecto (ficha) | SIUD | SU | S | S | S* (vista resumida) | S* | S* |
| core.miembro_proyecto | SIUD | SIU | S | S | — | — | — |
| core.fase / semana / hito | SIUD | SIUD | S | SIU | S (hitos `publicable`) | S (idem) | S (idem) |
| evidencia.entrevista | SIUD | SIUD | SIU | SIU (solo campos de agenda, trigger) | — | — | — |
| evidencia.transcripcion / segmento / minuta | SIUD | SIUD | SIU (sin D) | — | — | — | — |
| evidencia.hallazgo / fuente / vínculo | SIUD | SIUD (valida, aprueba sensible) | SIU (no valida; descarta los suyos) | S | — | — | — |
| evidencia.requerimiento / documento | SIUD | SIUD | SIU | SIU | vía `portal.mis_solicitudes()` y `portal.subir_documento()` | — | — |
| org.* / procesos.* | SIUD | SIUD | SIU | S | — (solo snapshot) | — | — |
| entregables.entregable / seccion / bloque | SIUD | SIUD | SIU | S | — | — | — |
| entregables.snapshot / snapshot_seccion | S + congelar | S + congelar | S | S | S si publicado y visible | S si publicado o en envío asignado | S si publicado y visible |
| entregables.envio_validacion | SIU | SIU | S | S | — | S (los suyos) | — |
| entregables.veredicto | S + registrar a nombre | S + registrar a nombre | S | S | — | SIU propios con envío abierto | — |
| entregables.nota | S | S | S | — | — | SIU propias; S enviadas del envío | — |
| entregables.respuesta | SIUD | SIUD | SIU (borrador; publica PM) | — | — | S publicadas | — |
| portal.invitacion | SIUD | SIU | — | SIU (propone; PM aprueba) | — | — | — |
| portal.publicacion | SIU (retirar) | SIU (retirar) | S | S | S visible | S visible | S visible |
| portal.descarga | S | S | — | — | I (vía función) / S propias | idem | idem |
| ia.* | SIUD | SIU | SIU | — | — | — | — |
| auditoria.evento | S | S (su proyecto) | — | — | — | — | — |

### 4.4 Políticas restrictivas transversales

```sql
-- (1) Evidencia nunca visible al cliente: restrictiva, se suma (AND) a cualquier
--     permisiva que alguien agregue por error en el futuro.
do $$ declare t text; begin
  foreach t in array array['entrevista','transcripcion','transcripcion_segmento','minuta',
    'entrevista_cobertura','hallazgo','hallazgo_fuente','hallazgo_vinculo',
    'requerimiento_documental','documento','documento_version','guion','guion_seccion','pregunta']
  loop
    execute format(
      'create policy solo_equipo on evidencia.%I as restrictive for all to authenticated
         using (proyecto_id = any ((select core.mis_proyectos())))
         with check (proyecto_id = any ((select core.mis_proyectos())))', t);
    execute format(
      'create policy no_eliminados on evidencia.%I as restrictive for select to authenticated
         using (eliminado_en is null or core.rol_en_proyecto(proyecto_id) in (''socio'',''pm''))', t);
  end loop;
end $$;
-- Mismo bloque para org.*, procesos.*, ia.* (las tablas sin eliminado_en omiten la segunda).
```

`mis_proyectos()` solo devuelve proyectos donde el usuario es **equipo**; un usuario cliente obtiene `{}` y queda fuera aunque exista otra política permisiva.

### 4.5 Políticas representativas (SQL)

**A. Minuta: el equipo técnico la lee y edita; coordinación no.**
```sql
create policy minuta_select on evidencia.minuta for select to authenticated
  using (core.rol_en_proyecto(proyecto_id) in ('socio','pm','consultor','especialista'));

create policy minuta_update on evidencia.minuta for update to authenticated
  using (core.edita_contenido(proyecto_id))
  with check (core.edita_contenido(proyecto_id)
              and (estado <> 'revisada' or revisada_por = (select auth.uid())));
-- Sin política DELETE: el borrado es soft (update de eliminado_en) y lo permite
-- solo un trigger que exige rol 'pm' o 'socio'.
```

**B. Hallazgo: el consultor propone; solo el PM valida.**
```sql
create policy hallazgo_insert on evidencia.hallazgo for insert to authenticated
  with check (core.edita_contenido(proyecto_id) and estado = 'propuesto');

create policy hallazgo_update on evidencia.hallazgo for update to authenticated
  using (core.edita_contenido(proyecto_id))
  with check (
    core.edita_contenido(proyecto_id)
    and (estado not in ('validado','fusionado')
         or core.rol_en_proyecto(proyecto_id) in ('socio','pm')));
```

**C. Portal: el cliente solo ve publicaciones vigentes de su proyecto y para su rol.**
```sql
create policy publicacion_cliente on portal.publicacion for select to authenticated
  using (
    retirada_en is null
    and core.rol_cliente_en(proyecto_id) = any (visible_para));

create policy publicacion_equipo on portal.publicacion for select to authenticated
  using (proyecto_id = any ((select core.mis_proyectos())));

create policy publicacion_insert on portal.publicacion for insert to authenticated
  with check (core.rol_en_proyecto(proyecto_id) in ('socio','pm')
              and publicado_por = (select auth.uid()));
```

**D. Snapshot: el cliente lo lee solo si está publicado para él o en un envío que le toca validar.**
```sql
create policy snapshot_cliente on entregables.snapshot for select to authenticated
  using (
    exists (select 1 from portal.publicacion pu
             where pu.snapshot_id = snapshot.id and pu.retirada_en is null
               and core.rol_cliente_en(pu.proyecto_id) = any (pu.visible_para))
    or exists (select 1 from entregables.envio_validacion e
                 join entregables.envio_validador v on v.envio_id = e.id
                 join core.usuario_cliente u on u.id = v.usuario_cliente_id
                where e.snapshot_id = snapshot.id and e.estado <> 'anulado'
                  and u.perfil_id = (select auth.uid())));
-- Igual para snapshot_seccion (vía snapshot_id). Sin INSERT/UPDATE/DELETE para nadie:
-- se congela solo con entregables.congelar_version() (security definer, exige pm/socio).
```

**E. Veredicto: un miembro del comité registra el suyo mientras el envío esté abierto.**
```sql
create policy veredicto_comite_ins on entregables.veredicto for insert to authenticated
  with check (
    core.rol_cliente_en(proyecto_id) = 'comite'
    and exists (select 1 from core.usuario_cliente u
                 where u.id = usuario_cliente_id and u.perfil_id = (select auth.uid()))
    and exists (select 1 from entregables.envio_validacion e
                  join entregables.envio_validador v
                    on v.envio_id = e.id and v.usuario_cliente_id = veredicto.usuario_cliente_id
                 where e.id = envio_id and e.estado = 'abierto' and v.estado <> 'enviada'));
-- La misma condición en USING/WITH CHECK de UPDATE. Un trigger fija registrado_por = auth.uid().
```

**F. Lo solicitado al cliente, sin abrir el esquema `evidencia`.**
```sql
create function portal.mis_solicitudes(p_proyecto uuid)
returns table (codigo text, bloque text, descripcion text, estado text,
               fecha_limite date, nota_cliente text, versiones_enviadas int)
language sql stable security definer set search_path = '' as $$
  select r.bloque || '-' || lpad(r.numero::text, 2, '0'), r.bloque, r.descripcion, r.estado,
         r.fecha_limite, r.nota_cliente,
         (select count(*)::int from evidencia.documento d
            join evidencia.documento_version v on v.documento_id = d.id
           where d.requerimiento_id = r.id and v.recibido_via = 'portal')
    from evidencia.requerimiento_documental r
   where r.proyecto_id = p_proyecto and r.visible_portal and r.eliminado_en is null
     and core.rol_cliente_en(p_proyecto) = 'enlace';
$$;
```

### 4.6 Guardias por trigger (lo que RLS no expresa)
- `evidencia.guardia_entrevista()`: si el rol es `coordinacion`, solo puede cambiar `programada_para`, `consultor_id`, `modalidad`, `notas_agenda` y estados `por_agendar↔agendada↔cancelada`.
- `core.guardia_codigo()`: `codigo` no cambia después del INSERT.
- `org/procesos.bloqueo_escenario()`: rechaza escrituras si `escenario.estado = 'congelado'`.
- `entregables.inmutable()`: snapshot, snapshot_seccion.
- `portal.guardia_publicacion()`: rechaza publicar si el snapshot contiene un hallazgo `sensible` sin aprobación del PM, o si un miembro con `visible_en_publicables = false` aparece en el contenido (búsqueda de su nombre en el JSON).

---

## 5. Storage

### 5.1 Buckets

| Bucket | Público | Límite por archivo | MIME permitidos | Contenido |
|---|---|---|---|---|
| `evidencia` | no | 500 MB* | `application/json`, `audio/*`, `video/mp4`, `text/plain`, `text/markdown`, xlsx, csv | JSON de Fireflies, audios, Excel de conteo crudo, audios de notas de voz del comité |
| `documentos-cliente` | no | 50 MB | pdf, docx, xlsx, pptx, png, jpg | Documentos de los bloques A–F |
| `entregables-publicados` | no | 50 MB | pdf, docx | Exportes congelados de cada snapshot |

\* El tope efectivo lo fija también el límite global de subida del plan de Supabase; verificarlo en S0 antes de prometer audios largos (un audio de 1 h 30 en m4a ronda decenas de MB; en WAV puede pasar de 500 MB).

Ninguno es público: incluso lo publicado se sirve con URL firmada para que cada descarga quede en `portal.descarga`.

### 5.2 Rutas
```
evidencia/{proyecto_id}/entrevistas/{entrevista_id}/fireflies-{sha8}.json
evidencia/{proyecto_id}/entrevistas/{entrevista_id}/audio-{n}.{ext}
evidencia/{proyecto_id}/importaciones/{lote_id}/{sha8}.xlsx
evidencia/{proyecto_id}/notas-voz/{nota_id}.webm
documentos-cliente/{proyecto_id}/cuarentena/{uuid}.{ext}
documentos-cliente/{proyecto_id}/{bloque}/{documento_id}/v{n}.{ext}
entregables-publicados/{proyecto_id}/{entregable_id}/{snapshot_id}.{pdf|docx}
```
Reglas: ids, nunca códigos ni nombres (los códigos son legibles y la ruta aparece en logs); primer segmento siempre `proyecto_id` (las políticas lo parsean con `(storage.foldername(name))[1]::uuid`); el nombre original solo vive en `core.archivo.nombre_original`.

### 5.3 Políticas de `storage.objects`

| Bucket | authenticated (equipo) | authenticated (cliente) | Edge Function (service_role) |
|---|---|---|---|
| evidencia | INSERT si `core.edita_contenido(proyecto)` (subida directa/TUS de audios). **Sin SELECT, UPDATE ni DELETE** | nada | firma URLs de lectura tras verificar rol y auditar |
| documentos-cliente | INSERT si `core.es_miembro(proyecto)` y no es `cuarentena/` | nada directo; sube con URL de subida firmada | `createSignedUploadUrl` a `cuarentena/`, verifica PII/marca de agua, mueve a `{bloque}/…` |
| entregables-publicados | nada | nada | escribe al congelar; firma URLs de descarga |

```sql
create policy evidencia_subida_equipo on storage.objects for insert to authenticated
  with check (
    bucket_id = 'evidencia'
    and core.edita_contenido(((storage.foldername(name))[1])::uuid));
-- No hay política SELECT para 'evidencia': ni el propio equipo lista ni descarga
-- directo; toda lectura pasa por la Edge Function `firmar-url`, que registra
-- auditoria.evento(accion='url_firmada').
```

### 5.4 URLs firmadas

| Uso | TTL | Quién la emite | Registro |
|---|---|---|---|
| Escuchar/abrir evidencia | 120 s | `firmar-url` (verifica `edita_contenido`) | `auditoria.evento` `url_firmada` |
| Ver documento del cliente (equipo) | 300 s | `firmar-url` | idem |
| Subida del cliente | 600 s, un uso | `subir-documento` (verifica `rol_cliente_en = 'enlace'` y requerimiento visible) | `auditoria.evento` `insert` |
| Descargar entregable publicado | 600 s, con `download=<codigo> <etiqueta>.pdf` | `descargar` (verifica publicación vigente y `permite_descarga`) | `portal.descarga` + `auditoria.evento` |

Proyecto con `confidencialidad = 'estricta'`: los TTL de evidencia se reducen a 60 s y no se emiten URLs para el JSON crudo una vez anonimizada la transcripción.

---

## 6. Versionado y escenarios

### 6.1 Clonar Actual → Propuesto

`core.clonar_escenario(p_origen uuid, p_codigo text, p_nombre text) returns uuid` (security definer, exige `edita_contenido`). En una sola transacción:

```sql
-- 1) escenario nuevo
insert into core.escenario (proyecto_id, codigo, nombre, tipo, origen_escenario_id, estado)
select proyecto_id, p_codigo, p_nombre, 'propuesto', id, 'borrador'
  from core.escenario where id = p_origen
returning id into v_nuevo;

-- 2) unidades: id nuevo, MISMO ref; padre_id se resuelve por ref en un segundo paso
insert into org.unidad (escenario_id, proyecto_id, ref, codigo, nombre, tipo, caracter,
                        objetivo, responsabilidades, decisiones, orden, certeza, fuente, marca)
select v_nuevo, proyecto_id, ref, codigo, nombre, tipo, caracter,
       objetivo, responsabilidades, decisiones, orden, certeza, fuente, 'sin_cambio'
  from org.unidad where escenario_id = p_origen and eliminado_en is null;

update org.unidad n set padre_id = np.id
  from org.unidad o
  join org.unidad op on op.id = o.padre_id
  join org.unidad np on np.escenario_id = v_nuevo and np.ref = op.ref
 where o.escenario_id = p_origen and n.escenario_id = v_nuevo and n.ref = o.ref;

-- 3) igual para relacion, comite, comite_miembro, cargo_patron, plaza,
--    proceso (padre_id por ref), proceso_unidad, proceso_sistema, cruce:
--    cada FK interna se traduce origen.id → ref → nuevo.id.
-- 4) auditoria.registrar('insert', 'core','escenario', v_nuevo, detalle => {origen, filas})
```

Para mapas de procesos con cientos de filas (186 en Rower v18) esto corre en milisegundos; no hace falta cola.

### 6.2 Comparar (vista de diferencias)

`org.diferencias_unidades(p_base uuid, p_prop uuid)` devuelve una fila por `ref`:

```sql
select coalesce(b.ref, p.ref) as ref,
       case
         when b.id is null then 'nueva'
         when p.id is null then 'eliminada'
         when bp.ref is distinct from pp.ref then 'movida'
         when b.nombre <> p.nombre then 'renombrada'
         when (b.tipo, b.caracter, b.objetivo, b.responsabilidades, b.decisiones)
              is distinct from (p.tipo, p.caracter, p.objetivo, p.responsabilidades, p.decisiones)
              then 'modificada'
         else 'sin_cambio' end as cambio,
       b.nombre as nombre_base, p.nombre as nombre_prop,
       bp.nombre as padre_base, pp.nombre as padre_prop,
       l.tipo as linaje                             -- fusiona / divide / integra
  from (select * from org.unidad where escenario_id = p_base and eliminado_en is null) b
  full join (select * from org.unidad where escenario_id = p_prop and eliminado_en is null) p
    on p.ref = b.ref
  left join org.unidad bp on bp.id = b.padre_id
  left join org.unidad pp on pp.id = p.padre_id
  left join org.unidad_linaje l
    on l.escenario_id = p_prop and (l.origen_ref = b.ref or l.destino_ref = p.ref);
```

Equivalentes: `procesos.diferencias_procesos(base, prop)` (por `ref`, compara código, nombre, nivel, padre, dueño, categoría) y `org.diferencias_dotacion(base, prop)` (suma `dotacion + externos_estables` por `unidad.ref`, alimenta "actual vs proyectado"). El comparador de M6 pinta `marca` declarada **y** `cambio` calculado; si difieren (p. ej. marcada "sin_cambio" pero movida), la UI lo señala.

### 6.3 Congelar una publicación

`entregables.congelar_version(p_entregable uuid, p_etiqueta text, p_motivo text) returns uuid` (security definer; exige `pm` o `socio`):

1. Bloqueo `pg_advisory_xact_lock(hashtext('snap:' || p_entregable))`; `numero = max + 1`.
2. Recorre secciones y bloques en orden; **descarta** `nota_interna`; resuelve cada bloque vivo:
   - `grafico` / `matriz` → ejecuta la consulta con sus filtros y guarda **los datos**, no la consulta.
   - `organigrama` / `mapa_procesos` → serializa el escenario (unidades o procesos + relaciones) a JSON.
   - `cita` → copia enunciado del hallazgo y la cita aprobada; aborta si el hallazgo no está `validado` o es `sensible` sin aprobación.
3. Inserta `snapshot` + `snapshot_seccion` con `hash = encode(sha256(convert_to(contenido::text,'UTF8')),'hex')` (jsonb ya normaliza el orden de claves).
4. Encola la Edge Function `exportar` (HTML → PDF y plantilla DOCX de UCAB) que sube a `entregables-publicados/…` y completa `archivo_pdf_id`/`archivo_docx_id` (única actualización permitida, una vez).
5. Publicar es un paso aparte (`portal.publicacion`), así una versión puede ir primero a validación del comité y publicarse después.

Diferencias entre versiones: por `snapshot_seccion.codigo` se comparan hashes (sección cambiada / igual / nueva / quitada) y la UI hace el diff de texto solo de las cambiadas. Las respuestas `se_incorpora` registran `aplicada_en_snapshot_id`, lo que cierra el ciclo nota → versión.

Un **escenario** se publica igual: `tipo = 'escenario'`, contenido = unidades/procesos serializados; el visor interactivo del portal lee el snapshot, nunca `org.*`.

---

## 7. Codificación legible

| Objeto | Formato | Regex | Serie en `core.contador` | Ejemplo |
|---|---|---|---|---|
| Proyecto | siglas del cliente + dígito opcional | `^[A-Z]{3,5}[0-9]?$` | — (manual, único por firma) | `CCC`, `CCC2` |
| Entrevista | `{P}-E{nn}` | `^[A-Z]{3,5}[0-9]?-E[0-9]{2,3}$` | `E` | `CCC-E03` |
| Hallazgo | `{P}-H-{nnn}` | `-H-[0-9]{3,4}$` | `H` | `CCC-H-012` |
| Requerimiento | `{bloque}-{nn}` (dentro del proyecto) | `^[A-F]-[0-9]{2}$` | `REQ-{bloque}` | `B-07` |
| Documento | `{P}-DOC-{bloque}-{nn}` | `-DOC-[A-Z]-[0-9]{2,3}$` | `DOC-{bloque}` (si viene de un requerimiento, toma su número) | `CCC-DOC-B-07` |
| Proceso | `M` / `M.N` / `M.N.S` por escenario | `^[0-9]{1,2}(\.[0-9]{1,2}){0,2}$` | — (lo define el consultor; único por escenario) | `3`, `3.2`, `3.2.1` |
| Sistema | `{P}-SIS-{nn}` | | `SIS` | `CCC-SIS-04` |
| Decisión pendiente | `{P}-DP-{nn}` | | `DP` | `CCC-DP-03` |
| Entregable | `{P}-ENT-{nn}` | | `ENT` | `CCC-ENT-01` |
| Versión de entregable | `v{mayor}.{menor}` (menor = interna, mayor = enviada/publicada) | `^v[0-9]+\.[0-9]+$` | — | `CCC-ENT-01 v1.0` |
| Nota de validación | `{ENT}-N-{nnn}` | | `N-{entregable}` | `CCC-ENT-01-N-015` |
| Escenario | `ACT-D`, `ACT-R`, `PROP-A`… | `^(ACT-[DR]\|PROP-[A-Z])$` | — | `PROP-A` |

```sql
create function core.siguiente_codigo(p_proyecto uuid, p_serie text) returns int
language sql volatile security definer set search_path = '' as $$
  insert into core.contador (proyecto_id, serie, ultimo) values (p_proyecto, p_serie, 1)
  on conflict (proyecto_id, serie) do update set ultimo = core.contador.ultimo + 1
  returning ultimo;
$$;
-- Trigger before insert en entrevista:
-- new.codigo := (select codigo from core.proyecto where id = new.proyecto_id)
--               || '-E' || lpad(core.siguiente_codigo(new.proyecto_id,'E')::text, 2, '0');
```

Reglas: el código se asigna en el INSERT y no cambia; los huecos (filas eliminadas) no se rellenan; `lpad` crece solo (E100 es válido); en procesos, renumerar es un cambio de escenario visible en el diff, no una edición silenciosa, porque `ref` conserva la identidad.

---

## 8. Migración e importación

Todas las importaciones pasan por `org.import_lote` (aunque el destino sea otro esquema): archivo en `evidencia/…/importaciones`, hash para idempotencia, validación, vista previa, aplicar, y opción de revertir (borra lo creado por `destino_ref`). En PG17, `MERGE … RETURNING` permite aplicar e informar lo creado en una sola sentencia, y `JSON_TABLE` permite parsear JSON en SQL si se prefiere no hacerlo en la Edge Function.

### 8.1 Excel de conteo de personal del cliente → escenario Real

Columnas esperadas (una fila por persona **o** por combinación unidad-cargo con cantidad; el importador detecta cuál):

| Columna (encabezado aceptado) | Obligatoria | Destino |
|---|---|---|
| `Vicepresidencia Ejecutiva` / `Nivel 1` | sí | `org.unidad` (tipo vp_ejecutiva) |
| `Vicepresidencia` / `Nivel 2` | no | `org.unidad` hija |
| `Gerencia` / `Nivel 3` | no | hija |
| `Coordinación` / `Departamento` / `Nivel 4` | no | hija |
| `Cargo` / `Denominación del cargo` | sí | `org.cargo_patron` (escenario Real; se deduplica por `lower(unaccent)` + `sinonimos`) |
| `Código de cargo` | no | `cargo_patron.codigo` |
| `Familia` | no | `org.familia` |
| `Nivel` / `Grado` | no | `org.nivel` |
| `Reporta a (cargo)` | no | `plaza.reporta_a_id` (por denominación dentro de la unidad padre) |
| `Tipo de personal` (`fijo`, `contratado`, `externo estable`) | sí | `externo estable` → `plaza.externos_estables`; resto → `plaza.dotacion` |
| `Cantidad` | no (default 1) | suma a `plaza.dotacion` |
| `Sede` | no | `import_fila.datos` (sin columna en plaza por ahora) |

**Columnas que se rechazan y no se guardan**: cualquier encabezado que coincida con nombre, apellido, cédula, documento, correo, teléfono, salario, sueldo, fecha de nacimiento, dirección. Se registran en `import_lote.columnas_descartadas`. Validaciones: celdas de jerarquía vacías intermedias, ciclos en "reporta a", cargos con dotación 0, totales por VP vs total del archivo (se muestran antes de aplicar). Al aplicar, cada unidad creada actualiza `core.area.unidad_ref` si el nombre coincide.

### 8.2 Mapa de procesos Rower v18 (JSON) → `procesos.proceso`

Estructura de origen: `meta{proyecto, version, niveles, totales{macroprocesos, procesos, porCategoria, porMadurez}}` y `macroprocesos[]{prefijo, nombre, categoria, procesos[]{codigo, nombre, alcance, dueno, participantes[], cadencia, disparador, output, madurez, fuentes}}`.

| Origen | Destino |
|---|---|
| `macroprocesos[].prefijo` | `proceso.codigo`, `nivel = 0` |
| `macroprocesos[].nombre` / `categoria` | `nombre` / `categoria` (`estrategico`, `operativo`, `soporte` ya coinciden) |
| `procesos[].codigo` (`1.1`) | `codigo`, `nivel = 1`, `padre_id` = macro con ese prefijo |
| `alcance`, `cadencia`, `disparador` | mismas columnas |
| `dueno` | `dueno_texto` (se casa con `dueno_unidad_id` después, en UI) |
| `participantes[]` | `participantes` |
| `output` | `salidas = array[output]` |
| `madurez` (`as-is`, `híbrido`, `to-be`) | `as_is`, `hibrido`, `to_be` |
| `fuentes` | `fuentes_texto` **anonimizado** |

Advertencia: en v18 el campo `fuentes` trae el **nombre de la persona entrevistada** junto al código (formato "E-01 Nombre Apellido F1 (fecha) — líneas …"). El importador conserva solo el código, la fecha y las líneas (regex `E-\d{2}`), y descarta el resto. Al terminar, verifica contra `meta.totales` (20 macroprocesos, 186 procesos; reparto por categoría y madurez) y deja el resultado en `import_lote.resumen`; si no cuadra, el lote queda `con_errores` y no se aplica. El JSON puede venir con codificación distinta de UTF-8: el importador valida y normaliza antes de parsear.

### 8.3 JSON de Fireflies → transcripción, segmentos y minuta

Campos que se esperan del export (confirmar con el JSON de ejemplo que pide el plan antes de cerrar el mapeo):

| Origen (Fireflies) | Destino | Tratamiento |
|---|---|---|
| `title` | — | **descartado** (suele traer el nombre del entrevistado) |
| `date` | `entrevista.realizada_en` | epoch → timestamptz |
| `duration` | `entrevista.duracion_min` | normalizar unidad |
| `participants` / `meeting_attendees` / correos | — | **descartados** |
| `sentences[].index` | `segmento.indice` | |
| `sentences[].speaker_name` / `speaker_id` | `segmento.hablante` | mapeo a `E`, `C1`, `C2` con `transcripcion.hablantes`; el consultor confirma quién es quién en la UI |
| `sentences[].start_time` / `end_time` | `inicio_seg` / `fin_seg` | |
| `sentences[].text` | `segmento.texto` | pasa por el filtro de nombres propios (IA + lista de nombres del equipo y del cliente conocidos) antes de insertar |
| `summary.*` (overview, keywords, action_items) | — | descartado: la minuta la genera nuestra plantilla, no la de Fireflies |

Flujo: subida al bucket `evidencia` → `core.archivo` + `import_lote(tipo='fireflies')` → Edge Function `procesar-entrevista`: anonimiza, inserta `transcripcion` (version n, `anonimizada = true`) y `transcripcion_segmento`, arma `dialogo` → `ia.ejecucion(tipo='minuta')` con la plantilla del proyecto → `evidencia.minuta(estado='borrador_ia')` + hallazgos `propuesto` con `hallazgo_fuente` (`t_inicio_seg`, `cita_textual`, `cita_verificada` tras comprobar que el texto está en el segmento) + `entrevista_cobertura`. Entrevista pasa a `minuta`. El consultor revisa y marca `revisada`.

---

## 9. Orden de migraciones por sprint

Nombres en `supabase/migrations/AAAAMMDDHHMMSS_{nombre}.sql`. Cada migración habilita RLS y crea sus políticas en el mismo archivo (nada nace abierto).

| Sprint | Fechas (plan) | Migraciones | Habilita |
|---|---|---|---|
| **S0** | 24–25 nov | `s0_01_extensiones` (pgcrypto, citext, unaccent; `vector` se difiere) · `s0_02_core` (firma, perfil, miembro_firma, cliente, proyecto, miembro_proyecto, usuario_cliente, rol_cliente_proyecto, area, catalogo, contador, archivo, `tocar()`) · `s0_03_helpers_rls` (§4.2) · `s0_04_auditoria` (evento, registrar, inmutable, triggers) · `s0_05_evidencia_entrevistas` (entrevista, transcripcion, segmento, minuta) · `s0_06_evidencia_documentos` (requerimiento_documental, documento, documento_version) · `s0_07_ia_base` (plantilla_prompt, ejecucion) · `s0_08_storage` (3 buckets + políticas) · `s0_09_semillas` (firma UCAB, catálogos, cliente y proyecto CCC, checklist A–F, plantilla de minuta actual) | M4 básico, M3 básico, accesos del equipo |
| **S1** | 26 nov – 11 dic | `s1_01_calendario` (fase, semana, hito, notificacion) · `s1_02_guiones` (guion, guion_seccion, pregunta, entrevista_cobertura) · `s1_03_hallazgos` (hallazgo, hallazgo_fuente, constraint "sin cita no hay hallazgo") · `s1_04_preguntas_guia` (entregables.pregunta_guia, crea el esquema) · `s1_05_vistas_tablero` (avance de entrevistas, cobertura documental, hallazgos por dimensión) | M2, plan de entrevistas, M5 |
| **S2** | 14 dic – 15 ene | `s2_01_escenario` · `s2_02_org` (unidad, relacion, comite, comite_miembro, decision_pendiente, denominacion_permitida, familia, nivel, cargo_patron, plaza) · `s2_03_importacion` (import_lote, import_fila) · `s2_04_procesos` (proceso, sistema, proceso_unidad, proceso_sistema, cruce) · `s2_05_hallazgo_vinculo` · `s2_06_escenarios_funciones` (clonar, diferencias, bloqueo) | M6 actual, M7 actual, importadores, heatmaps y matrices |
| **S3** | 18 ene – 5 feb | `s3_01_entregables` (plantilla, entregable, seccion, bloque_contenido, `core.hito.entregable_id` FK) · `s3_02_snapshots` (snapshot, snapshot_seccion, congelar_version, inmutable) · `s3_03_validacion` (envio_validacion, envio_validador, veredicto, nota, respuesta) · `s3_04_portal` (invitacion, publicacion, descarga, `mis_solicitudes`, `subir_documento`, políticas de cliente) · `s3_05_vistas_portafolio` (M1) | M10, M9, M11, M1 · informe 29-ene |
| **S4** | feb – mar | `s4_01_linaje` (unidad_linaje) · `s4_02_cargos_ui` (descripcion_cargo; índices de dotación) · `s4_03_flujos` (procesos.flujo_version) · `s4_04_ia_corpus` (`create extension vector`, corpus_documento, corpus_fragmento, HNSW, `ia.buscar`) · `s4_05_ia_asistente` (conversacion, mensaje, propuesta) | Escenarios propuestos y comparador, M8, M12 |

Nota de orden: `familia`, `nivel`, `cargo_patron` y `plaza` nacen en S2 (no en S4 como su pantalla) porque el importador del conteo de personal las necesita para registrar la dotación actual.

---

## 10. Riesgos y decisiones abiertas

| # | Tema | Riesgo | Propuesta / decisión que falta |
|---|---|---|---|
| 1 | **Embeddings del asistente (M12)** | Anthropic no ofrece un modelo de embeddings propio (su documentación remite a proveedores externos como Voyage AI). Eso suma un tercero que recibe texto de entrevistas de un cliente sensible, con su propio acuerdo de tratamiento de datos; y la restricción de Claude en Venezuela aplica igual a cualquier función de IA visible al cliente. | S4 arranca con búsqueda léxica (`tsvector`, como Rower) y la columna `embedding` nula. Decidir proveedor y dimensión antes de S4; ajustar `vector(1024)` a lo elegido. |
| 2 | **Datos personales en archivos crudos** | El Excel de conteo y el JSON de Fireflies llegan con nombres (y quizá cédulas o salarios). La base no los guarda, pero el archivo crudo en `evidencia` sí. | Definir retención: borrar el crudo tras aplicar la importación (dejando solo hash y resumen) o guardarlo con `retener_hasta` corto. Recomendado: borrar. Misma decisión para la correspondencia código de entrevista ↔ persona (hoy fuera de la plataforma). |
| 3 | **Valor del veredicto del comité** | El comité entra por enlace mágico al correo; un veredicto "valida" queda atribuido a quien controla ese buzón, sin segundo factor. Si el cliente lo usa como aprobación formal ante Presidencia, puede no bastar. | Confirmar con la PM si el veredicto en plataforma es la aprobación oficial o un insumo para el acta. Si es oficial: MFA por TOTP para `rol='comite'` y acta PDF congelada con hash del snapshot validado. |
| 4 | **Tamaño y fidelidad del snapshot** | Congelar datos resueltos (gráficos, organigramas completos) hace snapshots grandes y duplica información; congelar referencias haría que una versión publicada cambie si cambian los datos vivos. | Se eligen datos resueltos (fidelidad sobre espacio). Vigilar tamaño por snapshot; si un entregable supera unos pocos MB de JSON, mover `contenido` a Storage y dejar en la tabla solo hash y ruta. |
| 5 | **Tenencia y propiedad** | El modelo soporta varias firmas, pero el plan no define si la plataforma es de UCAB, de Boosty o compartida, ni quién paga Supabase y la API. Eso cambia quién es `socio_admin`, dónde vive el proyecto de Supabase y quién responde por los datos del cliente. | Mantener `core.firma` desde S0 (costo bajo) y decidir propiedad antes de invitar al primer usuario del cliente (S3). |
