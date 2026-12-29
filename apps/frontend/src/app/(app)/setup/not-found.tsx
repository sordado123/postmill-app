import { RouteNotFound } from '@postmill-ai/frontend/components/errors/route-not-found';
import {
  funnelBPage,
  funnelBVars,
} from '@postmill-ai/frontend/components/organicat/funnel-b';


export default function SetupNotFound() {
  return (
    <div style={funnelBVars} className={`${funnelBPage} min-h-screen flex flex-col`}>
      <RouteNotFound />
    </div>
  );
}
