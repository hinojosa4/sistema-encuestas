import 'server-only';
import type { PoblacionEncuesta, OrigenLevantamiento, EstadoLevantamiento, DefinicionInstrumento, Levantamiento } from './tipos';
import { requireAdministrator } from '../auth/server';
import { instrumentoDesdeDiccionario } from './instrumentos';

export type EstudioInput = { nombre: string; descripcion?: string; gestion?: number | null };
export type LevantamientoInput = { estudioId: string; nombre: string; descripcion?: string; gestion?: number | null; poblacion: PoblacionEncuesta; origen: OrigenLevantamiento; instrumentoVersionId: string; fechaApertura?: string | null; fechaCierre?: string | null };

const cleanName = (value: string, label: string) => {
    const result = value.trim();
    if (!result || result.length > 160) throw new Error(`${label} debe contener entre 1 y 160 caracteres.`);
    return result;
};
const mapLifting = (row: Record<string, unknown>): Levantamiento => ({
    id: String(row.id), estudioId: String(row.estudio_id), nombre: String(row.nombre), descripcion: row.descripcion == null ? null : String(row.descripcion),
    gestion: typeof row.gestion === 'number' ? row.gestion : null, poblacion: row.poblacion as PoblacionEncuesta,
    origen: row.origen as OrigenLevantamiento, estado: row.estado as EstadoLevantamiento,
    codigoPublico: row.codigo_publico == null ? null : String(row.codigo_publico), instrumentoVersionId: String(row.instrumento_version_id),
    fechaApertura: row.fecha_apertura == null ? null : String(row.fecha_apertura), fechaCierre: row.fecha_cierre == null ? null : String(row.fecha_cierre),
    createdAt: String(row.created_at),
});

export async function crearEstudio(input: EstudioInput) {
    const { client } = await requireAdministrator('/administracion');
    const nombre = cleanName(input.nombre, 'El nombre del estudio');
    const { data, error } = await client.rpc('crear_estudio_encuesta', {
        p_nombre: nombre, p_descripcion: input.descripcion?.trim() || null, p_gestion: input.gestion ?? null,
    });
    if (error) throw new Error('No se pudo crear el estudio de encuestas.');
    return data as { id: string; nombre: string };
}

export async function crearVersionInstrumento(input: { poblacion: PoblacionEncuesta; nombre: string; consentimientoVersion: string; instrumentoId?: string; definicion?: DefinicionInstrumento }) {
    const { client } = await requireAdministrator('/administracion');
    const nombre = cleanName(input.nombre, 'El nombre del instrumento');
    const definition = input.definicion ?? instrumentoDesdeDiccionario(input.poblacion, input.consentimientoVersion);
    if (definition.poblacion !== input.poblacion || definition.consentimientoVersion !== input.consentimientoVersion) throw new Error('La definición debe corresponder a la población y al consentimiento declarados.');
    const { data, error } = await client.rpc('crear_version_instrumento_borrador', {
        p_poblacion: input.poblacion, p_nombre: nombre, p_definicion: definition,
        p_consentimiento_version: input.consentimientoVersion, p_instrumento_id: input.instrumentoId ?? null,
    });
    if (error) throw new Error('No se pudo crear la versión borrador del instrumento.');
    return data as { instrumento_id: string; version_id: string; numero_version: number; estado: 'borrador' };
}

export async function publicarVersionInstrumento(versionId: string) {
    const { client } = await requireAdministrator('/administracion');
    const { data, error } = await client.rpc('publicar_version_instrumento', { p_version_id: versionId });
    if (error) throw new Error('No se pudo publicar la versión del instrumento.');
    return data;
}

export async function crearLevantamiento(input: LevantamientoInput): Promise<Levantamiento> {
    const { client } = await requireAdministrator('/administracion');
    const nombre = cleanName(input.nombre, 'El nombre del levantamiento');
    const { data, error } = await client.rpc('crear_levantamiento_encuesta', {
        p_estudio_id: input.estudioId, p_instrumento_version_id: input.instrumentoVersionId,
        p_nombre: nombre, p_descripcion: input.descripcion?.trim() || null, p_gestion: input.gestion ?? null,
        p_origen: input.origen, p_fecha_apertura: input.fechaApertura ?? null, p_fecha_cierre: input.fechaCierre ?? null,
    });
    if (error) throw new Error('No se pudo crear el levantamiento en borrador.');
    return mapLifting(data as Record<string, unknown>);
}

export async function cambiarEstadoLevantamiento(id: string, estado: Exclude<EstadoLevantamiento, 'borrador'>) {
    const { client } = await requireAdministrator('/administracion');
    const { data, error } = await client.rpc('cambiar_estado_levantamiento', { p_levantamiento_id: id, p_estado: estado });
    if (error) throw new Error('No se pudo cambiar el estado del levantamiento.');
    return mapLifting(data as Record<string, unknown>);
}

export async function listarLevantamientos(): Promise<Levantamiento[]> {
    const { client } = await requireAdministrator('/administracion');
    const { data, error } = await client.from('levantamientos_encuesta').select('*').order('created_at', { ascending: false });
    if (error) throw new Error('No se pudieron consultar los levantamientos.');
    return ((data ?? []) as Record<string, unknown>[]).map(mapLifting);
}

export async function cantidadRespuestas(levantamiento: Levantamiento) {
    const { client } = await requireAdministrator('/administracion');
    const table = levantamiento.poblacion;
    const { count, error } = await client.from(table).select('id', { count: 'exact', head: true }).eq('levantamiento_id', levantamiento.id);
    if (error) throw new Error('No se pudo consultar el total de respuestas del levantamiento.');
    return count ?? 0;
}
