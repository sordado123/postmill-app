'use client';

import { RouteError } from '@postmill-ai/frontend/components/errors/route-error';
import {
  funnelBPage,
  funnelBVars,
} from '@postmill-ai/frontend/components/organicat/funnel-b';


export default function SetupError(props: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div style={funnelBVars} className={`${funnelBPage} min-h-screen flex flex-col`}>
      <RouteError {...props} />
    </div>
  );
}
