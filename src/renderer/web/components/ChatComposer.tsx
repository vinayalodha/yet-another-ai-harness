import React, { useEffect, useRef, useState } from 'react';
import { Button, Field, Textarea } from '@flowstack-ui/atom';
import { ArrowUpIcon, MicIcon } from './Icons';
import { shortcutLabel } from '../utils/shortcutUtils';

export function ChatComposer({
  draft,
  onDraftChange,
  onSend,
  isRunning,
  stopping,
  onStop,
  busyAction,
  composerRef,
  showToast,
}: any) {
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<any>(null);
  const baseTextRef = useRef('');

  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {}
      }
    };
  }, []);

  const toggleVoiceInput = () => {
    if (listening && recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {}
      setListening(false);
      return;
    }
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      showToast('Voice input is not available in this environment.', true);
      return;
    }
    try {
      const recognition = new SpeechRecognition();
      recognition.lang = navigator.language || 'en-US';
      recognition.continuous = true;
      recognition.interimResults = true;
      baseTextRef.current = draft;
      let finalTranscript = '';
      recognition.onstart = () => setListening(true);
      recognition.onresult = (event: any) => {
        let interim = '';
        for (let index = event.resultIndex; index < event.results.length; index += 1) {
          const result = event.results[index];
          const transcript = result[0] && result[0].transcript ? result[0].transcript : '';
          if (result.isFinal) finalTranscript += transcript;
          else interim += transcript;
        }
        const spoken = `${finalTranscript}${interim}`.trim();
        const prefix = baseTextRef.current.trim();
        onDraftChange(prefix && spoken ? `${prefix} ${spoken}` : prefix || spoken);
      };
      recognition.onerror = (event: any) => {
        setListening(false);
        const code = event && event.error;
        let message = 'Voice input failed.';
        if (code === 'not-allowed' || code === 'service-not-allowed') message = 'Microphone permission was denied.';
        else if (code === 'no-speech') message = 'No speech was detected.';
        else if (code === 'network') message = 'Speech recognition service is unavailable.';
        showToast(message, true);
      };
      recognition.onend = () => {
        setListening(false);
        recognitionRef.current = null;
      };
      recognitionRef.current = recognition;
      recognition.start();
    } catch (err: any) {
      setListening(false);
      showToast(`Voice input could not start: ${err && err.message ? err.message : 'unknown error'}`, true);
    }
  };

  const handleKeyDown = (event) => {
    if (event.key === 'Enter' && !event.shiftKey && !(event.nativeEvent && event.nativeEvent.isComposing)) {
      event.preventDefault();
      if (!isRunning) onSend();
    }
  };

  return (
    <footer className="composer-wrap">
      <div className="composer-box">
        <Field.Root id="composer-field" className="composer-field">
          <Field.Label className="sr-only">Message the coding agent</Field.Label>
          <Textarea.Root
            ref={composerRef}
            className="composer-textarea"
            value={draft}
            onValueChange={onDraftChange}
            onKeyDown={handleKeyDown}
            placeholder={
              isRunning
                ? 'You can draft your next message while the agent works…'
                : 'Ask the agent to build, fix, or explain something…'
            }
            autoResize
            minRows={1}
            maxRows={8}
            spellCheck
          />
        </Field.Root>
        <div className="composer-bar">
          <span className="composer-hint">
            Enter to send · Shift+Enter for newline · /help commands
          </span>
          <div className="composer-buttons">
            <Button.Root
              className={`btn ghost mic-btn${listening ? ' listening' : ''}`}
              onClick={toggleVoiceInput}
              disabled={Boolean(busyAction)}
              aria-label={listening ? 'Stop voice input' : 'Start voice input'}
              title={listening ? 'Stop voice input' : 'Type with voice'}
            >
              <MicIcon size={16} />
            </Button.Root>
            {isRunning ? (
              <Button.Root className="btn danger stop-btn" disabled={stopping} onClick={onStop}>
                {stopping ? 'Stopping…' : 'Stop'}
              </Button.Root>
            ) : (
              <Button.Root
                className="btn primary send-btn"
                disabled={!draft.trim() || Boolean(busyAction)}
                onClick={() => onSend()}
              >
                <ArrowUpIcon size={15} />
                Send
              </Button.Root>
            )}
          </div>
        </div>
      </div>
      <div className="disclaimer">
        The agent can read, edit, and run commands in your workspace. Review tool calls before approving.
      </div>
    </footer>
  );
}
