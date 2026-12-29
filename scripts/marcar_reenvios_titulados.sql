-- Ejecutar tras habilitar_carga_validada.sql y configurar_acceso_administrador.sql.
-- Instalar esta función NO modifica respuestas. La aplicación la usa al volver a cargar el Excel de
-- titulados: marca los envíos anteriores de una misma persona, que quedan guardados pero fuera de los análisis.
-- Para deshacer las marcas: UPDATE public.encuesta_titulados SET calidad_datos = calidad_datos - 'envio_repetido' WHERE calidad_datos ? 'envio_repetido';
BEGIN;
CREATE OR REPLACE FUNCTION public.marcar_reenvios_titulados(p_ids BIGINT[])
RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' SET lock_timeout = '10s' AS $$
DECLARE marcados INTEGER;
BEGIN
    IF NOT public.es_administrador() THEN RAISE EXCEPTION 'Acceso denegado' USING ERRCODE = '42501'; END IF;
    IF p_ids IS NULL OR cardinality(p_ids) NOT BETWEEN 1 AND 10000 THEN RAISE EXCEPTION 'Lista inválida' USING ERRCODE = '22023'; END IF;
    UPDATE public.encuesta_titulados SET calidad_datos = COALESCE(calidad_datos, '{}'::jsonb) || jsonb_build_object('envio_repetido', jsonb_build_object(
        'estado', 'reenvio_anterior',
        'detalle', 'La misma persona envió después otra respuesta (coinciden correo y teléfono). Se conserva sin usarla en los análisis.',
        'marcado_por', auth.uid(), 'marcado_utc', now()))
    WHERE id = ANY(p_ids);
    GET DIAGNOSTICS marcados = ROW_COUNT;
    RETURN marcados;
END $$;
REVOKE ALL ON FUNCTION public.marcar_reenvios_titulados(BIGINT[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.marcar_reenvios_titulados(BIGINT[]) TO authenticated;
COMMIT;
NOTIFY pgrst, 'reload schema';
