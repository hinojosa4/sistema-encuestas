'use client';

import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import Image from 'next/image';
import { Download, Link2, X } from 'lucide-react';

type QrDialogProps = { name: string; href: string; onClose: () => void };

export default function QrDialog({ name, href, onClose }: QrDialogProps) {
    const [image, setImage] = useState('');
    const [copied, setCopied] = useState(false);

    useEffect(() => {
        let active = true;
        void QRCode.toDataURL(href, { errorCorrectionLevel: 'M', margin: 2, width: 320, color: { dark: '#102a56', light: '#ffffff' } })
            .then(value => { if (active) setImage(value); });
        const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
        window.addEventListener('keydown', onKey);
        return () => { active = false; window.removeEventListener('keydown', onKey); };
    }, [href, onClose]);

    const copyLink = async () => {
        try { await navigator.clipboard.writeText(href); setCopied(true); }
        catch {
            const field = document.createElement('textarea');
            field.value = href;
            field.setAttribute('readonly', '');
            field.style.position = 'fixed';
            field.style.opacity = '0';
            document.body.appendChild(field);
            field.select();
            const copied = document.execCommand('copy');
            field.remove();
            setCopied(copied);
        }
    };

    return <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/60 p-4" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
        <section role="dialog" aria-modal="true" aria-labelledby="qr-title" className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl sm:p-6">
            <div className="flex items-center justify-between gap-4"><h2 id="qr-title" className="text-lg font-bold text-umss-azul">{name}</h2><button type="button" aria-label="Cerrar" onClick={onClose} className="grid h-10 w-10 shrink-0 place-items-center rounded-lg hover:bg-slate-100"><X aria-hidden="true" /></button></div>
            <div className="my-4 flex min-h-64 items-center justify-center">{image ? <Image unoptimized src={image} alt={`Código QR para ${name}`} width={256} height={256} /> : <span role="status" className="h-8 w-8 animate-spin rounded-full border-4 border-slate-200 border-t-umss-azul" />}</div>
            <div className="flex flex-col gap-2 sm:flex-row"><button type="button" onClick={copyLink} className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-lg border border-slate-300 px-3 text-sm font-semibold"><Link2 size={16} aria-hidden="true" />{copied ? 'Enlace copiado' : 'Copiar enlace'}</button><a href={image || undefined} download={`${name.toLowerCase().replaceAll(' ', '-')}.png`} aria-disabled={!image} className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-lg bg-umss-azul px-3 text-sm font-semibold text-white aria-disabled:pointer-events-none aria-disabled:opacity-50"><Download size={16} aria-hidden="true" />Descargar QR</a></div>
        </section>
    </div>;
}
