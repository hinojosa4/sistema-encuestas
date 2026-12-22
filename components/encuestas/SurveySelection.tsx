'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Building2, ClipboardList, GraduationCap, QrCode } from 'lucide-react';
import QrDialog from './QrDialog';

const surveys = [
    { code: 'encuesta-titulados', name: 'Encuesta a titulados', Icon: GraduationCap },
    { code: 'encuesta-empleadores', name: 'Encuesta a empleadores', Icon: Building2 },
] as const;

function configuredOrigin() {
    if (typeof window === 'undefined') return '';
    const configured = process.env.NEXT_PUBLIC_SURVEY_BASE_URL?.trim();
    const base = configured || window.location.origin;
    try { return new URL(base).origin; } catch { return window.location.origin; }
}

export default function SurveySelection() {
    const [qrCode, setQrCode] = useState<string | null>(null);
    const [copiedCode, setCopiedCode] = useState<string | null>(null);
    const getHref = (code: string) => `${configuredOrigin()}/encuestas/${code}`;
    const copyLink = async (code: string) => {
        const href = getHref(code);
        if (!href) return;
        try { await navigator.clipboard.writeText(href); setCopiedCode(code); }
        catch { window.prompt('Copie el enlace de la encuesta:', href); }
    };
    const selected = surveys.find(item => item.code === qrCode);
    return <main className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
        <header className="mb-8"><div className="flex items-center gap-3"><span className="grid h-11 w-11 place-items-center rounded-xl bg-blue-50 text-umss-azul"><ClipboardList size={23} aria-hidden="true" /></span><h1 className="text-3xl font-bold text-umss-azul">Encuestas</h1></div><p className="mt-2 text-slate-600">Seleccione el formulario correspondiente.</p></header>
        <div className="grid gap-5 md:grid-cols-2">{surveys.map(({ code, name, Icon }) => <article key={code} className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8"><div className="flex items-center gap-4"><span className="grid h-12 w-12 place-items-center rounded-xl bg-blue-50 text-umss-azul"><Icon size={26} aria-hidden="true" /></span><h2 className="text-xl font-bold text-slate-900">{name}</h2></div><div className="mt-7 flex flex-wrap gap-3"><Link href={`/encuestas/${code}`} className="inline-flex min-h-11 items-center rounded-lg bg-umss-azul px-5 text-sm font-semibold text-white hover:bg-blue-950">Abrir encuesta</Link><button type="button" onClick={() => void copyLink(code)} className="min-h-11 rounded-lg border border-slate-300 px-4 text-sm font-semibold text-slate-800">{copiedCode === code ? 'Enlace copiado' : 'Copiar enlace'}</button><button type="button" onClick={() => setQrCode(code)} className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-slate-300 px-4 text-sm font-semibold text-slate-800"><QrCode size={16} />Ver código QR</button></div></article>)}</div>
        {selected && <QrDialog name={selected.name} href={getHref(selected.code)} onClose={() => setQrCode(null)} />}
    </main>;
}
