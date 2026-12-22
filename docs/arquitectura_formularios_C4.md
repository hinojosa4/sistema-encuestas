# Arquitectura de formularios y levantamientos C4

## Alcance de la etapa 2.1

Esta etapa incorpora el modelo de datos, servicios de servidor, validación y endpoint de la API para futuras encuestas web. No implementa pantallas/formularios ni modifica el dashboard. La migración es aditiva: no elimina ni transforma las respuestas existentes. Fue validada únicamente en PGlite local; no se ejecutó contra Supabase.

## Modelo lógico

- `estudios_encuesta`: agrupa levantamientos y conserva nombre, gestión y autoría.
- `instrumentos_encuesta` y `instrumentos_encuesta_versiones`: identifican la población y guardan una instantánea JSONB del diccionario, opciones, rutas y versión de consentimiento. Una versión publicada queda inmutable; los cambios posteriores requieren una versión nueva.
- `levantamientos_encuesta`: instancia de un estudio e instrumento versionado, de una sola población y origen (`excel_importado` o `formulario_web`), con borrador/activo/cerrado/archivado, fechas y código público aleatorio para formularios web.
- Las tablas de respuestas actuales conservan sus IDs y registros. Las columnas nuevas (`levantamiento_id`, `source_kind`, `instrumento_version_id`, `envio_id`, estados de procedencia y validación) comienzan sin asociación histórica; no se infiere una asociación durante la migración.
- `envios_encuesta` guarda la clave idempotente del envío por levantamiento. `consentimientos_encuesta` guarda el consentimiento afirmativo, su versión y la FK de respuesta correspondiente, sin registrar IP ni crear una columna de correo para el formulario web.

## Seguridad y flujo web

Las tablas nuevas tienen RLS, privilegios directos revocados para `anon` y `authenticated`, y lectura/escritura exclusiva para usuarios validados por `public.es_administrador()`. Las RPC administrativas son `SECURITY DEFINER`, fijan `search_path` vacío, verifican administrador y limitan el `EXECUTE` a `authenticated`. La publicación solo acepta borradores cuyo esquema, población, campos y consentimiento coinciden; el trigger bloquea cambios posteriores.

El endpoint `GET /api/encuestas/[codigo]` devuelve solo un levantamiento activo en ventana, su definición publicada y datos públicos mínimos, sin caché. `POST` comprueba forma/tamaño, consentimiento versionado, campos declarados, tipos, opciones y rutas. La RPC vuelve a comprobar estado, fechas, consentimiento y definición en la base de datos; inserta respuesta, procedencia, envío idempotente y consentimiento en una misma transacción. El mismo `submissionId` y contenido retorna el resultado existente; reutilizarlo con otro contenido se rechaza. No se devuelve al navegador el ID interno de respuesta.

El navegador es un cliente no confiable. Los límites se aplican de nuevo en SQL. Texto libre se limita a 2.000 caracteres por campo y el JSON de entrada a 64 KiB en SQL (96 KiB en el endpoint). No se guardan IP, user-agent ni identificadores directos de contacto. La API pública obtiene únicamente la versión publicada del código aleatorio.

## Importación Excel e histórico

`savePreparedRows` admite un contexto explícito de levantamiento e instrumento. Cuando se usa, marca la fuente Excel, versiona y separa la clave de deduplicación por levantamiento; la ruta de importación anterior sigue disponible sin dicho contexto durante la transición.

La migración no asigna los registros históricos a un levantamiento. `asociar_respuestas_historicas` permite una asociación administrativa explícita por población, versión, lista concreta de IDs y cantidad esperada; requiere que todos los registros sigan pendientes y revierte la operación completa si el número actualizado no coincide. Esta función no valida retroactivamente la respuesta ni crea consentimientos no documentados.

## Aplicación y reversión

1. Confirmar copia de seguridad y revisar el SQL en una instancia local/staging.
2. Confirmar que existen `encuesta_titulados`, `encuesta_empleadores` y `public.es_administrador()` (esquemas vigentes y configuración administrativa existentes).
3. Aplicar `supabase/migrations/20261222000100_levantamientos_encuestas.sql` en el entorno objetivo, solo con aprobación operativa separada.
4. Confirmar tablas, RLS, permisos de funciones y que filas preexistentes siguen con `levantamiento_id` nulo y estado de procedencia pendiente.
5. Registrar estudio, instrumento y versión borrador; revisar y publicar; crear levantamientos en borrador. Activar solo tras las verificaciones operativas.
6. Para importar archivos, asociar explícitamente el contexto. Para datos previos, revisar primero IDs y lista esperada antes de llamar a la RPC de asociación.

`supabase/migrations/rollback/20261222000100_levantamientos_encuestas.sql` es deliberadamente conservadora: se niega a revertir si hay levantamientos o respuestas enlazadas. No debe ejecutarse como rollback automático ni ante datos ya recolectados; requiere un plan de preservación y revisión en staging. La reversión no forma parte de la validación de esta etapa.

## Código de aplicación

- `lib/encuestas/instrumentos.ts`: snapshot inicial a partir del diccionario y escalas existentes; excluye campos de contacto identificados como privados.
- `lib/encuestas/validaciones.ts` y `consentimiento.ts`: validaciones puras compartibles.
- `lib/encuestas/levantamientos.ts`: operaciones administrativas protegidas por `requireAdministrator`.
- `lib/encuestas/respuestas.ts`: DTO público y validación adicional antes de RPC.
- `lib/encuestas/repositorio.ts`: lectura administrativa por levantamiento, población, origen y versión compatible; normaliza mediante el pipeline estadístico vigente.
- `app/api/encuestas/[codigo]/route.ts`: entrada HTTP pública sin UI.

## Pendiente para las etapas posteriores

No se han diseñado pantallas, guardado de borradores de navegador, límites/rate limiting distribuido, CAPTCHA, política de retención, consentimiento institucional final ni procedimiento de publicación. El código del enlace actúa como credencial portadora: antes de difusión pública se debe acordar mitigación contra automatización/abuso y definir observabilidad que no exponga datos personales. También debe revisarse el contenido final del consentimiento y el diccionario de datos con responsables académicos. No incorporar Excel oficiales ni sus datos personales al repositorio.
