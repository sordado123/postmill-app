'use client';

import React, { FC, useState } from 'react';
import useSWR from 'swr';
import { useFetch } from '@postmill-ai/helpers/utils/custom.fetch';
import { createFetchError } from '@postmill-ai/frontend/components/settings/shared/fetch-error';
import { useToaster } from '@postmill-ai/react/toaster/toaster';
import { useT } from '@postmill-ai/react/translation/get.transation.service.client';

interface PlatformApp {
  identifier: string;
  name: string;
  configured: boolean;
  enabled: boolean;
  promotable: boolean;
  updatedAt: string | null;
}

// Instance-owner panel (super admin only — parent gates rendering, backend
// enforces): platform-owned OAuth apps powering SaaS one-click connect.
// "Promote" copies the app already saved in this org's channel config into
// the platform row server-side; secrets are never shown or returned.
export const PlatformAppsPanel: FC = () => {
  const t = useT();
  const fetch = useFetch();
  const toaster = useToaster();
  const [busy, setBusy] = useState<string | null>(null);
  const { data, error, mutate } = useSWR<PlatformApp[]>(
    '/admin/platform-apps',
    async (url: string) => {
      const res = await fetch(url);
      if (!res.ok) {
        throw createFetchError('channels_load_failed', 'Failed to load channel data', res.status);
      }
      return res.json();
    }
  );

  const act = async (identifier: string, run: () => Promise<Response>) => {
    setBusy(identifier);
    try {
      const res = await run();
      if (!res.ok) {
        throw createFetchError('channel_save_failed', 'Failed to save channel', res.status);
      }
      await mutate();
      toaster.show(
        t('platform_app_updated', 'Platform app updated. Customers now connect in one click.'),
        'success'
      );
    } catch {
      toaster.show(t('channel_save_failed', 'Failed to save channel'), 'warning');
    } finally {
      setBusy(null);
    }
  };

  if (error && !data) {
    return <p role="alert">{t('channels_load_failed', 'Failed to load channel data')}</p>;
  }
  if (!data?.length) return null;

  return (
    <div className="mb-[20px] rounded-[12px] border border-newTableBorder bg-newBgColorInner p-[16px]">
      <div className="text-[15px] font-[600] text-textColor">
        {t('platform_apps_title', 'Platform apps (one-click connect)')}
      </div>
      <p className="text-[13px] text-newTableText mt-[4px] mb-[12px]">
        {t(
          'platform_apps_help',
          'Apps da plataforma: com um app ativo aqui, qualquer cliente conecta o canal só aprovando o consentimento — sem colar chaves. Promova o app já salvo na sua organização.'
        )}
      </p>
      <div className="flex flex-col gap-[8px]">
        {data.map((app) => (
          <div
            key={app.identifier}
            className="flex items-center gap-[12px] flex-wrap rounded-[8px] border border-newTableBorder px-[12px] py-[10px]"
          >
            <span className="text-[14px] text-textColor font-[500]">
              {app.identifier}
            </span>
            <span
              className={`text-[11px] rounded-[4px] px-[6px] py-px ${
                app.enabled
                  ? 'bg-green-900/20 text-green-900 dark:text-green-400'
                  : 'bg-newTableHeader text-newTableText'
              }`}
            >
              {app.enabled
                ? t('platform_app_active', 'Ativo — one-click')
                : app.configured
                  ? t('disabled', 'Disabled')
                  : t('platform_app_missing', 'Não configurado')}
            </span>
            <span className="flex-1" />
            {app.promotable && (
              <button
                type="button"
                disabled={busy === app.identifier}
                onClick={() =>
                  act(app.identifier, () =>
                    fetch(`/admin/platform-apps/${app.identifier}/promote`, {
                      method: 'POST',
                    })
                  )
                }
                className="text-[13px] px-[14px] py-[7px] rounded-[8px] bg-btnPrimary text-white hover:opacity-90 transition-opacity disabled:opacity-50"
              >
                {app.configured
                  ? t('platform_app_repromote', 'Atualizar da minha org')
                  : t('platform_app_promote', 'Promover da minha org')}
              </button>
            )}
            {app.configured && (
              <button
                type="button"
                disabled={busy === app.identifier}
                onClick={() =>
                  act(app.identifier, () =>
                    fetch(`/admin/platform-apps/${app.identifier}`, {
                      method: 'PATCH',
                      body: JSON.stringify({ enabled: !app.enabled }),
                    })
                  )
                }
                className="text-[13px] px-[14px] py-[7px] rounded-[8px] border border-newTableBorder text-textColor hover:opacity-80 transition-opacity disabled:opacity-50"
              >
                {app.enabled
                  ? t('disable', 'Disable')
                  : t('enable', 'Enable')}
              </button>
            )}
            {!app.promotable && !app.configured && (
              <span className="text-[12px] text-newTableText">
                {t(
                  'platform_app_save_first',
                  'Salve o app nesta org primeiro (Add channel), depois promova.'
                )}
              </span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};
