import React, { Fragment } from 'react';
import { MarkdownContent } from './MarkdownContent';
import { ReasoningBlock } from './ReasoningBlock';
import { ToolCallCard } from './ToolCallCard';
import { formatCost } from '../utils/formattingUtils';

function TurnFooter({ footer, status }) {
  const parts = [];
  if (footer && footer.model) parts.push(footer.model);
  if (footer && footer.totalTokens > 0) parts.push(`${footer.totalTokens.toLocaleString()} tokens`);
  if (footer && footer.hasCost) parts.push(formatCost(footer.cost));
  if (status === 'cancelled') parts.push('Stopped');
  if (status === 'error') parts.push('Failed');
  if (parts.length === 0) return null;

  return (
    <div className="turn-footer">
      {parts.map((part, index) => (
        <Fragment key={`${part}-${index}`}>
          {index > 0 && <span className="footer-dot" aria-hidden="true" />}
          <span>{part}</span>
        </Fragment>
      ))}
    </div>
  );
}

function renderBlock(block, index, turn) {
  if (block.type === 'reasoning') {
    return <ReasoningBlock key={`reasoning-${index}`} text={block.text} live={Boolean(turn.live && block.open)} />;
  }
  if (block.type === 'text') {
    return <MarkdownContent key={`text-${index}`} text={block.text} streaming={Boolean(turn.live && block.open)} />;
  }
  if (block.type === 'tool') {
    return <ToolCallCard key={`tool-${block.id}`} block={block} />;
  }
  if (block.type === 'notice') {
    return (
      <div key={`notice-${index}`} className={`notice ${block.kind || 'info'}`}>
        {block.text}
      </div>
    );
  }
  return null;
}

function AssistantTurn({ turn, showReasoning }) {
  const visibleBlocks = turn.blocks.filter((block) => block.type !== 'reasoning' || showReasoning);
  const hasVisibleContent = visibleBlocks.length > 0 || (showReasoning && Boolean(turn.reasoning));

  return (
    <article className="turn assistant">
      <div className="assistant-role">
        <span className="mini-mark" aria-hidden="true">
          Y
        </span>
        <span>YAAH</span>
      </div>
      <div className="turn-flow">
        {showReasoning && turn.reasoning && <ReasoningBlock text={turn.reasoning} />}
        {visibleBlocks.map((block, index) => renderBlock(block, index, turn))}
        {turn.live && !hasVisibleContent && (
          <div className="thinking-row">
            <span className="spinner" aria-hidden="true" />
            <span>Thinking…</span>
          </div>
        )}
      </div>
      <TurnFooter footer={turn.footer} status={turn.status} />
    </article>
  );
}

function UserTurn({ turn }) {
  return (
    <article className="turn user">
      <div className="user-bubble">{turn.text}</div>
    </article>
  );
}

export function ChatTranscript({ turns, showReasoning }) {
  return (
    <div className="turns">
      {turns.map((turn) =>
        turn.role === 'user' ? (
          <UserTurn key={turn.id} turn={turn} />
        ) : (
          <AssistantTurn key={turn.id} turn={turn} showReasoning={showReasoning} />
        ),
      )}
    </div>
  );
}
