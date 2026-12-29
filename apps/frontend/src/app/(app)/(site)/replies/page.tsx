'use client';

import { FC } from 'react';
import { CommentInbox } from '@postmill-ai/frontend/components/comments/comment.inbox';

const RepliesPage: FC = () => {
  return (
    <div className="flex-1 flex flex-col min-h-0 min-w-0 bg-[#f3f5f3] text-[#17201a] p-[20px] mobile:p-[16px]">
      <CommentInbox />
    </div>
  );
};

export default RepliesPage;
