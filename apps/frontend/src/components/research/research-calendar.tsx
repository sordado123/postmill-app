'use client';
import React, { useCallback } from 'react';
import Link from 'next/link';
import useSWR from 'swr';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import timezone from 'dayjs/plugin/timezone';
import { useCalendar } from '@postmill-ai/frontend/components/launches/calendar';
import { usePermissions } from '@postmill-ai/frontend/components/layout/use-permissions';
import { useFetch } from '@postmill-ai/helpers/utils/custom.fetch';
import { useResearchT } from './research-copy';
dayjs.extend(utc);dayjs.extend(timezone);
interface CalendarData { timezone:string;slots:Array<{id:string;plannedAt:string;title:string;status:string;pinned:boolean}> }
export function ResearchCalendar(){
 const {activeBrandId}=useCalendar(),permissions=usePermissions(),fetch=useFetch(),tr=useResearchT();
 const allowed=permissions.isResolved&&permissions.hasPermission('brands','read');
 const load=useCallback(async(url:string):Promise<CalendarData>=>{const response=await fetch(url);if(!response.ok)throw Error('strategy');return response.json()},[fetch]);
 const {data,error,isLoading}=useSWR<CalendarData>(allowed&&activeBrandId?'/research/brands/'+activeBrandId+'/calendar':null,load,{revalidateOnFocus:false});
 if(!allowed||!activeBrandId)return null;
 return <details className="border border-newTableBorder rounded-[12px] p-[12px]">
  <summary className="cursor-pointer text-[13px]">{tr('rs_calendar')}{data?' · '+data.slots.length:''}</summary>
  <p className="text-[12px] text-newTableText mt-[12px]">{tr('rs_plan_hint')}</p>
  {isLoading&&<p role="status" className="text-[12px]">{tr('rs_loading')}</p>}
  {error&&<p role="status" className="text-[12px]">{tr('rs_load_error')}</p>}
  <div className="flex flex-wrap gap-[12px] my-[12px]">{data?.slots.map(slot=><Link key={slot.id} href={'/brands/'+activeBrandId+'/research?view=strategy'} className="max-w-[260px] border border-newTableBorder rounded-[8px] p-[12px]">
   <p className="text-[12px] text-newTableText">{dayjs(slot.plannedAt).tz(data.timezone).format('DD/MM HH:mm')}</p><p className="text-[13px]">{slot.title}</p>
  </Link>)}</div>
  <Link className="underline text-btnPrimaryAccent text-[13px]" href={'/brands/'+activeBrandId+'/research?view=strategy'}>{tr('rs_open_strategy')}</Link>
 </details>;
}
