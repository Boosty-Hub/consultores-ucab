-- Semillas F0: firma UCAB, cliente y proyecto CCC, checklist documental A–F y plantilla de minuta.

insert into core.firma (id, nombre) values ('00000000-0000-0000-0000-00000000ca0b', 'Consultores UCAB')
on conflict (id) do nothing;

insert into core.cliente (id, firma_id, nombre, sector)
values ('00000000-0000-0000-0000-0000000cc001', '00000000-0000-0000-0000-00000000ca0b', 'Consorcio Credicard', 'Medios de pago')
on conflict (id) do nothing;

insert into core.proyecto (id, cliente_id, codigo, nombre, tipo, objetivo, alcance, fuera_alcance, reglas_discurso, vocabulario_vetado, config, inicio, estado)
values (
  '00000000-0000-0000-0000-0000000cc0a1',
  '00000000-0000-0000-0000-0000000cc001',
  'CCC',
  'Optimización del modelo organizativo',
  array['T1','T2'],
  'Optimizar el modelo organizativo ante el cambio de misión: de prestar servicios de medios de pago a crear tecnología, con procesos regulares y proyectos en paralelo.',
  array[
    'Retos estratégicos del negocio y su efecto en la gobernanza y la estructura',
    'Diseño organizativo actual: vicepresidencias, unidades, relaciones, control y toma de decisiones',
    'Mapa de procesos global, flujo de trabajo entre áreas y sistemas que los soportan',
    'Buenas prácticas de organizaciones homólogas nacionales e internacionales',
    'Nuevo modelo organizativo con objetivos y responsabilidades por instancia y mapa de procesos que lo soporta',
    'Estructura patrón de cargos con impacto aproximado en la dotación por área'
  ],
  array[
    'Estudios salariales y montos de compensación',
    'Reclasificación de cargos y evaluación de perfiles',
    'Implementación del nuevo modelo y gestión de la transición',
    'Levantar o redocumentar procesos',
    'Diseñar o implementar arquitectura, modelos o prototipos de IA'
  ],
  array[
    'Confidencialidad estricta',
    'Nunca hablar de reducción de personal, despidos ni desaparición de áreas; la eficiencia se puede tratar, el recorte no',
    'El marco estatutario no cambia con este proyecto',
    'No anticipar la estructura propuesta, no opinar ni corregir durante la entrevista, no nombrar a otros entrevistados',
    'El especialista externo del equipo no se menciona',
    'Grabar después de que la persona diga su nombre'
  ],
  array['reducción de personal','despido','despidos','recorte','excedente','sobra personal','desaparece','se elimina el área','suprimir','desvinculación'],
  '{"ia_habilitada": true, "atribucion_citas": "nivel", "dimensiones": ["estrategia","estructura","gobernanza","procesos","sistemas","talento"], "pausas": [{"desde":"2026-12-21","hasta":"2027-01-08"}], "entregable_1": "2027-01-29"}'::jsonb,
  '2026-11-23',
  'activo'
) on conflict (id) do nothing;

