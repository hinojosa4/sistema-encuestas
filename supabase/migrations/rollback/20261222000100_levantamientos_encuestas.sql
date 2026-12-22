-- Manual rollback for 20261222000100. Refuses to discard any linked/web data.
BEGIN;
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM public.levantamientos_encuesta)
       OR EXISTS (SELECT 1 FROM public.encuesta_titulados WHERE levantamiento_id IS NOT NULL OR source_kind IS NOT NULL OR envio_id IS NOT NULL)
       OR EXISTS (SELECT 1 FROM public.encuesta_empleadores WHERE levantamiento_id IS NOT NULL OR source_kind IS NOT NULL OR envio_id IS NOT NULL) THEN
        RAISE EXCEPTION 'Rollback refused: linked survey data exists. Export and reconcile it before any rollback.';
    END IF;
END $$;
DROP FUNCTION IF EXISTS public.asociar_respuestas_historicas(TEXT,UUID,BIGINT[],INTEGER);
DROP FUNCTION IF EXISTS public.registrar_respuesta_encuesta_publica(TEXT,UUID,TEXT,BOOLEAN,JSONB);
DROP FUNCTION IF EXISTS public.obtener_instrumento_publico(TEXT);
DROP FUNCTION IF EXISTS public.cambiar_estado_levantamiento(UUID,TEXT);
DROP FUNCTION IF EXISTS public.crear_levantamiento_encuesta(UUID,UUID,TEXT,TEXT,INTEGER,TEXT,TIMESTAMPTZ,TIMESTAMPTZ);
DROP FUNCTION IF EXISTS public.publicar_version_instrumento(UUID);
DROP FUNCTION IF EXISTS public.crear_version_instrumento_borrador(TEXT,TEXT,JSONB,TEXT,UUID);
DROP FUNCTION IF EXISTS public.crear_estudio_encuesta(TEXT,TEXT,INTEGER);
DROP TRIGGER IF EXISTS instrumento_version_publicada_inmutable ON public.instrumentos_encuesta_versiones;
DROP FUNCTION IF EXISTS public.bloquear_version_instrumento_publicada();
ALTER TABLE public.encuesta_titulados DROP COLUMN IF EXISTS estado_validacion, DROP COLUMN IF EXISTS estado_procedencia, DROP COLUMN IF EXISTS envio_id, DROP COLUMN IF EXISTS instrumento_version_id, DROP COLUMN IF EXISTS source_kind, DROP COLUMN IF EXISTS levantamiento_id;
ALTER TABLE public.encuesta_empleadores DROP COLUMN IF EXISTS estado_validacion, DROP COLUMN IF EXISTS estado_procedencia, DROP COLUMN IF EXISTS envio_id, DROP COLUMN IF EXISTS instrumento_version_id, DROP COLUMN IF EXISTS source_kind, DROP COLUMN IF EXISTS levantamiento_id;
DROP TABLE IF EXISTS public.consentimientos_encuesta, public.envios_encuesta, public.levantamientos_encuesta, public.instrumentos_encuesta_versiones, public.instrumentos_encuesta, public.estudios_encuesta;
COMMIT;
