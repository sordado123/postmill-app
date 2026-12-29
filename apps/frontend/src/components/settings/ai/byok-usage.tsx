'use client';

import React, { useCallback } from 'react';
import useSWR from 'swr';
import { useFetch } from '@postmill-ai/helpers/utils/custom.fetch';
import { useT } from '@postmill-ai/react/translation/get.transation.service.client';
import { UtcToLocalDateRender } from '@postmill-ai/react/helpers/utc.date.render';
import { DataTable } from '@postmill-ai/frontend/components/ui/data-table';
import { usePermissions } from '@postmill-ai/frontend/components/layout/use-permissions';

interface Entry {
  id: string;
  provider: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  costStatus: 'estimated' | 'credit' | 'unknown';
  unit: 'tokens' | 'record';
  createdAt: string;
}

export function ByokUsage() {
  const t = useT();
  const fetch = useFetch();
  const permissions = usePermissions();
  // Fetch only after permissions resolve AND allow (audit M9): no wasted
  // 403, no usage data in SWR cache for a user who may not see it.
  const allowed = permissions.isResolved && permissions.hasPermission('settings', 'read');
  const load = useCallback(async (url: string): Promise<Entry[]> => {
    const response = await fetch(url);
    // Permission revoked mid-session: render empty, not a permanent error.
    if (response?.status === 403) return [];
    if (!response?.ok) throw new Error(t('byok_usage_error', 'Could not load AI usage.'));
    return response.json();
  }, [fetch, t]);
  const { data, error, isLoading, mutate } = useSWR(
    allowed ? '/settings/ai/usage/entries' : null, load, { revalidateOnFocus: false },
  );
  if (!allowed) return null;

  return (
    <section className="flex flex-col gap-[12px] rounded-[12px] border border-newTableBorder bg-newBgColorInner p-[20px]">
      <h3 className="text-[16px] font-semibold text-textColor">
        {t('byok_usage_title', 'Recent AI usage')}
      </h3>
      <p className="text-[13px] text-newTableText">
        {t('byok_usage_help', 'Last 100 records. USD estimates are charged by your provider. Unknown cost does not mean free. No AI credits are sold here.')}
      </p>
      <DataTable<Entry>
        data={data ?? []}
        keyExtractor={entry => entry.id}
        loading={isLoading}
        error={error}
        onRetry={() => mutate()}
        columns={[
          { key: 'createdAt', header: t('date', 'Date'), render: entry =>
            <UtcToLocalDateRender date={entry.createdAt} format="DD/MM/YYYY HH:mm" /> },
          { key: 'provider', header: t('provider', 'Provider') },
          { key: 'model', header: t('model', 'Model') },
          { key: 'unit', header: t('usage', 'Usage'), render: entry => entry.unit === 'tokens'
            ? t('byok_usage_tokens', '{{input}} input / {{output}} output tokens', { input: entry.inputTokens, output: entry.outputTokens })
            : t('byok_usage_call', '1 record') },
          { key: 'costUsd', header: t('estimated_cost', 'Estimated cost'), render: entry =>
            entry.costStatus === 'estimated'
              ? '≈ ' + new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'USD', maximumFractionDigits: 6 }).format(entry.costUsd)
              : entry.costStatus === 'credit'
                ? t('byok_usage_credit', 'Credit') + ' ' + new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'USD', maximumFractionDigits: 6 }).format(entry.costUsd)
                : t('unknown', 'Unknown') },
        ]}
      />
    </section>
  );
}
