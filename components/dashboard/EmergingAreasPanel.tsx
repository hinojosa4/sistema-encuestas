'use client';
import { useEffect, useMemo, useState } from 'react';
import { supabase } from '@/lib/supabaseClient';
import { emergingRules, originalTheme, summarizeThemesForField, type ThemeField } from '@/lib/emergingAreas';
import type { Row } from '@/lib/importPipeline';
import { databaseMessage } from '@/lib/surveyRepository';

export function EmergingAreasPanel({ rows, onChange }: { rows: Row[]; onChange: (rows: Row[]) => void }) {
    const [field, setField] = useState<ThemeField>('areas_emergentes_importantes');
    const [customCategories, setCustomCategories] = useState<{id:string;nombre:string;campo:ThemeField}[]>([]), [newCategory, setNewCategory] = useState('');
    useEffect(() => { let active=true; void supabase.from('categorias_temas_empleadores').select('id,nombre,campo').eq('campo',field).then(({data,error}) => { if (active && !error) setCustomCategories((data ?? []) as typeof customCategories); }); return () => { active=false; }; }, [field]);
    const summary = useMemo(() => summarizeThemesForField(rows, field, customCategories.filter(c=>c.campo===field)), [rows, field, customCategories]);
    const [selected, setSelected] = useState(''), [query, setQuery] = useState(''), [status, setStatus] = useState('todos');
    const [labels, setLabels] = useState<string[]>([]), [note, setNote] = useState(''), [invalid, setInvalid] = useState(false), [reason, setReason] = useState('');
    const [message, setMessage] = useState(''), [saving, setSaving] = useState(false);
    const rules=[...emergingRules,...customCategories.filter(c=>c.campo===field).map(c=>({id:c.id,nombre:c.nombre}))];
    const chosen = summary.respuestas.find(r => r.referencia === selected);
    const filtered = summary.respuestas.filter(r => (status === 'todos' || (status === 'pendiente_revision' ? r.estadoRevision === status : r.estado === status)) && (!query || `${r.original} ${r.fila}`.toLowerCase().includes(query.toLowerCase())));
    function switchField(value: ThemeField) { setField(value); setSelected(''); setLabels([]); setNote(''); setInvalid(false); setReason(''); }
    async function save() {
        const row = rows.find(r => String(r.id) === selected);
        if (!row || saving || !note.trim() || (invalid && !reason.trim())) return;
        setSaving(true); setMessage('');
        try {
            const { data, error } = await supabase.rpc('revisar_temas_empleador', {
                p_id: row.id, p_campo: field, p_original: originalTheme(row, field), p_etiquetas: invalid ? [] : labels,
                p_nota: note.trim(), p_invalida: invalid, p_motivo_invalida: invalid ? reason.trim() : null,
            });
            if (error) throw error;
            const property = field === 'areas_emergentes_importantes' ? 'clasificacion_areas' : 'clasificacion_herramientas';
            onChange(rows.map(r => r.id === row.id ? { ...r, [property]: data } : r));
            setMessage('Revisión guardada. Se registró el usuario, fecha, motivo y clasificación en el historial persistente.');
        } catch (error) { setMessage(databaseMessage(error)); }
        finally { setSaving(false); }
    }
    async function restoreAutomatic() {
        const row = rows.find(r => String(r.id) === selected);
        if (!row || saving || !note.trim() || !chosen?.revisadoUTC) return;
        setSaving(true); setMessage('');
        try {
            const { error } = await supabase.rpc('restaurar_tema_automatico_empleador', {
                p_id: row.id, p_campo: field, p_original: originalTheme(row, field), p_nota: note.trim(),
            });
            if (error) throw error;
            const property = field === 'areas_emergentes_importantes' ? 'clasificacion_areas' : 'clasificacion_herramientas';
            onChange(rows.map(r => r.id === row.id ? { ...r, [property]: null } : r));
            setLabels([]); setInvalid(false); setReason('');
            setMessage('Se restauró la clasificación automática. La respuesta original se conservó y el cambio quedó en el historial.');
        } catch (error) { setMessage(databaseMessage(error)); }
        finally { setSaving(false); }
    }
    async function addCategory() {
        const name=newCategory.trim(); if (!name || saving) return;
        const slug=name.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'_').replace(/^_|_$/g,'').slice(0,60);
        setSaving(true); setMessage('');
        try { const {data,error}=await supabase.rpc('agregar_categoria_tema_empleador',{p_campo:field,p_id:`custom_${slug}`,p_nombre:name}); if(error) throw error; setCustomCategories(prev=>[...prev,{id:data.id,nombre:data.nombre,campo:field}]); setNewCategory(''); setMessage('Categoría añadida al catálogo persistente.'); }
        catch(error){setMessage(databaseMessage(error));} finally{setSaving(false);}
    }
    return <article className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <h3 className="text-xl font-semibold text-slate-900">Clasificación temática de respuestas abiertas</h3>
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Pregunta abierta">
            <button type="button" onClick={() => switchField('areas_emergentes_importantes')} className={`rounded px-3 py-2 text-sm ${field === 'areas_emergentes_importantes' ? 'bg-umss-azul text-white' : 'border'}`}>Áreas emergentes (L)</button>
            <button type="button" onClick={() => switchField('herramientas_tecnologicas_demandadas')} className={`rounded px-3 py-2 text-sm ${field === 'herramientas_tecnologicas_demandadas' ? 'bg-umss-azul text-white' : 'border'}`}>Herramientas solicitadas (M)</button>
        </div>
        <p className="text-sm text-slate-600">Respuestas múltiples; se normalizan abreviaturas y variantes, y cada categoría se cuenta una vez por empleador. Denominador: {summary.validas} respuestas válidas. Las respuestas originales sin coincidencia permanecen en la base para revisión.</p>
        <p className="text-sm">Empleadores: {summary.total} · Con contenido: {summary.respondieron} · Válidas: {summary.validas} · Inválidas: {summary.invalidas} · Sin respuesta: {summary.sinRespuesta} · Sin coincidencia temática: {summary.sinCoincidencia}.</p>
        <div className="overflow-x-auto"><table className="w-full text-sm"><caption className="text-left text-xs text-slate-500">Frecuencias y porcentajes sobre {summary.validas} respuestas válidas. Versión {summary.version}.</caption><thead><tr><th className="p-2 text-left">Categoría</th><th>Frecuencia</th><th>Porcentaje</th></tr></thead><tbody>{summary.categorias.map(c => <tr key={c.id} className="border-t"><th className="p-2 text-left font-normal">{c.nombre}</th><td className="p-2 text-center">{c.cantidad}</td><td className="p-2 text-center">{c.porcentaje.toLocaleString('es-BO',{minimumFractionDigits:2,maximumFractionDigits:2})}%</td></tr>)}</tbody></table></div>
        <details className="border-t border-slate-200 pt-4"><summary className="cursor-pointer font-medium">Revisión manual de respuestas · administración</summary>
            <p className="mt-3 text-xs text-slate-600">Disponible solo para usuarios autorizados por la base de datos. Las revisiones reemplazan las etiquetas automáticas para esa respuesta y no se sobrescriben en una reclasificación.</p>
            <div className="mt-3 grid gap-2 sm:grid-cols-2"><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Buscar respuesta" className="rounded border p-2 text-sm"/><select value={status} onChange={e => setStatus(e.target.value)} className="rounded border p-2 text-sm"><option value="todos">Todos los estados</option>{['clasificada_automaticamente','clasificada_manualmente','pendiente_revision','sin_coincidencia_tematica','invalida','sin_respuesta'].map(s => <option key={s} value={s}>{s.replaceAll('_',' ')}</option>)}</select></div>
            <label className="mt-3 block text-sm">Respuesta<select className="mt-1 w-full rounded border p-2" value={selected} onChange={e => { const r = summary.respuestas.find(r => r.referencia === e.target.value); setSelected(e.target.value); setLabels(r?.etiquetas ?? []); setNote(r?.nota ?? ''); setInvalid(r?.estado === 'invalida'); setReason(r?.motivoInvalida ?? ''); }}><option value="">Selecciona una respuesta</option>{filtered.map((r,index) => <option key={r.referencia} value={r.referencia}>Respuesta {index + 1} · {r.estado}{r.revisadoUTC ? ' · revisada' : ''}</option>)}</select></label>
            {chosen && <div className="mt-4 space-y-4"><p className="whitespace-pre-wrap rounded bg-slate-50 p-3 text-sm">{chosen.original || '(Sin respuesta)'}</p><p className="text-xs text-slate-500">Etiquetas automáticas/actuales: {chosen.etiquetas.map(id => rules.find(r => r.id === id)?.nombre ?? id).join(', ') || 'Ninguna'}{chosen.revisadoUTC ? ` · Revisión: ${chosen.revisadoUTC}` : ''}</p>
                <div className="flex gap-2"><input value={newCategory} onChange={e=>setNewCategory(e.target.value)} maxLength={100} placeholder="Nueva categoría del catálogo" className="min-w-0 flex-1 rounded border p-2 text-sm"/><button type="button" disabled={saving||newCategory.trim().length<2} onClick={()=>void addCategory()} className="rounded border px-3 text-sm disabled:opacity-50">Agregar</button></div>
                <fieldset className="grid gap-2 text-sm sm:grid-cols-2"><legend className="mb-2 font-medium">Asignar categorías (selección múltiple)</legend>{rules.map(rule => <label key={rule.id} className="flex gap-2"><input type="checkbox" checked={labels.includes(rule.id)} onChange={e => setLabels(e.target.checked ? [...labels, rule.id] : labels.filter(id => id !== rule.id))}/>{rule.nombre}</label>)}</fieldset>
                <label className="flex gap-2 text-sm"><input type="checkbox" checked={invalid} onChange={e => setInvalid(e.target.checked)}/>Marcar como inválida</label>{invalid && <label className="block text-sm">Motivo de invalidez<input value={reason} onChange={e => setReason(e.target.value)} maxLength={500} className="mt-1 block w-full rounded border p-2"/></label>}
                <label className="block text-sm">Motivo de revisión<textarea value={note} onChange={e => setNote(e.target.value)} maxLength={1000} className="mt-1 block w-full rounded border p-2"/></label><div className="flex flex-wrap gap-2"><button disabled={saving || !note.trim() || (invalid && !reason.trim()) || !rows.some(r => String(r.id) === selected)} onClick={() => void save()} className="rounded bg-umss-azul px-4 py-2 text-sm text-white disabled:opacity-50">{saving ? 'Guardando…' : 'Guardar revisión'}</button>{chosen?.revisadoUTC && <button type="button" disabled={saving || !note.trim()} onClick={() => void restoreAutomatic()} className="rounded border border-slate-400 px-4 py-2 text-sm text-slate-800 disabled:opacity-50">Restaurar clasificación automática</button>}</div>
            </div>}
        </details>
        <p className="rounded bg-slate-50 p-3 text-sm">{summary.interpretacion}</p>
        {message && <p role="status" className="text-sm">{message}</p>}
    </article>;
}
