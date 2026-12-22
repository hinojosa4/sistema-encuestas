export type PoblacionEncuesta = 'encuesta_titulados' | 'encuesta_empleadores';
export type OrigenLevantamiento = 'excel_importado' | 'formulario_web';
export type EstadoLevantamiento = 'borrador' | 'activo' | 'cerrado' | 'archivado';
export type TipoPregunta = 'texto' | 'numero' | 'opcion' | 'opciones';

export type ReglaVisibilidad = { campo: string; es: string | number | boolean };
export type OpcionInstrumento = { valor: string; etiqueta: string; codigoOrdinal?: number };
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
