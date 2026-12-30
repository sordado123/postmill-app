'use client';

import React, { useCallback, useState } from 'react';
import useSWR from 'swr';
import { useFetch } from '@postmill-ai/helpers/utils/custom.fetch';

/**
 * Toggle "Link rastreável automático" (Organicat).
 * - Padrão da organização: LIGADO; persistido em Organization.trackedLinkAuto
 *   via GET/PUT /tracked-links/settings/auto.
 * - Override por post no compositor: settings.trackedLinkAuto (boolean);
 *   ausente = segue o padrão da organização.
 * Ao publicar, URLs viram link curto próprio por canal; no Instagram o link
 * vai no primeiro comentário (legenda não tem link clicável).
 */

export interface TrackedLinkAutoSetting {
  trackedLinkAuto: boolean;
}

export const useTrackedLinkAutoSetting = () => {
  const fetch = useFetch();
  const load = useCallback(async () => {
    const response = await fetch('/tracked-links/settings/auto');
    if (!response.ok) throw new Error('tracked-link-auto');
    return response.json() as Promise<TrackedLinkAutoSetting>;
  }, [fetch]);
  return useSWR<TrackedLinkAutoSetting>('tracked-link-auto-setting', load, {
    revalidateOnFocus: false,
    revalidateOnReconnect: false,
  });
};

function Switch({
  checked,
  disabled,
  label,
  onChange,
}: {
  checked: boolean;
  disabled?: boolean;
  label: string;
  onChange: (value: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-[24px] w-[44px] shrink-0 items-center rounded-full transition-colors disabled:opacity-50 ${
        checked ? 'bg-[#3d9a50]' : 'bg-[#c9d4c9]'
      }`}
    >
      <span
        className={`inline-block h-[18px] w-[18px] rounded-full bg-white shadow transition-transform ${
          checked ? 'translate-x-[23px]' : 'translate-x-[3px]'
        }`}
      />
    </button>
  );
}

/** Card do padrão da organização (página Links). */
export function TrackedLinkAutoOrgToggle({ canEdit }: { canEdit: boolean }) {
  const fetch = useFetch();
  const { data, mutate } = useTrackedLinkAutoSetting();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const enabled = data?.trackedLinkAuto !== false;

  const change = async (value: boolean) => {
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/tracked-links/settings/auto', {
        method: 'PUT',
        body: JSON.stringify({ trackedLinkAuto: value }),
      });
      if (!response.ok) throw new Error('save');
      await mutate({ trackedLinkAuto: value }, { revalidate: false });
    } catch {
      setError('Não foi possível salvar. Tente de novo.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      aria-label="Link rastreável automático"
      className="bg-white border border-[#e3e8e3] rounded-[16px] shadow-[0_1px_2px_rgba(23,32,26,.05),0_8px_24px_rgba(23,32,26,.05)] text-[#17201a] p-[20px] flex flex-wrap items-center justify-between gap-[12px]"
    >
      <div className="grid gap-[4px] max-w-[640px]">
        <h3 className="font-semibold">Link rastreável automático</h3>
        <p className="text-[13px] text-[#5c6a60]">
          {enabled
            ? 'Ligado: ao publicar, os links dos posts viram links curtos rastreáveis por canal (no Instagram, vão no primeiro comentário). Dá para desligar em um post específico no compositor.'
            : 'Desligado: os posts publicam com os links originais. Você ainda pode ligar em um post específico no compositor.'}
        </p>
        {error && (
          <p role="alert" className="text-[13px] text-[#8a2b2b]">
            {error}
          </p>
        )}
      </div>
      <div className="flex items-center gap-[10px]">
        <span className="text-[13px] font-medium">{enabled ? 'Ligado' : 'Desligado'}</span>
        <Switch
          checked={enabled}
          disabled={!canEdit || busy || !data}
          label="Link rastreável automático"
          onChange={change}
        />
      </div>
    </section>
  );
}

/**
 * Override por post no compositor + estado na prévia.
 * `value` null = segue a organização; boolean = escolha deste post.
 */
export function TrackedLinkPostToggle({
  value,
  orgDefault,
  channelIdentifiers,
  onChange,
}: {
  value: boolean | null;
  orgDefault: boolean;
  channelIdentifiers: string[];
  onChange: (value: boolean | null) => void;
}) {
  const effective = value ?? orgDefault;
  const hasInstagram = channelIdentifiers.some((id) =>
    id.toLowerCase().startsWith('instagram')
  );
  return (
    <div
      className="flex flex-wrap items-center gap-[8px] rounded-[10px] border border-[#e3e8e3] bg-white px-[12px] py-[8px] text-[#17201a]"
      data-testid="tracked-link-post-toggle"
    >
      <Switch
        checked={effective}
        label="Link rastreável automático neste post"
        onChange={(next) => onChange(next)}
      />
      <span className="text-[13px] font-medium">
        Link rastreável automático: {effective ? 'ligado' : 'desligado'}
      </span>
      <span className="text-[12px] text-[#5c6a60]">
        {value === null
          ? '(padrão da organização)'
          : '(neste post)'}
        {effective && hasInstagram
          ? ' · Instagram: link no primeiro comentário'
          : effective
            ? ' · links viram curtos ao publicar'
            : ''}
      </span>
      {value !== null && (
        <button
          type="button"
          className="text-[12px] font-medium text-[#2f7d40] underline"
          onClick={() => onChange(null)}
        >
          Usar padrão da organização
        </button>
      )}
    </div>
  );
}
