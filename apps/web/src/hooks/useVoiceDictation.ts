import { useCallback, useEffect, useRef, useState } from 'react';
import { useLanguage } from '../context/LanguageContext';
import type { Translations } from '../i18n/translations';
import { transcribeAudioWithAI } from '../services/taskParser';

export type VoiceLanguage = 'en-US' | 'ar-SA';
export type VoiceCaptureMode = 'speech' | 'recorder';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike extends Event {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionErrorEventLike extends Event {
  error: string;
}

interface SpeechRecognitionInstance extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onstart: (() => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionInstance;

function getSpeechRecognitionConstructor(): SpeechRecognitionConstructor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

function isEmbeddedIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

function hasMediaRecorderSupport(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    typeof MediaRecorder !== 'undefined'
  );
}

function pickAudioMimeType(): string {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return '';
  }
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return '';
}

function mapSpeechError(code: string, voiceErrors: Translations['voiceErrors']): string {
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed':
      return voiceErrors.permissionDenied;
    case 'audio-capture':
      return voiceErrors.noMicrophone;
    case 'no-speech':
      return voiceErrors.noSpeech;
    default:
      return voiceErrors.generic;
  }
}

function mapMediaError(err: unknown, voiceErrors: Translations['voiceErrors']): string {
  const name = err instanceof DOMException ? err.name : '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
    return voiceErrors.permissionDenied;
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return voiceErrors.noMicrophone;
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return voiceErrors.micInUse;
  }
  return voiceErrors.permissionDenied;
}

