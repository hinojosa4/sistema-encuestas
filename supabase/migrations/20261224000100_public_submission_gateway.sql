-- Server-gateway hardening for public submissions. Apply after C4 + 20261223000100.
-- No historical response data is changed.
BEGIN;
SET LOCAL lock_timeout = '10s';

ALTER TABLE public.configuracion_recoleccion_web
    ADD COLUMN IF NOT EXISTS gateway_token_hash TEXT;

CREATE TABLE IF NOT EXISTS public.control_limite_ip_web (
    levantamiento_id UUID NOT NULL REFERENCES public.levantamientos_encuesta(id) ON DELETE RESTRICT,
    ip_hash TEXT NOT NULL CHECK (ip_hash ~ '^[a-f0-9]{64}$'),
    ventana TIMESTAMPTZ NOT NULL,
    cantidad INTEGER NOT NULL CHECK (cantidad BETWEEN 1 AND 10),
    PRIMARY KEY (levantamiento_id, ip_hash, ventana)
);
ALTER TABLE public.control_limite_ip_web ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.control_limite_ip_web FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.registrar_respuesta_encuesta_gateway(
    p_gateway_token_hash TEXT,
    p_ip_hash TEXT,
    p_codigo_publico TEXT,
    p_submission_id UUID,
    p_consent_version TEXT,
    p_consent_accepted BOOLEAN,
    p_answers JSONB
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
    configured_hash TEXT;
    lifting_id UUID;
    bucket TIMESTAMPTZ := date_trunc('minute', now());
    changed INTEGER;
BEGIN
    IF p_gateway_token_hash IS NULL OR p_gateway_token_hash !~ '^[a-f0-9]{64}$'
       OR p_ip_hash IS NULL OR p_ip_hash !~ '^[a-f0-9]{64}$' THEN
        RAISE EXCEPTION 'Solicitud no autorizada.' USING ERRCODE='42501';
    END IF;
    SELECT gateway_token_hash INTO configured_hash
      FROM public.configuracion_recoleccion_web
     WHERE singleton IS TRUE AND habilitada IS TRUE;
    IF configured_hash IS NULL OR configured_hash IS DISTINCT FROM p_gateway_token_hash THEN
        RAISE EXCEPTION 'Solicitud no autorizada.' USING ERRCODE='42501';
    END IF;
    SELECT id INTO lifting_id FROM public.levantamientos_encuesta
     WHERE codigo_publico=p_codigo_publico AND origen='formulario_web' AND estado='activo'
       AND (fecha_apertura IS NULL OR fecha_apertura <= now())
       AND (fecha_cierre IS NULL OR fecha_cierre > now());
    IF lifting_id IS NULL THEN RAISE EXCEPTION 'El levantamiento no está disponible.' USING ERRCODE='55000'; END IF;

    INSERT INTO public.control_limite_ip_web(levantamiento_id,ip_hash,ventana,cantidad)
    VALUES (lifting_id,p_ip_hash,bucket,1)
    ON CONFLICT (levantamiento_id,ip_hash,ventana) DO UPDATE
       SET cantidad=public.control_limite_ip_web.cantidad+1
       WHERE public.control_limite_ip_web.cantidad < 10;
    GET DIAGNOSTICS changed=ROW_COUNT;
    IF changed=0 THEN RAISE EXCEPTION 'Límite de solicitudes por IP alcanzado.' USING ERRCODE='53300'; END IF;

    RETURN public.registrar_respuesta_encuesta_publica(
        p_codigo_publico,p_submission_id,p_consent_version,p_consent_accepted,p_answers);
END $$;

-- The public key may call only the gateway wrapper. The original RPC remains
-- callable by its owner internally but cannot be used as an alternate public path.
REVOKE ALL ON FUNCTION public.registrar_respuesta_encuesta_publica(TEXT,UUID,TEXT,BOOLEAN,JSONB)
    FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.registrar_respuesta_encuesta_gateway(TEXT,TEXT,TEXT,UUID,TEXT,BOOLEAN,JSONB)
    FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.registrar_respuesta_encuesta_gateway(TEXT,TEXT,TEXT,UUID,TEXT,BOOLEAN,JSONB)
    TO anon, authenticated;
COMMIT;
