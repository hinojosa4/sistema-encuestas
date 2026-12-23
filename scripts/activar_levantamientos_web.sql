-- PREPARACIÃ“N BLOQUEADA: solo ejecutar despuÃ©s de publicar y validar consentimiento.
-- Usa RPC oficiales, crea un nuevo lifting ligado a cada versiÃ³n aprobada y lo activa.
-- No cambia la compuerta global configuracion_recoleccion_web.habilitada.
BEGIN;
SET LOCAL lock_timeout='10s';
SELECT pg_advisory_xact_lock(hashtextextended('activar_levantamientos_web_umss_v1',0));

DO $$
DECLARE
    admin_user_id UUID := NULL;
    consent_version TEXT := NULL;
    institutional_approval_confirmed BOOLEAN := FALSE;
    runtime_privacy_configured BOOLEAN := FALSE;
    study_id UUID;
    graduate_instrument_id UUID;
    employer_instrument_id UUID;
    graduate_version_id UUID;
    employer_version_id UUID;
    lifting_id UUID;
    result JSONB;
    matches INTEGER;
    lifting_name TEXT;
BEGIN
    IF admin_user_id IS NULL OR consent_version IS NULL OR length(btrim(consent_version))=0
       OR NOT institutional_approval_confirmed OR NOT runtime_privacy_configured THEN
        RAISE EXCEPTION 'Bloqueado: complete admin_user_id/consent_version y confirme aprobaciÃ³n institucional + configuraciÃ³n de privacidad.';
    END IF;
    IF (SELECT count(*) FROM public.configuracion_recoleccion_web WHERE singleton IS TRUE) <> 1
       OR (SELECT habilitada FROM public.configuracion_recoleccion_web WHERE singleton IS TRUE) IS DISTINCT FROM FALSE THEN
        RAISE EXCEPTION 'La compuerta global debe existir y permanecer apagada.';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.administradores_sistema WHERE usuario_id=admin_user_id AND habilitado IS TRUE) THEN
        RAISE EXCEPTION 'La cuenta indicada no es administradora habilitada.';
    END IF;
    PERFORM set_config('request.jwt.claim.sub',admin_user_id::text,true);
    IF NOT public.es_administrador() THEN RAISE EXCEPTION 'La verificaciÃ³n administradora fallÃ³.'; END IF;
    SELECT (array_agg(id))[1] INTO study_id FROM public.estudios_encuesta WHERE nombre LIKE 'Estudio de mercado laboral%';
    SELECT (array_agg(id))[1] INTO graduate_instrument_id FROM public.instrumentos_encuesta WHERE poblacion='encuesta_titulados';
    SELECT (array_agg(id))[1] INTO employer_instrument_id FROM public.instrumentos_encuesta WHERE poblacion='encuesta_empleadores';
    IF study_id IS NULL OR graduate_instrument_id IS NULL OR employer_instrument_id IS NULL THEN
        RAISE EXCEPTION 'No estÃ¡ completo el estudio o alguno de los instrumentos.';
    END IF;
    SELECT count(*),(array_agg(id))[1] INTO matches,graduate_version_id FROM public.instrumentos_encuesta_versiones
     WHERE instrumento_id=graduate_instrument_id AND consentimiento_version=consent_version AND estado='publicada'
       AND jsonb_array_length(definicion->'preguntas')=48;
    IF matches<>1 THEN RAISE EXCEPTION 'Debe existir exactamente una versiÃ³n publicada de titulados (48 preguntas) para el consentimiento aprobado.'; END IF;
    SELECT count(*),(array_agg(id))[1] INTO matches,employer_version_id FROM public.instrumentos_encuesta_versiones
     WHERE instrumento_id=employer_instrument_id AND consentimiento_version=consent_version AND estado='publicada'
       AND jsonb_array_length(definicion->'preguntas')=29;
    IF matches<>1 THEN RAISE EXCEPTION 'Debe existir exactamente una versiÃ³n publicada de empleadores (29 preguntas) para el consentimiento aprobado.'; END IF;

    lifting_name := 'Levantamiento web de titulados â€” '||consent_version;
    SELECT count(*),(array_agg(id))[1] INTO matches,lifting_id FROM public.levantamientos_encuesta
     WHERE estudio_id=study_id AND instrumento_version_id=graduate_version_id AND poblacion='encuesta_titulados'
       AND origen='formulario_web' AND nombre=lifting_name;
    IF matches>1 THEN RAISE EXCEPTION 'Hay levantamientos duplicados de titulados para la versiÃ³n aprobada.'; END IF;
    IF matches=0 THEN
        result := public.crear_levantamiento_encuesta(study_id,graduate_version_id,lifting_name,NULL,NULL,'formulario_web',NULL,NULL);
        lifting_id := (result->>'id')::uuid;
    END IF;
    IF (SELECT estado FROM public.levantamientos_encuesta WHERE id=lifting_id)='borrador' THEN
        PERFORM public.cambiar_estado_levantamiento(lifting_id,'activo');
    ELSIF (SELECT estado FROM public.levantamientos_encuesta WHERE id=lifting_id)<>'activo' THEN
        RAISE EXCEPTION 'El levantamiento de titulados estÃ¡ cerrado/archivado; no se reactiva automÃ¡ticamente.';
    END IF;

    lifting_name := 'Levantamiento web de empleadores â€” '||consent_version;
    SELECT count(*),(array_agg(id))[1] INTO matches,lifting_id FROM public.levantamientos_encuesta
     WHERE estudio_id=study_id AND instrumento_version_id=employer_version_id AND poblacion='encuesta_empleadores'
       AND origen='formulario_web' AND nombre=lifting_name;
    IF matches>1 THEN RAISE EXCEPTION 'Hay levantamientos duplicados de empleadores para la versiÃ³n aprobada.'; END IF;
    IF matches=0 THEN
        result := public.crear_levantamiento_encuesta(study_id,employer_version_id,lifting_name,NULL,NULL,'formulario_web',NULL,NULL);
        lifting_id := (result->>'id')::uuid;
    END IF;
    IF (SELECT estado FROM public.levantamientos_encuesta WHERE id=lifting_id)='borrador' THEN
        PERFORM public.cambiar_estado_levantamiento(lifting_id,'activo');
    ELSIF (SELECT estado FROM public.levantamientos_encuesta WHERE id=lifting_id)<>'activo' THEN
        RAISE EXCEPTION 'El levantamiento de empleadores estÃ¡ cerrado/archivado; no se reactiva automÃ¡ticamente.';
    END IF;
END $$;
COMMIT;

-- Ejecutar despues, en lectura: scripts/consultar_codigos_levantamientos_web.sql.