-- Checklist documental (lista de requerimientos entregada al cliente)
insert into evidencia.requerimiento (proyecto_id, bloque, orden, descripcion) values
('00000000-0000-0000-0000-0000000cc0a1','A',1,'Plan estratégico vigente'),
('00000000-0000-0000-0000-0000000cc0a1','A',2,'Líneas de negocio'),
('00000000-0000-0000-0000-0000000cc0a1','A',3,'Estatuto / marco estatutario'),
('00000000-0000-0000-0000-0000000cc0a1','A',4,'Matriz de autoridades'),
('00000000-0000-0000-0000-0000000cc0a1','A',5,'Portafolio de proyectos'),
('00000000-0000-0000-0000-0000000cc0a1','A',6,'Estudios o propuestas anteriores de reestructuración'),
('00000000-0000-0000-0000-0000000cc0a1','B',1,'Organigrama vigente'),
('00000000-0000-0000-0000-0000000cc0a1','B',2,'Organigramas de los últimos dos años'),
('00000000-0000-0000-0000-0000000cc0a1','B',3,'Manual de organización'),
('00000000-0000-0000-0000-0000000cc0a1','B',4,'Descripciones o perfiles de cargos vigentes'),
('00000000-0000-0000-0000-0000000cc0a1','B',5,'Escaleras de cargos y criterios de ubicación por nivel'),
('00000000-0000-0000-0000-0000000cc0a1','B',6,'Dotación actual por unidad y cargo'),
('00000000-0000-0000-0000-0000000cc0a1','B',7,'Personal externo que trabaja de forma estable'),
('00000000-0000-0000-0000-0000000cc0a1','B',8,'Análisis previos de cargas de trabajo'),
('00000000-0000-0000-0000-0000000cc0a1','B',9,'Indicadores básicos de talento: rotación, vacantes abiertas, tiempo de cobertura'),
('00000000-0000-0000-0000-0000000cc0a1','B',10,'Estudio de clima organizacional reciente'),
('00000000-0000-0000-0000-0000000cc0a1','C',1,'Mapa de procesos vigente'),
('00000000-0000-0000-0000-0000000cc0a1','C',2,'Inventario de procesos y subprocesos'),
('00000000-0000-0000-0000-0000000cc0a1','C',3,'Índice del sistema de gestión documental'),
('00000000-0000-0000-0000-0000000cc0a1','C',4,'Estructura del manual de procesos y procedimientos'),
('00000000-0000-0000-0000-0000000cc0a1','C',5,'Indicadores por proceso'),
('00000000-0000-0000-0000-0000000cc0a1','C',6,'Hallazgos recientes de auditoría de procesos'),
('00000000-0000-0000-0000-0000000cc0a1','C',7,'Modelo de operación con aliados comerciales'),
('00000000-0000-0000-0000-0000000cc0a1','D',1,'Inventario de sistemas y aplicativos por proceso o área'),
('00000000-0000-0000-0000-0000000cc0a1','D',2,'Modelo de atención de desarrollo y requerimientos tecnológicos'),
('00000000-0000-0000-0000-0000000cc0a1','D',3,'Políticas vigentes y estructura del área de gobierno y adopción de IA'),
('00000000-0000-0000-0000-0000000cc0a1','E',1,'Marco normativo y de cumplimiento aplicable'),
('00000000-0000-0000-0000-0000000cc0a1','F',1,'Documentos formales del proyecto: propuesta, metodología, cronograma');

-- Plantilla de minuta (reconstruida de la reunión; se reemplaza por el prompt real del equipo)
insert into ia.plantilla_prompt (proyecto_id, clave, version, texto) values (null, 'minuta', '0.1',
$PROMPT$Eres el analista del equipo de Consultores UCAB. Recibes la transcripción anonimizada de una entrevista en profundidad hecha en el marco de un proyecto de consultoría organizacional. Tu trabajo es producir la minuta interna del equipo.

Reglas:
1. Toda afirmación debe apoyarse en una cita textual corta (máximo 25 palabras) copiada exactamente de la transcripción, con el número de segmento donde aparece. Si no encuentras cita, no hagas la afirmación.
2. No inventes datos, cifras, nombres ni fechas que no estén en la transcripción.
3. No escribas nombres de personas. Refiérete a roles (la persona entrevistada, el consultor).
4. Respeta las reglas de discurso del proyecto que se te indican. Nunca uses lenguaje de reducción de personal, despidos o desaparición de áreas, aunque la persona lo haya mencionado: descríbelo como «preocupación sobre la eficiencia o la carga».
5. Tono institucional, en español, en primera persona del plural del equipo cuando hagas recomendaciones.
6. El tono de la conversación (semáforo) es una lectura interna y prudente: verde abierto, ámbar cauteloso, rojo tenso. Justifícalo con una cita.
7. Clasifica los hallazgos en las dimensiones del proyecto.$PROMPT$);
