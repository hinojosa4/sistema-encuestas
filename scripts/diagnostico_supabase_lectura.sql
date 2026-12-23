-- DIAGNÓSTICO DE SOLO LECTURA: ejecutar en Supabase SQL Editor.
-- No devuelve respuestas individuales ni realiza escrituras.
BEGIN TRANSACTION READ ONLY;

SELECT to_regclass('public.estudios_encuesta') AS estudios,
       to_regclass('public.instrumentos_encuesta') AS instrumentos,
       to_regclass('public.instrumentos_encuesta_versiones') AS versiones,
       to_regclass('public.levantamientos_encuesta') AS levantamientos,
       to_regclass('public.envios_encuesta') AS envios,
       to_regclass('public.consentimientos_encuesta') AS consentimientos,
       to_regclass('public.encuesta_titulados') AS respuestas_titulados,
       to_regclass('public.encuesta_empleadores') AS respuestas_empleadores,
       to_regclass('public.control_limite_envio_web') AS limitador_web,
       to_regclass('public.control_limite_ip_web') AS limitador_ip_web,
       to_regclass('public.configuracion_recoleccion_web') AS compuerta_recoleccion;

SELECT c.relname AS tabla, c.relrowsecurity AS rls_activo, c.relforcerowsecurity AS rls_forzado
FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE n.nspname='public' AND c.relname IN (
 'estudios_encuesta','instrumentos_encuesta','instrumentos_encuesta_versiones','levantamientos_encuesta',
 'envios_encuesta','consentimientos_encuesta','encuesta_titulados','encuesta_empleadores','control_limite_envio_web','control_limite_ip_web','configuracion_recoleccion_web')
ORDER BY c.relname;

SELECT tablename, policyname, roles, cmd, qual, with_check
FROM pg_policies WHERE schemaname='public'
 AND tablename IN ('estudios_encuesta','instrumentos_encuesta','instrumentos_encuesta_versiones','levantamientos_encuesta',
 'envios_encuesta','consentimientos_encuesta','encuesta_titulados','encuesta_empleadores','control_limite_envio_web','control_limite_ip_web','configuracion_recoleccion_web')
ORDER BY tablename, policyname;

SELECT p.proname, pg_get_function_identity_arguments(p.oid) AS argumentos,
       has_function_privilege('anon',p.oid,'EXECUTE') AS anon_execute,
       has_function_privilege('authenticated',p.oid,'EXECUTE') AS authenticated_execute,
       p.prosecdef AS security_definer
FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
WHERE n.nspname='public' AND p.proname IN (
 'obtener_instrumento_publico','registrar_respuesta_encuesta_publica','registrar_respuesta_encuesta_gateway','limitar_envios_web_por_minuto','verificar_recoleccion_web_habilitada')
ORDER BY p.proname;

-- Foreign-key definitions, validation state, and delete/update rules (including import links).
SELECT con.conname, con.conrelid::regclass AS tabla_origen, con.confrelid::regclass AS tabla_destino,
       con.convalidated, con.confdeltype, con.confupdtype, pg_get_constraintdef(con.oid) AS definicion
FROM pg_constraint con
WHERE con.contype='f' AND con.connamespace='public'::regnamespace
  AND (con.conrelid IN ('public.encuesta_titulados'::regclass,'public.encuesta_empleadores'::regclass,
                        'public.envios_encuesta'::regclass,'public.consentimientos_encuesta'::regclass)
       OR con.conname IN ('encuesta_titulados_importacion_fk','encuesta_empleadores_importacion_fk'))
ORDER BY tabla_origen::text, con.conname;

-- Consent and web-send linkage checks; these are counts only, no response content is exposed.
SELECT 'envios_sin_levantamiento' AS control, count(*) AS cantidad
FROM public.envios_encuesta e LEFT JOIN public.levantamientos_encuesta l ON l.id=e.levantamiento_id
WHERE l.id IS NULL
UNION ALL
SELECT 'consentimientos_sin_envio', count(*)
FROM public.consentimientos_encuesta c LEFT JOIN public.envios_encuesta e ON e.id=c.envio_id
WHERE e.id IS NULL;

-- Supabase migration ledger presence only; no migration metadata is assumed across CLI versions.
SELECT to_regclass('supabase_migrations.schema_migrations') AS migration_ledger;

SELECT singleton, habilitada, (gateway_token_hash IS NOT NULL) AS gateway_hash_configurado, updated_at
FROM public.configuracion_recoleccion_web;

SELECT table_name, column_name, data_type, is_nullable
FROM information_schema.columns
WHERE table_schema='public' AND table_name IN ('encuesta_titulados','encuesta_empleadores')
 AND column_name IN ('levantamiento_id','source_kind','instrumento_version_id','envio_id','raw_data',
 'respuestas_originales','codigos_ordinales','selecciones_multiples','calidad_datos','nivel_posgrado_deseado',
 'interes_credito_educativo','consentimiento_version','respuesta_titulado_id','respuesta_empleador_id')
ORDER BY table_name, ordinal_position;

-- Aggregate provenance only. NULL/unknown history is not auto-assigned to a lifting.
SELECT 'encuesta_titulados' AS poblacion, source_kind, count(*) AS registros
FROM public.encuesta_titulados GROUP BY source_kind
UNION ALL
SELECT 'encuesta_empleadores', source_kind, count(*)
FROM public.encuesta_empleadores GROUP BY source_kind
ORDER BY 1,2;

SELECT l.id, l.nombre, l.poblacion, l.origen, l.estado, v.estado AS estado_instrumento,
       count(r.id) AS respuestas
FROM public.levantamientos_encuesta l
JOIN public.instrumentos_encuesta_versiones v ON v.id=l.instrumento_version_id
LEFT JOIN LATERAL (
  SELECT id FROM public.encuesta_titulados t WHERE l.poblacion='encuesta_titulados' AND t.levantamiento_id=l.id
  UNION ALL
  SELECT id FROM public.encuesta_empleadores e WHERE l.poblacion='encuesta_empleadores' AND e.levantamiento_id=l.id
) r ON true
GROUP BY l.id,l.nombre,l.poblacion,l.origen,l.estado,v.estado,l.created_at ORDER BY l.created_at;

ROLLBACK;