export function useVoiceDictation(onTranscriptComplete: (transcript: string) => void) {
  const { speechLocale, t } = useLanguage();
  const [supported] = useState<boolean>(
    () => getSpeechRecognitionConstructor() !== null || hasMediaRecorderSupport()
  );
  const [language, setLanguage] = useState<VoiceLanguage>(speechLocale);
  const [mode, setMode] = useState<VoiceCaptureMode>(() =>
    getSpeechRecognitionConstructor() && !isEmbeddedIframe() ? 'speech' : 'recorder'
  );
  const [listening, setListening] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [error, setError] = useState<string | null>(null);

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const speechBlockedRef = useRef<boolean>(isEmbeddedIframe());
  const finalBufferRef = useRef('');
  const latestBufferRef = useRef('');
  const hadSpeechErrorRef = useRef(false);
  const startTokenRef = useRef(0);
  const activeLangRef = useRef<VoiceLanguage>(speechLocale);
  const onCompleteRef = useRef(onTranscriptComplete);
  const voiceErrorsRef = useRef(t.voiceErrors);

  useEffect(() => {
    onCompleteRef.current = onTranscriptComplete;
  }, [onTranscriptComplete]);

  useEffect(() => {
    voiceErrorsRef.current = t.voiceErrors;
  }, [t.voiceErrors]);

  // Sync voice recognition language whenever the header language toggle changes
  useEffect(() => {
    setLanguage(speechLocale);
    activeLangRef.current = speechLocale;
  }, [speechLocale]);

  const stopMediaStream = useCallback(() => {
    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) {
        track.stop();
      }
      mediaStreamRef.current = null;
    }
  }, []);

  const cleanupAll = useCallback(() => {
    startTokenRef.current += 1;
    if (recognitionRef.current) {
      recognitionRef.current.onstart = null;
      recognitionRef.current.onresult = null;
      recognitionRef.current.onerror = null;
      recognitionRef.current.onend = null;
      try {
        recognitionRef.current.abort();
      } catch {
        // Ignore cleanup errors
      }
      recognitionRef.current = null;
    }
    if (mediaRecorderRef.current) {
      mediaRecorderRef.current.ondataavailable = null;
      mediaRecorderRef.current.onstop = null;
      mediaRecorderRef.current.onerror = null;
      if (mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // Ignore cleanup errors
        }
      }
      mediaRecorderRef.current = null;
    }
    stopMediaStream();
  }, [stopMediaStream]);

  useEffect(() => {
    return () => {
      cleanupAll();
    };
  }, [cleanupAll]);

  const startMediaRecorder = useCallback(
    async (targetLang: VoiceLanguage) => {
      if (!hasMediaRecorderSupport()) {
        setListening(false);
        setError(voiceErrorsRef.current.unsupported);
        return;
      }

      const token = ++startTokenRef.current;
      setMode('recorder');
      setError(null);
      setTranscript('');
      audioChunksRef.current = [];
      activeLangRef.current = targetLang;

      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (token !== startTokenRef.current) {
          for (const track of stream.getTracks()) {
            track.stop();
          }
          return;
        }
        mediaStreamRef.current = stream;

        const preferredMime = pickAudioMimeType();
        const recorder = preferredMime
          ? new MediaRecorder(stream, { mimeType: preferredMime })
          : new MediaRecorder(stream);

        mediaRecorderRef.current = recorder;

        recorder.ondataavailable = (event) => {
          if (event.data && event.data.size > 0) {
            audioChunksRef.current.push(event.data);
          }
        };

        recorder.onerror = () => {
          stopMediaStream();
          mediaRecorderRef.current = null;
          setListening(false);
          setError(voiceErrorsRef.current.recorderStopped);
        };

        recorder.onstop = async () => {
          const mimeType = recorder.mimeType || preferredMime || 'audio/webm';
          const chunks = audioChunksRef.current;
          audioChunksRef.current = [];
          mediaRecorderRef.current = null;
          stopMediaStream();
          setListening(false);

          const blob = new Blob(chunks, { type: mimeType });
          if (blob.size < 100) {
            setError(voiceErrorsRef.current.noSpeech);
            return;
          }

          setTranscribing(true);
          try {
            const text = await transcribeAudioWithAI(blob, activeLangRef.current);
            setTranscript(text);
            onCompleteRef.current(text);
          } catch (err) {
            setError(
              err instanceof Error ? err.message : voiceErrorsRef.current.generic
            );
          } finally {
            setTranscribing(false);
          }
        };

        recorder.start(250);
        setListening(true);
      } catch (err) {
        stopMediaStream();
        setListening(false);
        setError(mapMediaError(err, voiceErrorsRef.current));
      }
    },
    [stopMediaStream]
  );

  const stopListening = useCallback(() => {
    startTokenRef.current += 1;
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore stop errors
      }
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // Ignore stop errors
      }
    } else if (!recognitionRef.current) {
      stopMediaStream();
      setListening(false);
    }
  }, [stopMediaStream]);

  const startListening = useCallback(
    (overrideLang?: VoiceLanguage) => {
      const targetLang = overrideLang ?? language;
      activeLangRef.current = targetLang;
      cleanupAll();

      setError(null);
      setTranscript('');
      finalBufferRef.current = '';
      latestBufferRef.current = '';
      hadSpeechErrorRef.current = false;

      if (typeof window !== 'undefined' && window.isSecureContext === false) {
        setError(voiceErrorsRef.current.unsupported);
        return;
      }

      const RecognitionCtor = getSpeechRecognitionConstructor();
      if (!RecognitionCtor || speechBlockedRef.current) {
        if (!hasMediaRecorderSupport()) {
          setError(voiceErrorsRef.current.unsupported);
          return;
        }
        void startMediaRecorder(targetLang);
        return;
      }

      setMode('speech');
      const recognition = new RecognitionCtor();
      recognition.lang = targetLang;
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;

      recognition.onstart = () => {
        setListening(true);
      };

      recognition.onresult = (event) => {
        let finalChunk = finalBufferRef.current;
        let interimChunk = '';

        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const result = event.results[i];
          const text = result[0]?.transcript ?? '';
          if (result.isFinal) {
            finalChunk = `${finalChunk} ${text}`.trim();
          } else {
            interimChunk = `${interimChunk} ${text}`.trim();
          }
        }

        finalBufferRef.current = finalChunk;
        const combined = `${finalChunk} ${interimChunk}`.trim();
        latestBufferRef.current = combined;
        setTranscript(combined);
      };

      recognition.onerror = (event) => {
        if (event.error === 'aborted') {
          return;
        }

        if (
          (event.error === 'network' ||
            event.error === 'service-not-allowed' ||
            event.error === 'language-not-supported' ||
            event.error === 'not-allowed') &&
          hasMediaRecorderSupport()
        ) {
          speechBlockedRef.current = true;
          recognition.onstart = null;
          recognition.onresult = null;
          recognition.onerror = null;
          recognition.onend = null;
          try {
            recognition.abort();
          } catch {
            // Ignore
          }
          recognitionRef.current = null;
          void startMediaRecorder(targetLang);
          return;
        }

        hadSpeechErrorRef.current = true;
        setError(mapSpeechError(event.error, voiceErrorsRef.current));
      };

      recognition.onend = () => {
        recognitionRef.current = null;
        setListening(false);
        const captured = (finalBufferRef.current || latestBufferRef.current).trim();
        if (captured) {
          onCompleteRef.current(captured);
        } else if (!hadSpeechErrorRef.current) {
          setError(voiceErrorsRef.current.noSpeech);
        }
      };

      recognitionRef.current = recognition;
      try {
        recognition.start();
      } catch {
        recognitionRef.current = null;
        if (hasMediaRecorderSupport()) {
          speechBlockedRef.current = true;
          void startMediaRecorder(targetLang);
        } else {
          setListening(false);
          setError(voiceErrorsRef.current.startFailed);
        }
      }
    },
    [cleanupAll, language, startMediaRecorder]
  );

  return {
    supported,
    language,
    setLanguage,
    mode,
    listening,
    transcribing,
    transcript,
    error,
    clearError: () => setError(null),
    startListening,
    stopListening,
  };
}
