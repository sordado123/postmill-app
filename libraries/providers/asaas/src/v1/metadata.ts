import { ProviderMetadata } from '@postmill-ai/provider-kernel';

export const metadata: ProviderMetadata = {
  website: 'https://www.asaas.com',
  description: {
    en: 'Asaas — hosted subscription checkout for Brazil; buyers pay with Pix, boleto or card on the Asaas invoice page.',
  },
  id: 'asaas',
  displayName: 'Asaas',
  kind: 'action',
  domains: ['payments'],
  hasModelList: false,
  mediaCategories: [],
};
