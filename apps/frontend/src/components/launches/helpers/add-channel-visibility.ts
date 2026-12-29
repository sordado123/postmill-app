export type AddChannelProvider = {
  identifier: string;
  name: string;
  isExternal?: boolean;
  isWeb3?: boolean;
  isChromeExtension?: boolean;
  customFields?: unknown;
  platformConfigured?: boolean;
  orgConfigured?: boolean;
  authType?: 'oauth1' | 'oauth2' | 'token' | 'direct' | null;
};

const hasOwnAddChannelFlow = (provider: AddChannelProvider): boolean =>
  !!provider.isExternal ||
  !!provider.isWeb3 ||
  !!provider.isChromeExtension ||
  !!provider.customFields;

/**
 * Token-auth providers (bot / channel access tokens like LINE) have no Add
 * Channel connect flow: their credential form and token-validation connect live
 * in Settings → Channels. Web3, custom-field, extension and external-instance
 * channels each bring their own Add Channel flow and stay visible.
 */
export const canConnectFromAddChannel = (
  provider: AddChannelProvider
): boolean => provider.authType !== 'token' || hasOwnAddChannelFlow(provider);

/** Token-auth channels that Add Channel must not offer; Settings owns them. */
export const getSettingsOnlyChannels = (
  providers: AddChannelProvider[]
): AddChannelProvider[] =>
  providers.filter((provider) => !canConnectFromAddChannel(provider));

/** Invite links only work for OAuth-style channels; provider-specific flows
 * (external instance, web3, extension, custom fields, token auth) are excluded. */
export const canInviteFromAddChannel = (
  provider: AddChannelProvider
): boolean =>
  canConnectFromAddChannel(provider) && !hasOwnAddChannelFlow(provider);

/**
 * SaaS customer view of a channel: the customer only ever connects (one
 * button → provider consent → pick account) or sees "coming soon".
 * Credential/token entry is instance-admin territory, never customer UI.
 * 'direct' channels keep their own account-login flow (handle + password is
 * a login, not an app credential); external/web3/extension flows likewise.
 */
export type SaasChannelState = 'connect' | 'coming-soon' | 'own-flow';

export const saasChannelState = (
  provider: AddChannelProvider
): SaasChannelState => {
  if (provider.orgConfigured || provider.platformConfigured) return 'connect';
  if (
    provider.authType === 'direct' ||
    provider.isExternal ||
    provider.isWeb3 ||
    provider.isChromeExtension
  ) {
    return 'own-flow';
  }
  return 'coming-soon';
};
