import React from 'react';
import { renderMarkdown } from '../utils/markdownRenderer';

export function MarkdownContent({ text, streaming = false }) {
  return (
    <div
      className={`text-block${streaming ? ' streaming-cursor' : ''}`}
      dangerouslySetInnerHTML={{ __html: renderMarkdown(text) }}
    />
  );
}
