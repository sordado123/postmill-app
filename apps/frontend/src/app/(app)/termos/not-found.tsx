import { ORGANICAT } from '@postmill-ai/helpers/branding';
import { RouteNotFound } from '@postmill-ai/frontend/components/errors/route-not-found';
import { PublicPtBrLocale } from '@postmill-ai/frontend/components/layout/public-pt-br-locale';

// Public segment 404: pt-BR at Organicat launch, not the app cookie language.
export default function PublicRouteNotFound() {
  return (
    <>
      <PublicPtBrLocale />
      <RouteNotFound lng={ORGANICAT ? 'pt' : undefined} />
    </>
  );
}
