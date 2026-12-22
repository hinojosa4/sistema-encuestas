import { normalizarTexto } from './dataMappers';
import { splitSelections, type Row } from './importPipeline';

export const employerRoleOrder = [
    'Técnico', 'Analista', 'Especialista', 'Apoyo o asistencia tecnológica',
    'Supervisor o coordinador', 'Jefatura o gerencial', 'Consultor tecnológico',
    'Docentes', 'Control de calidad de software',
] as const;

export function normalizeEmployerRole(value: unknown): typeof employerRoleOrder[number] | null {
    const text = normalizarTexto(value);
    if (text.startsWith('tecnico')) return 'Técnico';
    if (text.startsWith('analista')) return 'Analista';
    if (text.startsWith('especialista')) return 'Especialista';
    if (text.startsWith('de apoyo') || text.startsWith('apoyo') || text.startsWith('asistencia tecnologica')) return 'Apoyo o asistencia tecnológica';
    if (text.startsWith('supervisor') || text.startsWith('coordinador')) return 'Supervisor o coordinador';
    if (text.startsWith('jefatura') || text.startsWith('gerencial')) return 'Jefatura o gerencial';
    if (text.startsWith('consultor')) return 'Consultor tecnológico';
    if (text.startsWith('docente')) return 'Docentes';
    if (text.includes('control de calidad') && text.includes('software')) return 'Control de calidad de software';
    return null;
}

export function summarizeEmployerRoles(rows: Row[]) {
    const counts = new Map<string, number>(employerRoleOrder.map(role => [role, 0]));
    let respondieron = 0;
    let seleccionesValidas = 0;
    let noReconocidas = 0;

    for (const row of rows) {
        const original = (row.respuestas_originales as Row | undefined)?.cargos_desempenados ?? row.cargos_desempenados;
        if (String(original ?? '').trim()) respondieron++;
        const uniqueForRespondent = new Set<string>();
        for (const option of splitSelections(original)) {
            const role = normalizeEmployerRole(option);
            if (!role) { noReconocidas++; continue; }
            uniqueForRespondent.add(role);
        }
        for (const role of uniqueForRespondent) {
            counts.set(role, (counts.get(role) ?? 0) + 1);
            seleccionesValidas++;
        }
    }

    const distribucion = [...counts.entries()]
        .map(([nombre, cantidad], ordinal) => ({
            nombre, cantidad, ordinal,
            porcentaje: respondieron ? Number((cantidad / respondieron * 100).toFixed(2)) : 0,
        }))
        .filter(row => row.cantidad > 0)
        .sort((a, b) => b.cantidad - a.cantidad || a.ordinal - b.ordinal)
        .map(row => ({ nombre: row.nombre, cantidad: row.cantidad, porcentaje: row.porcentaje }));
    const top = distribucion[0];
    const interpretacion = top
        ? `Entre ${respondieron} empleadores que respondieron, se registraron ${seleccionesValidas} selecciones válidas. El cargo más mencionado es ${top.nombre.toLowerCase()}, señalado por ${top.cantidad} organizaciones (${top.porcentaje.toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} %).`
        : 'No hay cargos válidos para describir.';
    return {
        totalEmpleadores: rows.length, respondieron, sinRespuesta: rows.length - respondieron,
        seleccionesValidas, noReconocidas, distribucion, interpretacion,
        nota: 'Pregunta de selección múltiple: cada empleador puede indicar varios cargos. Los porcentajes usan como denominador a quienes respondieron y pueden sumar más del 100 %.',
    };
}
