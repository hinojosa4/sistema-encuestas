-- Stage 1 hardening. Additive only; no backfill or changes to historical rows.
-- Apply after 20261222000100_levantamientos_encuestas.sql.
BEGIN;
SET LOCAL lock_timeout = '10s';

CREATE TABLE IF NOT EXISTS public.control_limite_envio_web (
    levantamiento_id UUID NOT NULL REFERENCES public.levantamientos_encuesta(id) ON DELETE RESTRICT,
    ventana TIMESTAMPTZ NOT NULL,
    cantidad INTEGER NOT NULL CHECK (cantidad BETWEEN 1 AND 60),
    PRIMARY KEY (levantamiento_id, ventana)
);
ALTER TABLE public.control_limite_envio_web ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.control_limite_envio_web FROM PUBLIC, anon, authenticated;

-- A DB-side kill switch is required because clients can invoke granted RPCs directly.
-- It starts disabled and is only changed manually by an administrator in SQL Editor.
CREATE TABLE IF NOT EXISTS public.configuracion_recoleccion_web (
    singleton BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (singleton),
    habilitada BOOLEAN NOT NULL DEFAULT FALSE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO public.configuracion_recoleccion_web(singleton, habilitada)
VALUES (TRUE, FALSE) ON CONFLICT (singleton) DO NOTHING;
ALTER TABLE public.configuracion_recoleccion_web ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.configuracion_recoleccion_web FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.verificar_recoleccion_web_habilitada()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE enabled BOOLEAN;
BEGIN
    IF NEW.source_kind <> 'formulario_web' THEN RETURN NEW; END IF;
    SELECT habilitada INTO enabled FROM public.configuracion_recoleccion_web WHERE singleton = TRUE;
    IF enabled IS DISTINCT FROM TRUE THEN
        RAISE EXCEPTION 'La recolección web está deshabilitada.' USING ERRCODE='55000';
    END IF;
    RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS envios_encuesta_recoleccion_gate ON public.envios_encuesta;
CREATE TRIGGER envios_encuesta_recoleccion_gate
    BEFORE INSERT ON public.envios_encuesta
    FOR EACH ROW EXECUTE FUNCTION public.verificar_recoleccion_web_habilitada();
REVOKE ALL ON FUNCTION public.verificar_recoleccion_web_habilitada() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.limitar_envios_web_por_minuto()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE bucket TIMESTAMPTZ := date_trunc('minute', now()); updated_count INTEGER;
BEGIN
    IF NEW.source_kind <> 'formulario_web' THEN RETURN NEW; END IF;
    INSERT INTO public.control_limite_envio_web(levantamiento_id, ventana, cantidad)
    VALUES (NEW.levantamiento_id, bucket, 1)
    ON CONFLICT (levantamiento_id, ventana) DO UPDATE
       SET cantidad = public.control_limite_envio_web.cantidad + 1
       WHERE public.control_limite_envio_web.cantidad < 60;
    GET DIAGNOSTICS updated_count = ROW_COUNT;
    IF updated_count = 0 THEN RAISE EXCEPTION 'Límite temporal de envíos alcanzado.' USING ERRCODE='53300'; END IF;
    RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS envios_encuesta_limite_web ON public.envios_encuesta;
CREATE TRIGGER envios_encuesta_limite_web
    BEFORE INSERT ON public.envios_encuesta
    FOR EACH ROW EXECUTE FUNCTION public.limitar_envios_web_por_minuto();
REVOKE ALL ON FUNCTION public.limitar_envios_web_por_minuto() FROM PUBLIC, anon, authenticated;

-- Bound direct RPC payloads at the database boundary too (NOT VALID avoids rejecting history).
DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.encuesta_titulados'::regclass AND conname='titulados_web_payload_size') THEN
        ALTER TABLE public.encuesta_titulados ADD CONSTRAINT titulados_web_payload_size
            CHECK (source_kind IS DISTINCT FROM 'formulario_web' OR pg_column_size(raw_data) <= 65536) NOT VALID;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.encuesta_empleadores'::regclass AND conname='empleadores_web_payload_size') THEN
        ALTER TABLE public.encuesta_empleadores ADD CONSTRAINT empleadores_web_payload_size
            CHECK (source_kind IS DISTINCT FROM 'formulario_web' OR pg_column_size(raw_data) <= 65536) NOT VALID;
    END IF;
END $$;
COMMIT;
