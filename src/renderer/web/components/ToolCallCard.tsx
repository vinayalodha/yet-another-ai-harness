import React, { useEffect, useRef, useState } from 'react';
import { Collapsible } from '@flowstack-ui/atom';
import { ChevronDownIcon } from './Icons';
import { formatArgsForDisplay, formatDuration, toolSummary, truncateText } from '../utils/formattingUtils';

const STATUS_LABELS = {
  running: 'Running…',
  done: 'Done',
  error: 'Error',
};

export function ToolCallCard({ block }) {
  const { id, name, args, state, output, durationMs, label } = block;
  const [expanded, setExpanded] = useState(state === 'error' || name === 'run_command');
  const previousState = useRef(state);

  useEffect(() => {
    const previous = previousState.current;
    if (state === 'error') {
      setExpanded(true);
    } else if (state === 'done') {
      setExpanded(name === 'run_command');
    } else if (state === 'running' && previous !== 'running') {
      setExpanded(false);
    }
    previousState.current = state;
  }, [state, name]);

  const statusLabel = label || STATUS_LABELS[state] || state;
  const summary = toolSummary(name, args);
  const argsText = formatArgsForDisplay(name, args);
  const resultText = truncateText(output || '(no output)', 5000);
  const resultLabel = state === 'running' ? 'Output' : 'Result';

  return (
    <Collapsible.Root
      open={expanded}
      onOpenChange={setExpanded}
      className={`tool-card state-${state}${expanded ? '' : ' collapsed'}`}
      data-tool-id={id}
      data-tool-state={state}
    >
      <div className="tool-head">
        <span className="tool-dot" aria-hidden="true" />
        <span className="tool-name">{name}</span>
        <span className="tool-summary">{summary}</span>
        <span className="tool-status">{statusLabel}</span>
        <Collapsible.Trigger className="tool-toggle" aria-label="Toggle tool details">
          <ChevronDownIcon size={14} />
        </Collapsible.Trigger>
      </div>
      <Collapsible.Content className="tool-body">
        <div className="tool-section">
          <div className="tool-section-label">Arguments</div>
          <pre className="tool-pre">{argsText}</pre>
        </div>
        <div className="tool-result-section">
          <div className="tool-section-label">{resultLabel}</div>
          {state === 'running' ? (
            <div className="tool-running-copy">The tool is running…</div>
          ) : (
            <>
              <pre className={`tool-pre${state === 'done' ? '' : ' error'}`}>{resultText}</pre>
              <div className="tool-actions">
                <span className="tool-duration">{formatDuration(durationMs)}</span>
              </div>
            </>
          )}
        </div>
      </Collapsible.Content>
    </Collapsible.Root>
  );
}
