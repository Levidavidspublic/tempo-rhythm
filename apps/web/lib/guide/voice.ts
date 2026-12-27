import { useCallback, useEffect, useRef, useState } from "react";

interface Recognition {
  lang: string;
  onresult: (event: { results: { transcript: string }[][] }) => void;
  onend: () => void;
  onerror: () => void;
  start(): void;
  stop(): void;
  abort(): void;
}

function recognition() {
  type Speech = new () => Recognition;
  const w = window as Window & { SpeechRecognition?: Speech; webkitSpeechRecognition?: Speech };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
}

export function useVoice(onWords: (words: string) => void) {
  const [canTalk, setCanTalk] = useState(false);
  const [canSpeak, setCanSpeak] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [error, setError] = useState(false);
  const mic = useRef<Recognition | null>(null);
  const current = useRef<SpeechSynthesisUtterance | null>(null);

  useEffect(() => {
    setCanTalk(!!recognition());
    setCanSpeak(!!window.speechSynthesis && !!window.SpeechSynthesisUtterance);
  }, []);

  const quiet = useCallback(() => {
    if (current.current) {
      current.current = null;
      window.speechSynthesis.cancel();
      setSpeaking(false);
    }
  }, []);
  const stop = useCallback(() => {
    quiet();
    const active = mic.current;
    mic.current = null;
    active?.abort();
    setListening(false);
  }, [quiet]);

  function talk() {
    if (mic.current) {
      mic.current.stop();
      return;
    }
    const Speech = recognition();
    if (!Speech) return;
    quiet();
    setError(false);
    try {
      const session = new Speech();
      mic.current = session;
      session.lang = navigator.language;
      session.onresult = ({ results }) => {
        if (mic.current === session) onWords(results[0][0].transcript.slice(0, 2000));
      };
      session.onend = () => {
        if (mic.current !== session) return;
        mic.current = null;
        setListening(false);
      };
      session.onerror = () => {
        if (mic.current === session) setError(true);
        session.onend();
      };
      session.start();
      setListening(true);
    } catch {
      mic.current = null;
      setError(true);
    }
  }

  const say = useCallback(
    (words: string) => {
      quiet();
      if (!enabled) return;
      try {
        const utterance = new SpeechSynthesisUtterance(words);
        current.current = utterance;
        utterance.lang = /[\u0590-\u05ff]/.test(words) ? "he-IL" : "en-US";
        utterance.onstart = () => {
          if (current.current === utterance) setSpeaking(true);
        };
        utterance.onend = utterance.onerror = () => {
          if (current.current !== utterance) return;
          current.current = null;
          setSpeaking(false);
        };
        window.speechSynthesis.speak(utterance);
      } catch {
        quiet();
      }
    },
    [enabled, quiet]
  );

  function toggle() {
    quiet();
    setEnabled(!enabled);
  }
  return { canTalk, canSpeak, listening, speaking, enabled, talk, toggle, stop, say, error };
}
