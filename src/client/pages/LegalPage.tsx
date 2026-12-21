import type { ReactNode } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Building2, FileText, ShieldCheck, Users } from 'lucide-react';
import { homePathForRole, useAuth } from '../lib/auth';
import { BrandLogo } from '../components/Brand';
import { LegalLinks } from '../components/LegalLinks';
import { LEGAL_CONFIG } from '../content/legal/config';
import {
  LEGAL_AUDIENCES,
  getLegalDoc,
  listLegalDocs,
  type LegalAudience,
} from '../content/legal';

function useLegalBack() {
  const { status, user } = useAuth();

  if (status === 'authenticated' && user) {
    if (user.role === 'super_admin') {
      return { to: homePathForRole(user.role, user.gymId), label: 'Volver al panel general' };
    }
    if (user.role === 'member') {
      return { to: homePathForRole(user.role, user.gymId), label: 'Volver al portal' };
    }
    return { to: homePathForRole(user.role, user.gymId), label: 'Volver al panel' };
  }

  return { to: '/login', label: 'Ir al ingreso' };
}

function LegalShell({ children }: { children: ReactNode }) {
  const back = useLegalBack();

  return (
    <div className="min-h-screen bg-slate-100">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex w-full max-w-4xl items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <Link to="/legal" className="flex min-w-0 items-center gap-3 text-slate-900">
            <BrandLogo className="h-9 w-36 max-w-[45vw] text-slate-900" />
            <span className="hidden h-6 w-px bg-slate-200 sm:block" aria-hidden="true" />
            <span className="hidden text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500 sm:block">
              Centro legal
            </span>
          </Link>
          <Link
            to={back.to}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
          >
            <ArrowLeft className="h-4 w-4" />
            {back.label}
          </Link>
        </div>
      </header>

      <main className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-6 sm:py-10">{children}</main>

      <footer className="mx-auto w-full max-w-4xl px-4 pb-10 sm:px-6">
        <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-4 text-xs leading-relaxed text-slate-500 sm:flex-row sm:items-center sm:justify-between">
          <p>
            Titular de la plataforma: {LEGAL_CONFIG.legalName} · CUIT {LEGAL_CONFIG.cuit} ·
            Domicilio: {LEGAL_CONFIG.address} · Contacto: {LEGAL_CONFIG.email}
          </p>
          <LegalLinks audience="public" className="shrink-0" />
        </div>
      </footer>
    </div>
  );
}

export function LegalIndexPage() {
  const audiences: LegalAudience[] = ['gimnasios', 'socios'];

  return (
    <LegalShell>
      <div className="space-y-8">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-emerald-700">
            Información legal
          </p>
          <h1 className="mt-3 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
            Políticas y términos
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-slate-500 sm:text-base">
            Documentos que regulan el uso de {LEGAL_CONFIG.brandName} para gimnasios y para socios.
            Elegí el documento según tu tipo de cuenta.
          </p>
          <p className="mt-2 text-xs text-slate-400">
            Última actualización: {LEGAL_CONFIG.updatedAt} · Versión {LEGAL_CONFIG.version}
          </p>
        </div>

        {audiences.map((audience) => {
          const info = LEGAL_AUDIENCES[audience];
          const Icon = audience === 'gimnasios' ? Building2 : Users;
          const docs = listLegalDocs(audience);

          return (
            <section
              key={audience}
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6"
            >
              <div className="flex items-start gap-3">
                <span className="rounded-xl bg-emerald-50 p-2.5 text-emerald-700">
                  <Icon className="h-5 w-5" />
                </span>
                <div>
                  <h2 className="text-lg font-semibold text-slate-900">{info.label}</h2>
                  <p className="mt-1 text-sm leading-relaxed text-slate-500">{info.description}</p>
                </div>
              </div>

              <ul className="mt-5 divide-y divide-slate-100 border-t border-slate-100">
                {docs.map((doc) => (
                  <li key={doc.slug}>
                    <Link
                      to={`/legal/${doc.audience}/${doc.slug}`}
                      className="group flex items-center justify-between gap-4 py-4"
                    >
                      <span className="flex min-w-0 items-start gap-3">
                        <FileText className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                        <span>
                          <span className="block text-sm font-semibold text-slate-900 group-hover:text-emerald-700">
                            {doc.title}
                          </span>
                          <span className="mt-0.5 block text-xs leading-relaxed text-slate-500">
                            {doc.description}
                          </span>
                        </span>
                      </span>
                      <ArrowRight className="h-4 w-4 shrink-0 text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-emerald-700" />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}

        <div className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-white p-5 text-xs leading-relaxed text-slate-500">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
          <p>
            Estos documentos son informativos y no reemplazan las condiciones comerciales acordadas
            con cada gimnasio ni la normativa aplicable. Si tenés dudas sobre tus datos en un
            gimnasio, contactá primero a ese gimnasio.
          </p>
        </div>
      </div>
    </LegalShell>
  );
}

export function LegalDocumentPage() {
  const { audience, doc: slug } = useParams<{ audience: string; doc: string }>();
  const legalDoc = getLegalDoc(audience, slug);

  if (!legalDoc) {
    return <Navigate to="/legal" replace />;
  }

  const Content = legalDoc.Component;

  return (
    <LegalShell>
      <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8 lg:p-10">
        <div className="border-b border-slate-200 pb-6">
          <Link
            to="/legal"
            className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.14em] text-slate-500 transition hover:text-slate-900"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Centro legal
          </Link>
          <span className="mt-4 inline-flex rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-100">
            {LEGAL_AUDIENCES[legalDoc.audience].label}
          </span>
          <h1 className="mt-3 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            {legalDoc.title}
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-500">{legalDoc.description}</p>
          <p className="mt-3 text-xs text-slate-400">
            Versión {legalDoc.version} · Última actualización: {legalDoc.updatedAt}
          </p>
        </div>

        <div className="mt-6 space-y-8">
          <Content />
        </div>

        <div className="mt-10 border-t border-slate-200 pt-5">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-400">
            Otros documentos
          </p>
          <LegalLinks
            audience={legalDoc.audience}
            className="mt-2 text-sm text-slate-600"
          />
        </div>
      </article>
    </LegalShell>
  );
}
