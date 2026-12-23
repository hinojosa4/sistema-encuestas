-- Verificación de solo lectura de la preparación web. No devuelve respuestas individuales.
BEGIN TRANSACTION READ ONLY;

-- Existencia y borradores/versiones asociados al estudio.
SELECT e.id AS estudio_id, e.nombre AS estudio, i.poblacion, i.id AS instrumento_id, i.nombre AS instrumento,
       v.id AS version_id, v.numero_version, v.estado AS estado_version,
       jsonb_array_length(v.definicion->'preguntas') AS cantidad_preguntas,
       l.id AS levantamiento_id, l.nombre AS levantamiento, l.origen, l.estado AS estado_levantamiento,
       l.codigo_publico IS NOT NULL AS tiene_codigo_publico
FROM public.estudios_encuesta e
LEFT JOIN public.levantamientos_encuesta l ON l.estudio_id=e.id
LEFT JOIN public.instrumentos_encuesta_versiones v ON v.id=l.instrumento_version_id
LEFT JOIN public.instrumentos_encuesta i ON i.id=v.instrumento_id AND i.poblacion=l.poblacion
WHERE e.nombre='Estudio de mercado laboral de Ingeniería de Sistemas UMSS'
ORDER BY i.poblacion, v.numero_version;

-- Cardinalidad de la configuración pública; debe existir una fila y seguir apagada en esta etapa.
SELECT count(*) AS filas_configuracion,
       COALESCE(bool_or(habilitada), false) AS recopilacion_habilitada,
       max(updated_at) AS ultima_actualizacion
FROM public.configuracion_recoleccion_web WHERE singleton IS TRUE;

-- Conteos agregados por fuente. NULL significa que la fuente histórica no ha sido verificada/asignada.
SELECT 'encuesta_titulados' AS poblacion, COALESCE(source_kind,'(sin asignar)') AS source_kind, count(*) AS total
FROM public.encuesta_titulados GROUP BY source_kind
UNION ALL
SELECT 'encuesta_empleadores', COALESCE(source_kind,'(sin asignar)'), count(*)
FROM public.encuesta_empleadores GROUP BY source_kind
ORDER BY 1,2;

-- Respuestas web, consentimientos y referencias huérfanas (conteos solamente).
SELECT l.poblacion, l.id AS levantamiento_id,
       count(DISTINCT CASE WHEN l.poblacion='encuesta_titulados' THEN t.id END) AS respuestas_titulados,
       count(DISTINCT CASE WHEN l.poblacion='encuesta_empleadores' THEN e.id END) AS respuestas_empleadores,
       count(DISTINCT CASE WHEN c.id IS NOT NULL THEN c.id END) AS consentimientos,
       count(DISTINCT CASE WHEN v.id IS NULL THEN l.id END) AS versiones_huerfanas,
       count(DISTINCT CASE WHEN i.id IS NULL THEN l.id END) AS instrumentos_huerfanos
FROM public.levantamientos_encuesta l
LEFT JOIN public.instrumentos_encuesta_versiones v ON v.id=l.instrumento_version_id
LEFT JOIN public.instrumentos_encuesta i ON i.id=v.instrumento_id AND i.poblacion=l.poblacion
LEFT JOIN public.encuesta_titulados t ON t.levantamiento_id=l.id AND t.source_kind='formulario_web'
LEFT JOIN public.encuesta_empleadores e ON e.levantamiento_id=l.id AND e.source_kind='formulario_web'
LEFT JOIN public.consentimientos_encuesta c ON c.levantamiento_id=l.id AND c.instrumento_version_id=l.instrumento_version_id AND c.poblacion=l.poblacion
WHERE l.origen='formulario_web'
GROUP BY l.poblacion,l.id ORDER BY l.poblacion,l.id;

-- Estado de la gate y rate limiter en DB. Ambos deben tener RLS y sin permiso anon de tabla.
SELECT c.relname, c.relrowsecurity AS rls_activo,
       has_table_privilege('anon',c.oid,'SELECT') AS anon_select,
       has_table_privilege('anon',c.oid,'INSERT') AS anon_insert,
       has_table_privilege('anon',c.oid,'UPDATE') AS anon_update,
       has_table_privilege('anon',c.oid,'DELETE') AS anon_delete
FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE n.nspname='public' AND c.relname IN ('configuracion_recoleccion_web','control_limite_envio_web')
ORDER BY c.relname;

-- FKs existentes en las estructuras de encuestas (convalidación indicada para revisión).
SELECT conrelid::regclass AS tabla, conname AS restriccion, confrelid::regclass AS referencia, convalidated AS validada
FROM pg_constraint
WHERE contype='f' AND connamespace='public'::regnamespace
 AND (conrelid::regclass::text LIKE '%encuesta%' OR confrelid::regclass::text LIKE '%encuesta%')
ORDER BY 1,2;

ROLLBACK;
