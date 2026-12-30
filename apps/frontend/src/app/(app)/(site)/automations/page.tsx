'use client';

import { FC } from 'react';
import { AutomationsComponent } from '@postmill-ai/frontend/components/growth/automations.component';

const AutomationsPage: FC = () => {
  return (
    <div className="flex-1 flex flex-col min-h-0 min-w-0 bg-[#f3f5f3] text-[#17201a] p-[20px] mobile:p-[16px] overflow-y-auto">
      <AutomationsComponent />
    </div>
  );
};

export default AutomationsPage;
