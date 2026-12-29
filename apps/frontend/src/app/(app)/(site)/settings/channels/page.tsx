'use client';

import { CanaisScreen } from '@postmill-ai/frontend/components/organicat/modelo-b/canais-screen';
import { modeloB } from '@postmill-ai/frontend/components/organicat/modelo-b/theme';
import { ChannelsTab } from '@postmill-ai/frontend/components/settings/channels/channels.tab';
import { usePermissions } from '@postmill-ai/frontend/components/layout/use-permissions';

/**
 * Organicat modelo B "Conectar canais" is the customer-facing screen:
 * one "+ Conectar" button per channel, provider consent, pick the account.
 * Customers never see credential/app forms.
 *
 * Super-admins keep the advanced area below it (platform apps + own-app
 * credential sets, the existing settings-channels logic untouched).
 */
export default function Page() {
  const permissions = usePermissions();

  return (
    <div className="flex flex-col gap-[18px]">
      <CanaisScreen />
      {permissions.isSuperAdmin && (
        <section
          aria-label="Área avançada de canais (super-admin)"
          className="rounded-[16px] bg-white px-[24px] py-[20px]"
          style={{
            border: `1px solid ${modeloB.border}`,
            boxShadow: modeloB.shadowCard,
            color: modeloB.text,
          }}
        >
          <h2 className="text-[18px] font-[700]">
            Avançado — super-admin
          </h2>
          <p
            className="mt-[4px] mb-[16px] text-[13px]"
            style={{ color: modeloB.muted }}
          >
            Apps da plataforma e credenciais próprias de cada canal. Clientes
            não veem esta área: para eles, conectar é só clicar em
            “+ Conectar” e autorizar na rede social.
          </p>
          <ChannelsTab />
        </section>
      )}
    </div>
  );
}
