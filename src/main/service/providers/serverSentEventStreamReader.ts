'use strict';

async function readServerSentEventStream(body: any, onEventData: any, options: any = {}): Promise<void> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let dataLines = [];
  let stalled = false;
  let inactivityTimer: any = null;
  const inactivityTimeoutMs = options.inactivityTimeoutMs || 90_000;
  const armTimer = () => {
    if (inactivityTimer) clearTimeout(inactivityTimer);
    inactivityTimer = setTimeout(() => {
      stalled = true;
      reader.cancel().catch(() => {});
    }, inactivityTimeoutMs);
  };
  armTimer();

  const dispatchEvent = () => {
    if (dataLines.length === 0) return;
    const data = dataLines.join('\n');
    dataLines = [];
    onEventData(data);
  };

  const handleLine = (rawLine) => {
    const line = rawLine.endsWith('\r') ? rawLine.slice(0, -1) : rawLine;
    if (line === '') {
      dispatchEvent();
      return;
    }
    if (line.startsWith(':')) return;
    if (line.startsWith('data:')) {
      let value = line.slice(5);
      if (value.startsWith(' ')) value = value.slice(1);
      dataLines.push(value);
    }
  };

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      armTimer();
      buffer += decoder.decode(value, { stream: true });
      let newlineIndex;
      while ((newlineIndex = buffer.indexOf('\n')) !== -1) {
        const line = buffer.slice(0, newlineIndex);
        buffer = buffer.slice(newlineIndex + 1);
        handleLine(line);
      }
    }
    buffer += decoder.decode();
    if (buffer.length > 0) {
      for (const line of buffer.split('\n')) handleLine(line);
    }
    dispatchEvent();
    if (stalled) throw new Error('Stream timed out due to inactivity.');
  } catch (err) {
    try {
      await reader.cancel();
    } catch {
    }
    throw err;
  } finally {
    if (inactivityTimer) clearTimeout(inactivityTimer);
    try {
      reader.releaseLock();
    } catch {
    }
  }
}

module.exports = { readServerSentEventStream };
