import { describe, expect, it, vi } from 'vitest';
import { CommerceAutomationService } from './commerce-automation.service';

vi.mock('../ai/ai-model.provider', () => ({ AIModelProvider: class {} }));
vi.mock('../brands/brands.service', () => ({ BrandsService: class {} }));
vi.mock('../database/prisma/commerce/commerce.repository', () => ({ CommerceRepository: class {} }));
vi.mock('../database/prisma/roles/roles.service', () => ({ RolesService: class {} }));
vi.mock('../database/prisma/social-comments/social.comments.service', () => ({ SocialCommentsService: class {} }));
vi.mock('../database/prisma/users/users.service', () => ({ UsersService: class {} }));
vi.mock('../database/prisma/organizations/organization.service', () => ({ OrganizationService: class {} }));
vi.mock('../database/prisma/subscriptions/subscription.service', () => ({ SubscriptionService: class {} }));
vi.mock('./commerce.service', () => ({ CommerceService: class {} }));
vi.mock('@postmill-ai/helpers/billing/payments.env', () => ({ billingEnabled: () => false }));

function fixture() {
  const item = { id: 'i', intent: 'ELOGIO', organizationId: 'o', brandId: 'b', content: 'Adorei!',
    source: 'social:channel', externalId: 'pc', data: { socialCommentId: 'comment' }, aiState: null };
  const contact = { id: 'c', revision: 3, socialReplyAuthorizedAt: new Date(0) };
  const rule = { id: 'r', priority: 1, enabled: true, revision: 1, authorizedById: 'u', updatedAt: new Date(0),
    data: { trigger: 'INTERACTION', conditions: { intent: 'ELOGIO', consent: 'GRANTED' },
      action: { type: 'REPLY_COMMENT', note: 'Obrigada!' } } };
  const repo = {
    rules: async () => [rule], markLostReplies: vi.fn(), pendingSocial: async () => [item],
    socialOrigin: async () => ({ id: 'comment', authorId: 'author', integrationId: 'channel',
      platformCommentId: 'pc', platformCreatedAt: new Date(), content: item.content,
      post: { integration: {} }, postId: 'post', status: 'needs_reply', replyCount: 0 }),
    socialContact: vi.fn().mockResolvedValue(contact),
    claimReply: vi.fn().mockResolvedValueOnce({ count: 1 }).mockResolvedValue({ count: 0 }),
    updateInteraction: vi.fn(), interaction: async () => item, claimAi: async () => ({ count: 1 }),
  };
  const comments = { getCommentReplyCapability: async () => ({ canReply: true }),
    replyToCommentGuarded: vi.fn().mockResolvedValue({ platformCommentId: 'ok' }) };
  const ai = { hasEnabledProvider: async () => true, generateObjectWithModel: vi.fn().mockResolvedValue({ intent: 'SUPORTE' }) };
  const service = new CommerceAutomationService(repo as any, { syncSocial: vi.fn() } as any,
    { getBrandStrict: vi.fn() } as any, { getEffectivePermissions: async () => ({
      permissions: ['brands:update','comments:manage'] }) } as any, comments as any,
    { getSubscriptionByOrganizationId: vi.fn() } as any, { getOrgById: async () => ({}) } as any,
    { getUserById: async () => ({ activated: true, id: 'u' }) } as any, ai as any);
  return { item, repo, service, comments, ai };
}
describe('Commerce social automation', () => {
  it('claims the response once and holds an uncertain outcome', async () => {
    const { service, repo, comments } = fixture();
    comments.replyToCommentGuarded.mockRejectedValueOnce(new Error('timeout'));
    await service.process('o','b','u');
    await service.process('o','b','u');
    expect(comments.replyToCommentGuarded).toHaveBeenCalledTimes(1);
    expect(repo.updateInteraction).toHaveBeenCalledWith('o','b','i',{ replyState: 'UNKNOWN', route: 'HUMAN' });
  });
  it('honors consent revoked just before claiming', async () => {
    const { service, repo, comments } = fixture();
    repo.socialContact.mockResolvedValueOnce({ id: 'c', revision: 3, socialReplyAuthorizedAt: new Date(0) }).mockResolvedValue(null);
    await service.process('o','b','u');
    expect(comments.replyToCommentGuarded).not.toHaveBeenCalled();
  });
  it('refines via the configured model without authorizing a reply', async () => {
    const { service, ai, comments } = fixture();
    expect(await service.refine('o','b','u','i',{ provider: 'test', version: 'v1', model: 'test' }))
      .toEqual({ intent: 'SUPORTE', route: 'HUMAN' });
    expect(ai.generateObjectWithModel).toHaveBeenCalledOnce();
    expect(comments.replyToCommentGuarded).not.toHaveBeenCalled();
  });
  it('keeps a complaint out of both paid and outbound calls', async () => {
    const { service, ai, item, comments } = fixture();
    item.intent = 'RECLAMACAO';
    await service.process('o','b','u');
    await expect(service.refine('o','b','u','i',{ provider: 'test', version: 'v1', model: 'test' })).rejects.toThrow();
    expect(ai.generateObjectWithModel).not.toHaveBeenCalled();
    expect(comments.replyToCommentGuarded).not.toHaveBeenCalled();
  });
});
