import 'server-only';

import { PGlite } from '@electric-sql/pglite';
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { instrumentoDesdeDiccionario } from './instrumentos';
import type { SurveyRpcClient } from './respuestas';

const syntheticAdminId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const controlKey = 'titulados-v1';
const dbDirectory = path.resolve(process.cwd(), '.local-survey-test', 'pgdata');

type LocalControl = { levantamientoId: string; codigoPublico: string; instrumentoVersionId: string; consentimientoVersion: string };
type LocalStore = { db: PGlite; control: LocalControl; client: SurveyRpcClient; locked<T>(operation: () => Promise<T>): Promise<T> };
type LocalGlobals = typeof globalThis & { __c4LocalSurveyStore?: Promise<LocalStore> };

async function applyFile(db: PGlite, filePath: string) {
    await db.exec(await readFile(path.join(/*turbopackIgnore: true*/ process.cwd(), filePath), 'utf8'));
}

async function initialize(): Promise<LocalStore> {
    if (process.env.NODE_ENV !== 'development') throw new Error('El almacenamiento local solo existe en desarrollo.');
    await mkdir(path.dirname(dbDirectory), { recursive: true });
    const db = await new PGlite(dbDirectory);
    let control: LocalControl;
    try {
        await db.exec(`
            DO $$ BEGIN CREATE ROLE anon NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
            DO $$ BEGIN CREATE ROLE authenticated NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
            CREATE SCHEMA IF NOT EXISTS auth;
            CREATE TABLE IF NOT EXISTS auth.users(id UUID PRIMARY KEY,email TEXT UNIQUE,email_confirmed_at TIMESTAMPTZ);
            CREATE OR REPLACE FUNCTION auth.uid() RETURNS UUID LANGUAGE sql STABLE AS $$ SELECT NULLIF(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
            GRANT USAGE ON SCHEMA auth,public TO anon,authenticated;
        `);
        for (const file of [
            'scripts/mejorar_base_datos.sql',
            'scripts/habilitar_carga_validada.sql',
            'scripts/configurar_acceso_administrador.sql',
            'supabase/migrations/20261222000100_levantamientos_encuestas.sql',
        ]) await applyFile(db, file);
        await db.query('INSERT INTO auth.users(id,email,email_confirmed_at) VALUES ($1,NULL,now()) ON CONFLICT(id) DO NOTHING', [syntheticAdminId]);
        await db.query('INSERT INTO public.administradores_sistema(usuario_id,habilitado) VALUES ($1,true) ON CONFLICT(usuario_id) DO UPDATE SET habilitado=true', [syntheticAdminId]);
        await db.exec(`CREATE TABLE IF NOT EXISTS public.local_test_control(control_key TEXT PRIMARY KEY, control_value JSONB NOT NULL); GRANT SELECT,INSERT ON TABLE public.local_test_control TO authenticated`);
        const existing = await db.query<{ control_value: LocalControl }>('SELECT control_value FROM public.local_test_control WHERE control_key=$1', [controlKey]);
        if (existing.rows[0]) control = existing.rows[0].control_value;
        else {
            const consentVersion = 'local-test-consent-v1';
            const definition = instrumentoDesdeDiccionario('encuesta_titulados', consentVersion);
            const created = await db.transaction(async tx => {
                await tx.query("SELECT set_config('request.jwt.claim.sub',$1,true)", [syntheticAdminId]);
                await tx.exec('SET LOCAL ROLE authenticated');
                const study = (await tx.query<{ value: { id: string } }>("SELECT public.crear_estudio_encuesta('Prueba local sintética C4',null,2026) AS value")).rows[0].value;
                const version = (await tx.query<{ value: { version_id: string; numero_version: number } }>(
                    "SELECT public.crear_version_instrumento_borrador('encuesta_titulados','Instrumento local de titulados C4',$1::jsonb,$2,null) AS value",
                    [JSON.stringify(definition), consentVersion],
                )).rows[0].value;
                await tx.query('SELECT public.publicar_version_instrumento($1)', [version.version_id]);
                const lifting = (await tx.query<{ value: { id: string; codigo_publico: string } }>(
                    "SELECT public.crear_levantamiento_encuesta($1,$2,'Prueba local titulados',null,2026,'formulario_web',null,null) AS value",
                    [study.id, version.version_id],
                )).rows[0].value;
                await tx.query("SELECT public.cambiar_estado_levantamiento($1,'activo')", [lifting.id]);
                const result: LocalControl = { levantamientoId: lifting.id, codigoPublico: lifting.codigo_publico, instrumentoVersionId: version.version_id, consentimientoVersion: consentVersion };
                await tx.query('INSERT INTO public.local_test_control(control_key,control_value) VALUES ($1,$2::jsonb)', [controlKey, JSON.stringify(result)]);
                return result;
            });
            control = created;
        }
        let queue = Promise.resolve();
        const locked = <T>(operation: () => Promise<T>) => {
            const result = queue.then(operation, operation);
            queue = result.then(() => undefined, () => undefined);
            return result;
        };
        const client: SurveyRpcClient = {
            rpc: (name, args) => locked(async () => {
                try {
                    return await db.transaction(async tx => {
                        await tx.exec('SET LOCAL ROLE anon');
                        if (name === 'obtener_instrumento_publico') {
                            const result = await tx.query<{ value: unknown }>('SELECT public.obtener_instrumento_publico($1) AS value', [args.p_codigo_publico]);
                            return { data: result.rows[0]?.value ?? null, error: null };
                        }
                        if (name === 'registrar_respuesta_encuesta_publica') {
                            const result = await tx.query<{ value: unknown }>(
                                'SELECT public.registrar_respuesta_encuesta_publica($1,$2,$3,$4,$5::jsonb) AS value',
                                [args.p_codigo_publico, args.p_submission_id, args.p_consent_version, args.p_consent_accepted, JSON.stringify(args.p_answers)],
                            );
                            return { data: result.rows[0]?.value ?? null, error: null };
                        }
                        return { data: null, error: { code: '42883', message: 'Operación local no permitida.' } };
                    });
                } catch (error) {
                    const value = error as { code?: string; message?: string };
                    return { data: null, error: { code: value.code, message: value.message } };
                }
            }),
        };
        return { db, control, client, locked };
    } catch (error) {
        await db.close();
        throw error;
    }
}

export async function localSurveyStore(): Promise<LocalStore> {
    if (process.env.NODE_ENV !== 'development') throw new Error('El almacenamiento local solo existe en desarrollo.');
    const globals = globalThis as LocalGlobals;
    if (!globals.__c4LocalSurveyStore) globals.__c4LocalSurveyStore = initialize().catch(error => {
        delete globals.__c4LocalSurveyStore;
        throw error;
    });
    return globals.__c4LocalSurveyStore;
}

