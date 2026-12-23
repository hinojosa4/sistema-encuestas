import { normalizarTexto } from './dataMappers';
import type { Row } from './importPipeline';

export const THEMATIC_VERSION = 'employer-themes-2026-12-19.1';
export type ThemeField = 'areas_emergentes_importantes' | 'herramientas_tecnologicas_demandadas';
type ThemeRule = { id: string; nombre: string; patron: RegExp };

// Taxonomía armonizada con las tablas 9 y 10 de la Actividad III.
const common: ThemeRule[] = [
    { id: 'ia', nombre: 'Inteligencia artificial', patron: /\b(ia|ai|inteligencia artificial|inteligente artificial|machine learning|maching learning|aprendizaje automatico|deep learning|mlops|modelos generativos|ia generativa|agentes inteligentes|agentes de ia|generacion de prompts|prompts?|claude|opencode|antigravity|copilot|codex|cursor)\b/ },
    { id: 'seguridad', nombre: 'Seguridad y redes', patron: /\b(ciberseguridad|ciber seguridad|cybersecurity|seguridad informatica|seguridad de sistemas|seguridad de redes|seguridad|redes|networking|telecomunicaciones|pentesting|informatica forense|informatica forence|proteccion de datos)\b/ },
    { id: 'desarrollo', nombre: 'Desarrollo y programación', patron: /\b(desarrollo|programacion|programacion movil|desarrollo web|desarrollo movil|desarrollo de aplicaciones|software|ingenieria de software|arquitectura de software|lenguajes? de programacion|python|phyton|java(script)?|typescript|c\+\+|c#|rust|kotlin|flutter|react|angular|spring|next|backend|frontend|apis?|microservicios|frameworks?|entornos de desarrollo|herramientas web|herramientas de (diseno|diseño) de programas|diseno de programas|git|github|git hub|control de versiones|postman|qodo|cursor|opencode|claude code|antigravity|qa|testing|pruebas|automatizacion de pruebas|bpm)\b/ },
    { id: 'datos', nombre: 'Datos y analítica', patron: /\b(datos|data|analisis de datos|analitica|ciencia de datos|big data|data warehouse|business intelligence|power bi|tableau|sql|bases? de datos|base de datos|postgresql|mysql|oracle|sql server|pandas|numpy|pinecone|bi)\b/ },
    { id: 'gestion', nombre: 'Gestión y habilidades blandas', patron: /\b(gestion|administrativ[oa]s?|ventas|vision de negocio|transformacion digital|innovacion|emprendimiento|product owner|scrum|agil|jira|trello|kanban|proyectos?|habilidades blandas|comunicacion|oratoria|trabajo en grupo|trabajo en equipo|eficiencia|productividad|prompts? buenos|criterio tecnico|adaptacion|adaptarse|mercado|responsabilidad|liderazgo|negocio)\b/ },
    { id: 'nube', nombre: 'Nube y DevOps', patron: /\b(cloud|nube|aws|amazon web services|azure|microsoft azure|gcp|google cloud|devops|devsecops|docker|dockers|contenedores|kubernetes|terraform|ci\s*cd|serverless|vercel|supabase|infraestructura hibrida)\b/ },
    { id: 'infraestructura', nombre: 'Infraestructura y tecnologías emergentes', patron: /\b(infraestructura|servidores|linux|hardware|iot|internet de las cosas|robotica|automatizacion|industria 4\s*0|digital twins?|blockchain|edge computing|interoperabilidad|hl7|fhir|mcp|bim|biometrico|equipos biometricos|mantenimiento industrial|vision artificial|tecnologias emergentes)\b/ },
];

export const emergingRules = common.map(r => ({ ...r, patron: r.patron }));
export const toolRules = common;
export type ThemeOverride = { etiquetas: string[]; nota: string; revisado_por?: string; revisado_utc?: string; original: string; invalida?: boolean; motivo_invalida?: string };

export function originalTheme(row: Row, field: ThemeField) {
    return String((row.respuestas_originales as Row | undefined)?.[field] ?? row[field] ?? '');
}
export const originalEmerging = (row: Row) => originalTheme(row, 'areas_emergentes_importantes');
const overrideFor = (row: Row, field: ThemeField) => (field === 'areas_emergentes_importantes' ? row.clasificacion_areas : row.clasificacion_herramientas) as ThemeOverride | undefined;

export function classifyTheme(original: string, override?: ThemeOverride | null) {
    const hasResponse = !!original.trim(), text = normalizarTexto(original), labels: string[] = [];
    const invalidReason = hasResponse && /^(ll|h|g|n\s*a|na|no aplica|respuesta invalida)$/.test(text) ? `Respuesta sin contenido interpretable: «${original.trim()}»` : '';
    const noResponse = !hasResponse;
    const clauses = original.split(/[;,\n!?]|(?<!\d)[.](?!\d)/).map(normalizarTexto);
    for (const rule of common) {
        const matched = clauses.some(clause => {
            const found = rule.patron.exec(clause);
            if (!found) return false;
            const before = clause.slice(0, found.index);
            return !(/\b(no|sin|nunca)\b(?:\s+\w+){0,3}\s*$/.test(before) && !/\bno solo\b/.test(before));
        });
        if (matched) labels.push(rule.id);
    }
    const legacyCategoryMap: Record<string,string> = { software:'desarrollo', automatizacion:'infraestructura', blockchain:'infraestructura', interoperabilidad:'infraestructura', transversales:'gestion', general:'gestion' };
    const validManual = override?.original === original && Array.isArray(override.etiquetas) && override.etiquetas.every(id => typeof id === 'string' && /^[a-z0-9_-]{1,80}$/.test(id));
    const manual = validManual;
    const selected = override?.original === original && override.invalida ? [] : manual ? [...new Set(override!.etiquetas.map(id=>legacyCategoryMap[id] ?? id))] : [...new Set(labels)];
    const invalid = override?.original === original && override.invalida ? true : !!invalidReason;
    const noMatch = hasResponse && !invalid && selected.length === 0;
    return {
        original, etiquetas: selected,
        metodo: manual || (override?.original === original && override.invalida) ? 'manual' : 'automatico',
        estado: noResponse ? 'sin_respuesta' : invalid ? 'invalida' : manual ? 'clasificada_manualmente' : selected.length ? 'clasificada_automaticamente' : 'sin_coincidencia_tematica',
        estadoRevision: manual ? 'revisada' : noResponse ? 'sin_respuesta' : (invalid || noMatch) ? 'pendiente_revision' : 'sin_revision_pendiente',
        motivoInvalida: override?.original === original && override.invalida ? (override.motivo_invalida ?? '') : invalidReason,
        requiereRevision: hasResponse && !manual && (invalid || noMatch),
        nota: override?.original === original ? override.nota : '',
        revisadoUTC: override?.original === original ? override.revisado_utc ?? null : null,
        revisadoPor: override?.original === original ? override.revisado_por ?? null : null,
        valida: hasResponse && !invalid,
    };
}
// Compatibilidad para consumidores antiguos del módulo; los agregados nuevos usan el catálogo de la Actividad III.
export function classifyEmerging(original: string, override?: ThemeOverride | null) {
    const result = classifyTheme(original, override);
    const text = normalizarTexto(original);
    const legacy = result.etiquetas.filter(id => !(id === 'infraestructura' && /\b(blockchain|cadena de bloques|iot|internet de las cosas|automatizacion)\b/.test(text)));
    if (/\b(blockchain|cadena de bloques)\b/.test(text)) legacy.push('blockchain');
    if (/\b(iot|internet de las cosas|automatizacion)\b/.test(text)) legacy.push('automatizacion');
    return { ...result, etiquetas: [...new Set(legacy)], requiereRevision: result.requiereRevision || /\b(no|sin|nunca)\b/.test(text) };
}

export function summarizeThemesForField(rows: Row[], field: ThemeField, customCategories: { id: string; nombre: string }[] = []) {
    const respuestas = rows.map((row, i) => ({ referencia: String(row.id ?? `fila-${row.fila_origen ?? i + 2}`), fila: row.fila_origen ?? i + 2,
        archivo: String(row.archivo_nombre ?? ''), archivoSha256: String(row.archivo_sha256 ?? ''), hoja: String(row.hoja_origen ?? ''),
        ...classifyTheme(originalTheme(row, field), overrideFor(row, field)) }));
    const validas = respuestas.filter(r => r.valida).length;
    const sinRespuesta = respuestas.filter(r => r.estado === 'sin_respuesta').length;
    const invalidas = respuestas.filter(r => r.estado === 'invalida').length;
    const sinCoincidencia = respuestas.filter(r => r.estado === 'sin_coincidencia_tematica').length;
    const categorias = common.map(rule => {
        const cantidad = respuestas.filter(r => r.etiquetas.includes(rule.id)).length;
        const porcentaje = validas ? Number((cantidad / validas * 100).toFixed(2)) : 0;
        return { id: rule.id, nombre: rule.nombre, cantidad, porcentaje, porcentajeTotal: porcentaje, porcentajeClasificables: porcentaje, base_valida: validas };
    });
    for (const rule of customCategories) {
        const cantidad = respuestas.filter(r => r.etiquetas.includes(rule.id)).length;
        const porcentaje = validas ? Number((cantidad / validas * 100).toFixed(2)) : 0;
        categorias.push({ id: rule.id, nombre: rule.nombre, cantidad, porcentaje, porcentajeTotal: porcentaje, porcentajeClasificables: porcentaje, base_valida: validas });
    }
    const pctSinCoincidencia = validas ? Number((sinCoincidencia / validas * 100).toFixed(2)) : 0;
    categorias.push({ id: 'sin_coincidencia', nombre: 'Sin coincidencia temática', cantidad: sinCoincidencia, porcentaje: pctSinCoincidencia, porcentajeTotal: pctSinCoincidencia, porcentajeClasificables: pctSinCoincidencia, base_valida: validas });
    const ranked = categorias.filter(c => c.id !== 'sin_coincidencia' && c.cantidad > 0).sort((a,b)=>b.cantidad-a.cantidad);
    const pctLabel = (value:number) => value.toLocaleString('es-BO',{minimumFractionDigits:2,maximumFractionDigits:2});
    const interpretation = !validas ? 'No hay respuestas válidas para interpretar esta pregunta.' : ranked.length
        ? `De ${validas} respuestas válidas, el tema más mencionado es ${ranked[0].nombre} (${ranked[0].cantidad}; ${pctLabel(ranked[0].porcentaje)} %).${ranked[1] ? ` Le sigue ${ranked[1].nombre} (${ranked[1].cantidad}; ${pctLabel(ranked[1].porcentaje)} %).` : ''} Las respuestas se codifican como multietiqueta; una persona puede aportar a varias categorías.`
        : `De ${validas} respuestas válidas, ninguna obtuvo coincidencia temática; ${sinCoincidencia} quedan pendientes de revisión.`;
    return { total: rows.length, validas, respondieron: respuestas.filter(r => r.estado !== 'sin_respuesta').length, invalidas, sinRespuesta,
        sinCoincidencia, clasificables: respuestas.filter(r => r.etiquetas.length).length, conCoincidencia: respuestas.filter(r => r.etiquetas.length).length, respuestasValidas: validas,
        sinClasificar: sinCoincidencia + invalidas, noSabe: 0, noInterpretable: invalidas,
        requierenRevision: respuestas.filter(r => r.requiereRevision).length, respuestas, categorias, version: THEMATIC_VERSION,
        totalSelecciones: categorias.filter(c=>c.id!=='sin_coincidencia').reduce((sum, c) => sum + c.cantidad, 0), campo: field, interpretacion: interpretation };
}
export function summarizeEmerging(rows: Row[]) { return summarizeThemesForField(rows, 'areas_emergentes_importantes'); }
