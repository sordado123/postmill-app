import { describe, expect, it } from 'vitest';
import { saasChannelState } from './add-channel-visibility';

describe('saasChannelState', () => {
  it('platform app configured → connect', () => {
    expect(
      saasChannelState({
        identifier: 'facebook',
        name: 'Facebook',
        authType: 'oauth2',
        platformConfigured: true,
      })
    ).toBe('connect');
  });

  it('oauth/token without platform app → coming-soon (never credential form)', () => {
    expect(
      saasChannelState({ identifier: 'tiktok', name: 'TikTok', authType: 'oauth2' })
    ).toBe('coming-soon');
    expect(
      saasChannelState({ identifier: 'line', name: 'LINE', authType: 'token' })
    ).toBe('coming-soon');
  });

  it('direct account login keeps its own flow', () => {
    expect(
      saasChannelState({ identifier: 'bluesky', name: 'Bluesky', authType: 'direct' })
    ).toBe('own-flow');
  });
});
