import { redirect } from 'next/navigation';
import { ORGANICAT } from '@postmill-ai/helpers/branding';

export default function RootPage() {
  // Organicat (modelo B): home is the visual content calendar (/posts
  // renders ModeloBCalendarScreen). The old dashboard stays reachable by
  // direct URL (/dashboard) but is no longer the landing screen or linked
  // from the B navigation.
  redirect(ORGANICAT ? '/posts' : '/dashboard');
}
