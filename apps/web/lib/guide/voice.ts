import { MEDICINE_LINES, medicineWords } from "../ai/dose";
import { useVoiceCheck } from "../first-words-client";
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
  const check = useVoiceCheck();
  const attempt = useRef(0);
  const [canTalk, setCanTalk] = useState(false);
  const [canSpeak, setCanSpeak] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [error, setError] = useState(false);
  const mic = useRef<Recognition | null>(null);
  const current = useRef<SpeechSynthesisUtterance | null>(null);

  const quiet = useCallback(() => {
    attempt.current++;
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

  useEffect(() => {
    setCanTalk(!!recognition());
    setCanSpeak(!!window.speechSynthesis && !!window.SpeechSynthesisUtterance);
    return stop;
  }, [stop]);

  async function talk() {
    if (mic.current) {
      mic.current.stop();
      return;
    }
    const Speech = recognition();
    if (!Speech) return;
    quiet();
    setError(false);
    try {
      const turn = attempt.current;
      const yes = await check();
      if (turn !== attempt.current) return;
      if (!yes) return setError(true);
      const session = new Speech();
      mic.current = session;
      session.lang = navigator.language;
      session.onresult = ({ results }) => {
        if (mic.current === session) onWords(results[0][0].transcript);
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
    async (words: string, question: string, review?: {
      // A Listen button authorizes just this passage. The notice still applies.
      done: (spoken: boolean) => void;
      follow: boolean;
    }) => {
      quiet();
      if (!enabled && !review) return;
      setError(false);
      try {
        const turn = attempt.current;
        const yes = await check();
        if (turn !== attempt.current) return;
        if (!yes) {
          review?.done(false);
          return setError(true);
        }
        // The extra lines are English even when the answer is Hebrew. Keep them
        // in a separate utterance so Stop or a new answer cancels both.
        const speak = (text: string, follow: boolean) => {
          const utterance = new SpeechSynthesisUtterance(text);
          current.current = utterance;
          utterance.lang = /[\u0590-\u05ff]/.test(text) ? "he-IL" : "en-US";
          utterance.onstart = () => {
            if (current.current === utterance) setSpeaking(true);
          };
          const finish = (spoken: boolean) => {
            if (current.current !== utterance) return;
            current.current = null;
            setSpeaking(false);
            if (!spoken) setError(true);
            review?.done(spoken);
          };
          utterance.onerror = () => finish(false);
          utterance.onend = () => {
            if (current.current !== utterance) return;
            if (!follow) return finish(true);
            try {
              speak(MEDICINE_LINES, false);
            } catch {
              quiet();
              setError(true);
              review?.done(false);
            }
          };
          window.speechSynthesis.speak(utterance);
        };
        speak(words, review?.follow ?? (medicineWords(words, question) !== words));
      } catch {
        quiet();
        setError(true);
        review?.done(false);
      }
    },
    [enabled, quiet, check]
  );

  function toggle() {
    quiet();
    setEnabled(!enabled);
  }
  return { canTalk, canSpeak, listening, speaking, enabled, talk, toggle, stop, say, error };
}
