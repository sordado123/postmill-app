import { ORGANICAT } from '@postmill-ai/helpers/branding';
import { RouteNotFound } from '@postmill-ai/frontend/components/errors/route-not-found';
import { PublicPtBrLocale } from '@postmill-ai/frontend/components/layout/public-pt-br-locale';
import {
  funnelBPage,
  funnelBVars,
} from '@postmill-ai/frontend/components/organicat/funnel-b';


// Public segment 404: pt-BR at Organicat launch, not the app cookie language.
export default function PublicRouteNotFound() {
  return (
    <div style={funnelBVars} className={`${funnelBPage} min-h-screen flex flex-col`}>
      <PublicPtBrLocale />
      <RouteNotFound lng={ORGANICAT ? 'pt' : undefined} />
    </div>
  );
}
