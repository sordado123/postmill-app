import 'reflect-metadata';
import { describe, expect, it, vi } from 'vitest';

// Plan gates F5-F8 (João's decision 2026-12-28): Inteligência F5 + Piloto F7
// from Profissional; Estúdio F6 + Agência/multicliente F8 from Agência.
// Services are stubbed — this spec pins only the @CheckPolicies metadata the
// PoliciesGuard enforces (402), including the deliberate exemptions:
// existing-data reads, pilot safety/financial actions, and single-brand
// commerce core (CRM/pages/experiments/sales/rules/personalization) staying
// on lower tiers.
vi.mock('@postmill-ai/nestjs-libraries/research/research.service', () => ({
  ResearchService: class {},
}));
vi.mock('@postmill-ai/nestjs-libraries/production/production.service', () => ({
  ProductionService: class {},
}));
vi.mock('@postmill-ai/nestjs-libraries/pilot/pilot.service', () => ({
  PilotService: class {},
}));
vi.mock('@postmill-ai/nestjs-libraries/pilot/pilot.learning', () => ({
  PilotLearningService: class {},
}));
vi.mock('@postmill-ai/nestjs-libraries/commerce/commerce.service', () => ({
  CommerceService: class {},
}));

import { ResearchController } from './research.controller';
import { ProductionController } from './production.controller';
import { PilotController } from './pilot.controller';
import {
  AgencyController,
  CommerceController,
} from './commerce.controller';
import { CHECK_POLICIES_KEY } from '@postmill-ai/backend/services/auth/permissions/permissions.ability';
import {
  AuthorizationActions,
  Sections,
} from '@postmill-ai/backend/services/auth/permissions/permission.exception.class';

const policies = (ctor: any, method: string) =>
  (Reflect.getMetadata(CHECK_POLICIES_KEY, ctor.prototype[method]) ??
    []) as Array<[AuthorizationActions, Sections]>;
const sections = (ctor: any, method: string) =>
  policies(ctor, method).map(([, section]) => section);

describe('F5 Inteligência gate (Profissional+)', () => {
  it.each([
    'createSource',
    'updateSource',
    'importReferences',
    'collect',
    'ownLibrary',
    'createIdea',
    'editIdea',
    'updateIdea',
    'analyze',
    'settings',
    'generate',
    'slot',
  ])('%s requires INTELLIGENCE', (method) => {
    expect(sections(ResearchController, method)).toContain(
      Sections.INTELLIGENCE
    );
  });

  it.each(['workspace', 'calendar'])(
    '%s read stays open for downgraded orgs',
    (method) => {
      expect(sections(ResearchController, method)).not.toContain(
        Sections.INTELLIGENCE
      );
    }
  );
});

describe('F6 Estúdio gate (Agência+)', () => {
  it.each([
    'recipe',
    'editRecipe',
    'create',
    'update',
    'status',
    'asset',
    'build',
    'speech',
    'approve',
    'render',
    'renderVideo',
    'resetTask',
    'handoff',
  ])('%s requires STUDIO', (method) => {
    expect(sections(ProductionController, method)).toContain(Sections.STUDIO);
  });

  it.each(['workspace', 'review', 'progress'])(
    '%s read stays open for downgraded orgs',
    (method) => {
      expect(sections(ProductionController, method)).not.toContain(
        Sections.STUDIO
      );
    }
  );
});

describe('F7 Piloto gate (Profissional+)', () => {
  it.each([
    'policy',
    'create',
    'update',
    'simulate',
    'queue',
    'advance',
    'approve',
    'resume',
    'learn',
  ])('%s requires PILOT', (method) => {
    expect(sections(PilotController, method)).toContain(Sections.PILOT);
  });

  it.each(['workspace', 'pause', 'abandon', 'reconcile', 'enable'])(
    '%s stays open (read / safety / financial / disable path)',
    (method) => {
      expect(sections(PilotController, method)).not.toContain(Sections.PILOT);
    }
  );
});

describe('F8 Agência/multicliente gate (Agência+)', () => {
  it('consolidated agency overview requires AGENCY', () => {
    expect(sections(AgencyController, 'overview')).toContain(Sections.AGENCY);
    expect(
      (Reflect.getMetadata(CHECK_POLICIES_KEY, AgencyController) ?? []).map(
        ([, section]: [AuthorizationActions, Sections]) => section
      )
    ).toContain(Sections.AGENCY);
  });

  it('portal-link creation and PDF report keep their Agência+ gates', () => {
    expect(sections(CommerceController, 'createPortalLink')).toContain(
      Sections.EXTERNAL_LINK
    );
    expect(sections(CommerceController, 'reportPdf')).toContain(
      Sections.PDF_REPORTS
    );
  });

  it.each([
    'workspace',
    'createContact',
    'updateContact',
    'deleteContact',
    'exportContact',
    'addInteraction',
    'syncSocial',
    'interactionStatus',
    'createPage',
    'updatePage',
    'pageStatus',
    'createExperiment',
    'updateExperiment',
    'experimentStatus',
    'importSales',
    'createRule',
    'updateRule',
    'personalization',
    'revokePortalLink',
    'reportHtml',
  ])('commerce core %s is not agency-gated', (method) => {
    expect(sections(CommerceController, method)).not.toContain(
      Sections.AGENCY
    );
  });
});
