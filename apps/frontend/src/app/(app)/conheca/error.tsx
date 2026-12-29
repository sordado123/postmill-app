'use client';
import { RouteError } from '@postmill-ai/frontend/components/errors/route-error';
import { PublicPtBrLocale } from '@postmill-ai/frontend/components/layout/public-pt-br-locale';
import {
  funnelBPage,
  funnelBVars,
} from '@postmill-ai/frontend/components/organicat/funnel-b';


// Public segment boundary: keep the error surface pt-BR too (the page
// guard unmounts when this boundary takes over).
export default function PublicRouteError(props: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div style={funnelBVars} className={`${funnelBPage} min-h-screen flex flex-col`}>
      <PublicPtBrLocale />
      <RouteError {...props} />
    </div>
  );
}
