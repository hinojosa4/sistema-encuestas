export type PoblacionEncuesta = 'encuesta_titulados' | 'encuesta_empleadores';
export type OrigenLevantamiento = 'excel_importado' | 'formulario_web';
export type EstadoLevantamiento = 'borrador' | 'activo' | 'cerrado' | 'archivado';
export type TipoPregunta = 'texto' | 'numero' | 'opcion' | 'opciones';
export type EstadoDatoEncuesta = 'no_recopilada_en_version' | 'no_aplica' | 'sin_respuesta' | 'respuesta_valida';
export type DatoEncuesta<T = unknown> = { estado: EstadoDatoEncuesta; valor?: T; versionInstrumento?: string };

export type ReglaVisibilidad = { campo: string; es: string | number | boolean };
export type OpcionInstrumento = { valor: string; etiqueta: string; codigoOrdinal?: number; codigo?: string; excluyente?: boolean };
export type PreguntaInstrumento = {
    campo: string;
    etiqueta: string;
    preguntaOriginal: string;
    tipo: TipoPregunta;
    nivel: 'nominal' | 'ordinal' | 'cuantitativo';
    obligatoria: boolean;
    opciones: OpcionInstrumento[];
    visibleCuando?: ReglaVisibilidad;
    unidad?: string;
    maxCaracteres?: number;
    validacion?: { entero?: boolean; minimo?: number; unidad?: string };
    origen?: 'original_docente' | 'ampliacion_c4';
    aprobacionAcademica?: 'verificada' | 'pendiente';
};
export type DefinicionInstrumento = {
    poblacion: PoblacionEncuesta;
    versionEsquema: 1;
    preguntas: PreguntaInstrumento[];
    consentimientoVersion: string;
};

export type InstrumentoPublico = {
    codigoPublico: string;
    levantamientoId: string;
    nombre: string;
    poblacion: PoblacionEncuesta;
    fechaCierre: string | null;
    instrumentoVersionId: string;
    numeroVersion: number;
    consentimientoVersion: string;
    definicion: DefinicionInstrumento;
    demo?: boolean;
};

export type Levantamiento = {
    id: string;
    estudioId: string;
    nombre: string;
    descripcion: string | null;
    gestion: number | null;
    poblacion: PoblacionEncuesta;
    origen: OrigenLevantamiento;
    estado: EstadoLevantamiento;
    codigoPublico: string | null;
    instrumentoVersionId: string;
    fechaApertura: string | null;
    fechaCierre: string | null;
    createdAt: string;
};

export type ConsentimientoEnvio = {
    aceptado: boolean;
    version: string;
};

export type EnvioWeb = {
    codigoPublico: string;
    submissionId: string;
    consentimiento: ConsentimientoEnvio;
    respuestas: Record<string, unknown>;
};

export type ContextoImportacionLevantamiento = {
    levantamientoId: string;
    instrumentoVersionId: string;
};
