-- Interruptor de emergencia idempotente. Conserva todas las respuestas existentes.
BEGIN;
SET LOCAL lock_timeout = '10s';
UPDATE public.configuracion_recoleccion_web
   SET habilitada = FALSE, updated_at = now()
 WHERE singleton IS TRUE;
COMMIT;

SELECT singleton, habilitada, updated_at,
       (SELECT count(*) FROM public.envios_encuesta WHERE source_kind='formulario_web') AS envios_web_conservados
FROM public.configuracion_recoleccion_web WHERE singleton IS TRUE;
