-- Solo lectura: devuelve códigos de levantamientos web activos y la versión publicada.
SELECT l.poblacion, l.nombre, l.codigo_publico, l.estado,
       v.numero_version, v.consentimiento_version,
       jsonb_array_length(v.definicion->'preguntas') AS cantidad_preguntas
FROM public.levantamientos_encuesta AS l
JOIN public.instrumentos_encuesta_versiones AS v ON v.id = l.instrumento_version_id
JOIN public.instrumentos_encuesta AS i ON i.id = v.instrumento_id AND i.poblacion = l.poblacion
WHERE l.origen = 'formulario_web'
  AND l.estado = 'activo'
  AND v.estado = 'publicada'
  AND ((l.poblacion = 'encuesta_titulados' AND jsonb_array_length(v.definicion->'preguntas') = 48)
    OR (l.poblacion = 'encuesta_empleadores' AND jsonb_array_length(v.definicion->'preguntas') = 29))
ORDER BY l.poblacion, v.numero_version DESC;
