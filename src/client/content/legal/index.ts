import type { ComponentType } from 'react';
import { LEGAL_CONFIG } from './config';
import { GymPrivacyContent } from './gymPrivacy';
import { GymTermsContent } from './gymTerms';
import { MemberPrivacyContent } from './memberPrivacy';
import { MemberTermsContent } from './memberTerms';

export type LegalAudience = 'gimnasios' | 'socios';
export type LegalDocSlug = 'terminos' | 'privacidad';

export type LegalDoc = {
  audience: LegalAudience;
  slug: LegalDocSlug;
  title: string;
  description: string;
  version: string;
  updatedAt: string;
  Component: ComponentType;
};

export const LEGAL_AUDIENCES: Record<
  LegalAudience,
  { label: string; description: string }
> = {
  gimnasios: {
    label: 'Para gimnasios',
    description:
      'Condiciones del servicio SaaS, responsabilidades del gimnasio y tratamiento de datos de administradores y socios.',
  },
  socios: {
    label: 'Para socios',
    description:
      'Condiciones del portal de socios, uso de rutinas y tratamiento de datos personales y de salud.',
  },
};

export const LEGAL_DOCS: LegalDoc[] = [
  {
    audience: 'gimnasios',
    slug: 'terminos',
    title: 'Términos de uso del servicio',
    description: 'Condiciones para contratar y usar el sistema de gestión del gimnasio.',
    version: LEGAL_CONFIG.version,
    updatedAt: LEGAL_CONFIG.updatedAt,
    Component: GymTermsContent,
  },
  {
    audience: 'gimnasios',
    slug: 'privacidad',
    title: 'Política de privacidad del gimnasio',
    description: 'Datos de la cuenta del gimnasio, administradores, suscripción y socios.',
    version: LEGAL_CONFIG.version,
    updatedAt: LEGAL_CONFIG.updatedAt,
    Component: GymPrivacyContent,
  },
  {
    audience: 'socios',
    slug: 'terminos',
    title: 'Términos de uso del portal',
    description: 'Condiciones para usar tu cuenta de socio, rutinas, cuotas y eventos.',
    version: LEGAL_CONFIG.version,
    updatedAt: LEGAL_CONFIG.updatedAt,
    Component: MemberTermsContent,
  },
  {
    audience: 'socios',
    slug: 'privacidad',
    title: 'Política de privacidad del socio',
    description: 'Cómo se tratan tus datos personales y de salud en el portal y el gimnasio.',
    version: LEGAL_CONFIG.version,
    updatedAt: LEGAL_CONFIG.updatedAt,
    Component: MemberPrivacyContent,
  },
];

export function getLegalDoc(audience: string | undefined, slug: string | undefined) {
  return LEGAL_DOCS.find((doc) => doc.audience === audience && doc.slug === slug);
}

export function listLegalDocs(audience: LegalAudience) {
  return LEGAL_DOCS.filter((doc) => doc.audience === audience);
}
