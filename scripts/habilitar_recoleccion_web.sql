-- HabilitaciÃ³n final deliberada. No ejecutar hasta completar la revisiÃ³n institucional,
-- publicaciÃ³n, activaciÃ³n y configuraciÃ³n del gateway/IP confiable. No altera respuestas.
BEGIN;
SET LOCAL lock_timeout = '10s';
SELECT pg_advisory_xact_lock(hashtextextended('habilitar_recoleccion_web_umss_v1', 0));

DO $$
DECLARE
    institutional_approval_confirmed BOOLEAN := FALSE; -- completar solo tras aprobar consentimiento y revisiones acadÃ©micas
    trusted_proxy_verified BOOLEAN := FALSE;           -- completar solo tras validar header sobrescrito por infraestructura
    runtime_environment_verified BOOLEAN := FALSE;     -- completar solo tras desplegar y verificar variables servidor
    p_gateway_hash TEXT := NULL;                    -- SHA-256 del SURVEY_GATEWAY_TOKEN, nunca el token
    p_consent_version TEXT := NULL;
    enabled_count INTEGER;
BEGIN
    IF NOT institutional_approval_confirmed OR NOT trusted_proxy_verified OR NOT runtime_environment_verified
       OR p_consent_version IS NULL OR p_gateway_hash !~ '^[a-f0-9]{64}$' THEN
        RAISE EXCEPTION 'Bloqueado: faltan aprobaciones/configuraciÃ³n institucional, proxy confiable, entorno o hash del gateway.';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.configuracion_recoleccion_web WHERE singleton IS TRUE AND habilitada IS FALSE) THEN
        RAISE EXCEPTION 'Falta una configuraciÃ³n singleton existente y apagada.';
    END IF;
    IF (SELECT count(*) FROM public.levantamientos_encuesta l JOIN public.instrumentos_encuesta_versiones v ON v.id=l.instrumento_version_id
        JOIN public.instrumentos_encuesta i ON i.id=v.instrumento_id
        WHERE l.origen='formulario_web' AND l.estado='activo' AND v.estado='publicada'
          AND v.consentimiento_version=p_consent_version AND v.definicion->>'consentimientoVersion'=p_consent_version
          AND ((i.poblacion='encuesta_titulados' AND l.poblacion=i.poblacion AND jsonb_array_length(v.definicion->'preguntas')=48)
            OR (i.poblacion='encuesta_empleadores' AND l.poblacion=i.poblacion AND jsonb_array_length(v.definicion->'preguntas')=29))) <> 2
       OR (SELECT count(DISTINCT i.poblacion) FROM public.levantamientos_encuesta l
            JOIN public.instrumentos_encuesta_versiones v ON v.id=l.instrumento_version_id
            JOIN public.instrumentos_encuesta i ON i.id=v.instrumento_id
            WHERE l.origen='formulario_web' AND l.estado='activo' AND v.estado='publicada'
              AND v.consentimiento_version=p_consent_version) <> 2 THEN
        RAISE EXCEPTION 'Se requieren los dos levantamientos activos, correctos y ligados a versiones publicadas con el consentimiento esperado.';
    END IF;
    IF to_regprocedure('public.registrar_respuesta_encuesta_gateway(text,text,text,uuid,text,boolean,jsonb)') IS NULL
       OR to_regprocedure('public.registrar_respuesta_encuesta_publica(text,uuid,text,boolean,jsonb)') IS NULL THEN
        RAISE EXCEPTION 'No estÃ¡ instalada la RPC gateway esperada.';
    END IF;
    IF has_function_privilege('anon','public.registrar_respuesta_encuesta_publica(text,uuid,text,boolean,jsonb)','EXECUTE')
       OR has_function_privilege('authenticated','public.registrar_respuesta_encuesta_publica(text,uuid,text,boolean,jsonb)','EXECUTE') THEN
        RAISE EXCEPTION 'La RPC interna antigua sigue expuesta; aplique/revise la migraciÃ³n gateway.';
    END IF;
    IF NOT has_function_privilege('anon','public.registrar_respuesta_encuesta_gateway(text,text,text,uuid,text,boolean,jsonb)','EXECUTE') THEN
        RAISE EXCEPTION 'La RPC gateway no estÃ¡ disponible para la API pÃºblica.';
    END IF;
    IF has_table_privilege('anon','public.encuesta_titulados','SELECT,INSERT,UPDATE,DELETE')
       OR has_table_privilege('anon','public.encuesta_empleadores','SELECT,INSERT,UPDATE,DELETE')
       OR NOT (SELECT c.relrowsecurity FROM pg_class c WHERE c.oid='public.encuesta_titulados'::regclass)
       OR NOT (SELECT c.relrowsecurity FROM pg_class c WHERE c.oid='public.encuesta_empleadores'::regclass) THEN
        RAISE EXCEPTION 'Las tablas de respuestas permiten acceso anónimo directo o no tienen RLS habilitado.';
    END IF;
    IF to_regclass('public.control_limite_ip_web') IS NULL OR to_regclass('public.control_limite_envio_web') IS NULL THEN
        RAISE EXCEPTION 'Faltan lÃ­mites de frecuencia a nivel de infraestructura de datos.';
    END IF;
    IF (SELECT count(*) FROM public.configuracion_recoleccion_web WHERE singleton IS TRUE)=1 THEN
        UPDATE public.configuracion_recoleccion_web
           SET gateway_token_hash=p_gateway_hash, habilitada=TRUE, updated_at=now()
         WHERE singleton IS TRUE AND habilitada=FALSE;
        GET DIAGNOSTICS enabled_count=ROW_COUNT;
        IF enabled_count <> 1 THEN RAISE EXCEPTION 'No se pudo habilitar exactamente una configuraciÃ³n.'; END IF;
    END IF;
END $$;
COMMIT;

SELECT singleton, habilitada, updated_at,
       (gateway_token_hash IS NOT NULL) AS gateway_configurado
FROM public.configuracion_recoleccion_web WHERE singleton IS TRUE;
