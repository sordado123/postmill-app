'use client';

import React, { useCallback, useState } from 'react';
import Link from 'next/link';
import { splitReleaseUrls } from '@postmill-ai/helpers/utils/release.urls';
import useSWR from 'swr';
import { FormProvider, useForm } from 'react-hook-form';
import { useFetch } from '@postmill-ai/helpers/utils/custom.fetch';
import { useT } from '@postmill-ai/react/translation/get.transation.service.client';
import { Button } from '@postmill-ai/react/form/button';
import { Input } from '@postmill-ai/react/form/input';
import { Textarea } from '@postmill-ai/react/form/textarea';
import { usePermissions } from '@postmill-ai/frontend/components/layout/use-permissions';
import { UtcToLocalDateRender } from '@postmill-ai/react/helpers/utc.date.render';
import { LoadingRows } from '@postmill-ai/frontend/components/ui/loading-rows';

interface Channel {
  id: string; name: string; providerIdentifier: string; status: string; expiryStatus: string;
  tokenExpiration: string | null; recoveryPath: string;
  lastError: { code: string; at: string; postId: string } | null;
}
interface PendingPost { id: string; state: string; publishOutcome: string | null; contentRevision: number; integration: { name: string; providerIdentifier: string } | null }
interface History {
  post: Omit<PendingPost, 'integration'> & { content: string; approvedRevision: number | null; releaseURL: string | null };
  versions: Array<{ id: string; postId: string; revision: number; createdAt: string; snapshot: { content?: string } }>;
  deliveries: Array<{ key: string; kind: string; occurrence: string; status: string; createdAt: string; result: unknown }>;
  postStates?: Record<string, string>;
}
export function PublicationOperations({ initialPostId }: { initialPostId?: string }) {
  const t = useT(), fetch = useFetch(), permissions = usePermissions();
  const [selected, setSelected] = useState(initialPostId || '');
  const [lookup, setLookup] = useState(initialPostId || '');
  const choose = (id: string) => { setLookup(id); setSelected(id); };
  const load = useCallback(async (url: string) => {
    const response = await fetch(url);
    if (!response.ok) throw new Error('operations');
    return response.json();
  }, [fetch]);
  const posts = useSWR<{ posts: PendingPost[]; truncated: boolean; limit: number }>(permissions.isResolved && permissions.hasPermission('posts', 'read') ? '/posts/operations/overview' : null, load);
  const channels = useSWR<Channel[]>(permissions.isResolved && permissions.hasPermission('channels', 'read') ? '/integrations/operations/health' : null, load);
  const history = useSWR<History>(selected && permissions.isResolved && permissions.hasPermission('posts', 'read') ? '/posts/' + selected + '/publication-history' : null, load);
  const statuses: Record<string, string> = {
    selection_required: t('ops_selection', 'Finish channel selection'), disabled: t('disabled', 'Disabled'),
    reconnect_required: t('ops_reconnect', 'Reconnect required'), expiring: t('ops_expiring', 'Expiring soon'),
    connected: t('ops_connected', 'Connected'), confirmed: t('ops_confirmed', 'Confirmed'),
    unknown: t('ops_unknown', 'Requires verification'), started: t('ops_started', 'Started; no final receipt'),
    rejected: t('ops_rejected', 'Rejected before confirmation'), partial: t('ops_partial', 'Partial result'),
  };
  const refresh = async () => { await Promise.all([posts.mutate(), channels.mutate(), history.mutate()]); };
  return <main className="p-[24px] mobile:p-[16px] grid gap-[24px] max-w-[1280px]">
    <header className="flex items-start justify-between flex-wrap gap-[16px]"><div>
      <Link href="/posts" className="text-newTableText underline">{t('ops_back', 'Back to calendar')}</Link>
      <h1 className="text-[28px] mt-[12px]">{t('ops_title', 'Publishing operations')}</h1>
      <p className="text-newTableText">{t('ops_intro', 'Review channel validity, uncertain deliveries and editorial versions. Verification never republishes automatically.')}</p>
    </div><Button secondary onClick={refresh}>{t('refresh', 'Refresh')}</Button></header>
    {permissions.isResolved && !permissions.hasPermission('posts', 'read') && <p role="alert">{t('ops_no_access', 'You do not have permission to view posts.')}</p>}
    <section className="grid gap-[12px]"><h2 className="text-[22px]">{t('ops_channels', 'Channel connections')}</h2>
      {channels.isLoading && <LoadingRows />}
      {channels.error && <p role="alert">{t('ops_load_error', 'Could not load this information. Refresh to retry.')}</p>}
      {channels.data?.length === 0 && <p>{t('ops_no_channels', 'No connected channels. Start from channel settings.')}</p>}
      <div className="grid grid-cols-3 mobile:grid-cols-1 gap-[16px]">{channels.data?.map(channel => <article key={channel.id} className="bg-newBgColorInner border border-newTableBorder rounded-[12px] p-[20px] grid gap-[8px]">
        <h3 className="font-semibold">{channel.name} · {channel.providerIdentifier}</h3>
        <p>{statuses[channel.status] || channel.status}</p>
        <p className="text-newTableText text-[13px]">{channel.tokenExpiration ? <>{t('ops_expires', 'Reported expiry')} <UtcToLocalDateRender date={channel.tokenExpiration} format="L HH:mm" /></> : t('ops_expiry_unknown', 'The provider did not report an expiry date. This is not a live token test.')}</p>
        {channel.lastError && <Button secondary onClick={() => choose(channel.lastError!.postId)}>{channel.lastError.code === 'PUBLICATION_UNCERTAIN' ? t('ops_unknown', 'Requires verification') : t('ops_last_failure', 'Review latest failed post')}</Button>}
        <Link className="underline text-btnPrimaryAccent" href={channel.recoveryPath}>{t('ops_manage_connection', 'Manage connection')}</Link>
      </article>)}</div>
    </section>
    <section className="grid gap-[12px]"><h2 className="text-[22px]">{t('ops_pending', 'Posts requiring attention')}</h2>
      {posts.isLoading && <LoadingRows />}{posts.error && <p role="alert">{t('ops_load_error', 'Could not load this information. Refresh to retry.')}</p>}
      {posts.data?.posts.length === 0 && <p>{t('ops_no_pending', 'No posts requiring attention.')}</p>}
      {posts.data?.truncated && <p role="status">{t('ops_truncated', 'Showing the 100 most recent posts requiring attention; older ones are not listed.')}</p>}
      {posts.data?.posts.map(post => <article key={post.id} className="bg-newBgColorInner border border-newTableBorder rounded-[12px] p-[16px] flex flex-wrap items-center justify-between gap-[12px]">
        <div><p className="font-semibold">{post.integration?.name || t('channel', 'Channel')} · {post.publishOutcome === 'unknown' ? t('ops_unknown', 'Requires verification') : t('ops_last_failure', 'Review latest failed post')}</p><p className="text-[13px] text-newTableText">{t('ops_revision', 'Revision {{revision}}', { revision: post.contentRevision })}</p></div>
        <Button secondary onClick={() => choose(post.id)}>{t('ops_view_history', 'View history and recovery')}</Button>
      </article>)}
    </section>
    <section className="grid gap-[12px]">
      <h2 className="text-[22px]">{t('ops_history', 'Version and delivery history')}</h2>
      <p className="text-[13px] text-newTableText">{t('ops_history_hint', 'Open a post from the list or paste its internal ID to inspect its last 50 records.')}</p>
      <Input disableForm name="publication-id" label={t('ops_post_id', 'Internal post ID')} value={lookup} onChange={event => setLookup(event.target.value.trim())} maxLength={100} />
      <Button secondary disabled={!lookup} onClick={() => setSelected(lookup)}>{t("ops_load_history", "Open history")}</Button>
      {history.isLoading && <LoadingRows />}{history.error && <p role="alert">{t('ops_load_error', 'Could not load this information. Refresh to retry.')}</p>}
      {history.data && <HistoryDetails key={history.data.post.id} data={history.data} canEdit={permissions.isResolved && permissions.hasPermission('posts', 'update')} statuses={statuses} onChange={refresh} />}
    </section>
  </main>;
}
function HistoryDetails({ data, canEdit, statuses, onChange }: { data: History; canEdit: boolean; statuses: Record<string,string>; onChange: () => Promise<void> }) {
  const t = useT(), fetch = useFetch();
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const form = useForm({ defaultValues: { note: '', remoteId: '', remoteUrl: '' } });
  const reconcile = (outcome: 'published' | 'not-published') => form.handleSubmit(async values => {
    setBusy(true); setNotice('');
    try {
      const response = await fetch('/posts/' + data.post.id + '/reconcile', { method: 'POST',
        body: JSON.stringify({ outcome, note: values.note, ...(outcome === 'published' ? { remoteId: values.remoteId, remoteUrl: values.remoteUrl } : {}) }) });
      if (!response.ok) throw new Error('reconcile');
      await onChange(); setNotice(t('ops_saved', 'Verification recorded. No publication was dispatched.'));
    } catch { setNotice(t('ops_action_error', 'Could not apply the action. Check the fields, known destinations and current state, then refresh.')); }
    finally { setBusy(false); }
  });
  const restore = async (revision: number, targetPostId: string) => {
    setBusy(true); setNotice('');
    try {
      const response = await fetch('/posts/' + targetPostId + '/restore-version', { method: 'POST', body: JSON.stringify({ revision }) });
      if (!response.ok) throw new Error('restore');
      await onChange(); setNotice(t('ops_restored', 'Version restored as a draft. Review and approve again before scheduling.'));
    } catch { setNotice(t('ops_action_error', 'Could not apply the action. Check the fields, known destinations and current state, then refresh.')); }
    finally { setBusy(false); }
  };
  return <div className="grid gap-[16px]">
    {splitReleaseUrls(data.post.releaseURL || '').filter(url => url.startsWith('https://')).map(url => <a key={url} className="underline text-btnPrimaryAccent break-all" href={url} target="_blank" rel="noreferrer">{t('ops_open_remote', 'Open confirmed destination')}</a>)}
    <p>{t('ops_revision', 'Revision {{revision}}', { revision: data.post.contentRevision })} · {data.post.approvedRevision == null ? t('ops_not_approved', 'No approved revision') : t('ops_approved_revision', 'Approved revision {{revision}}', { revision: data.post.approvedRevision })}</p>
    <pre className="bg-newBgColorInner border border-newTableBorder rounded-[12px] p-[16px] whitespace-pre-wrap break-words">{data.post.content}</pre>
    {notice && <p role="status">{notice}</p>}
    {data.post.publishOutcome === 'unknown' && canEdit && <FormProvider {...form}><form onSubmit={event => event.preventDefault()} className="grid gap-[16px] bg-newBgColorInner border border-newTableBorder rounded-[12px] p-[20px]">
      <h3 className="font-semibold">{t('ops_verify_before_retry', 'Check every destination before any retry')}</h3>
      <p className="text-newTableText">{t('ops_manual_review', 'Inspect the channel manually and record what you found. Known successful destinations are preserved. This action does not publish or schedule.')}</p>
      <Textarea name="note" required maxLength={2000} label={t('ops_review_note', 'What did you verify?')} />
      <Input name="remoteId" maxLength={500} label={t('ops_remote_id', 'Remote identifier, if published')} />
      <Input name="remoteUrl" type="url" maxLength={2048} label={t('ops_remote_url', 'HTTPS link, if published')} />
      <div className="flex flex-wrap gap-[12px]"><Button disabled={busy} onClick={reconcile('published')}>{t('ops_record_published', 'I confirmed publication')}</Button><Button secondary disabled={busy} onClick={reconcile('not-published')}>{t('ops_record_not_published', 'I confirmed no pending delivery was published')}</Button></div>
    </form></FormProvider>}
    <h3 className="text-[18px]">{t('ops_deliveries', 'Delivery ledger')}</h3>
    {data.deliveries.length === 0 && <p className="text-newTableText">{t('ops_no_deliveries', 'No delivery ledger yet. Records start with this version of the platform.')}</p>}
    {data.deliveries.map(delivery => <article key={delivery.key} className="border border-newTableBorder rounded-[12px] p-[16px]">
      <p>{delivery.kind} · {statuses[delivery.status] || delivery.status}</p>
      {(Array.isArray(delivery.result) ? delivery.result : (delivery.result as { responses?: Array<{ postId?: string; releaseURL?: string }> } | null)?.responses || []).map((receipt: { postId?: string; releaseURL?: string }, index: number) =>
        <p key={index} className="text-[13px] break-all">{receipt.postId}{receipt.releaseURL?.startsWith('https://') && <a className="underline ms-[12px]" href={receipt.releaseURL} target="_blank" rel="noreferrer">{t('ops_open_remote', 'Open confirmed destination')}</a>}</p>)}<p className="text-[12px] text-newTableText"><UtcToLocalDateRender date={delivery.createdAt} format="L HH:mm" /></p>
    </article>)}
    <h3 className="text-[18px]">{t('ops_versions', 'Previous editorial versions')}</h3>
    {data.versions.length === 0 && <p className="text-newTableText">{t('ops_no_versions', 'No previous editorial version recorded yet.')}</p>}
    {data.versions.map(version => <details key={version.id} className="border border-newTableBorder rounded-[12px] p-[16px]">
      <summary className="cursor-pointer">{version.postId !== data.post.id ? t('ops_reply_version', 'Reply version') + ' · ' : ''}{t('ops_revision', 'Revision {{revision}}', { revision: version.revision })} · <UtcToLocalDateRender date={version.createdAt} format="L HH:mm" /></summary>
      <pre className="whitespace-pre-wrap break-words my-[12px]">{version.snapshot.content}</pre>
      {canEdit && (data.postStates?.[version.postId] ?? (version.postId === data.post.id ? data.post.state : undefined)) === 'DRAFT' && <Button secondary disabled={busy} onClick={() => restore(version.revision, version.postId)}>{t('ops_restore', 'Restore this text and media as a draft')}</Button>}
    </details>)}
  </div>;
}
