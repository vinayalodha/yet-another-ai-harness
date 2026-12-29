import React, { useEffect, useState } from 'react';
import { Collapsible } from '@flowstack-ui/atom';
import { ChevronDownIcon, SparkIcon } from './Icons';
import { MarkdownContent } from './MarkdownContent';

export function ReasoningBlock({ text, live = false }) {
  const [open, setOpen] = useState(Boolean(live));

  useEffect(() => {
    if (live) setOpen(true);
  }, [live]);

  if (!text) return null;

  return (
    <Collapsible.Root open={open} onOpenChange={setOpen} className="reasoning-card" data-reasoning-open={open ? 'true' : 'false'}>
      <Collapsible.Trigger className="reasoning-toggle">
        <span className="reasoning-label">
          <SparkIcon size={13} />
          Reasoning
          {live && <span className="reasoning-live">streaming</span>}
        </span>
        <ChevronDownIcon size={14} className="reasoning-chevron" />
      </Collapsible.Trigger>
      <Collapsible.Content className="reasoning-body">
        <MarkdownContent text={text} streaming={live} />
      </Collapsible.Content>
    </Collapsible.Root>
  );
}
