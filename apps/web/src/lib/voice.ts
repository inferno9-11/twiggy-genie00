export interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

export interface SpeechRecognitionResultLike extends ArrayLike<SpeechRecognitionAlternativeLike> {
  isFinal?: boolean;
}

export interface SpeechRecognitionEventLike {
  resultIndex?: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

export interface SpeechRecognitionErrorEventLike {
  error: string;
}

export interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export type SpeechRecognitionConstructor = new () => SpeechRecognitionInstance;

export interface SpeechSynthesisLike {
  speaking: boolean;
  speak: (utterance: SpeechSynthesisUtterance) => void;
  cancel: () => void;
}

export interface VoiceSupport {
  recognition: boolean;
  synthesis: boolean;
}

export function getSpeechRecognitionConstructor(
  win: Record<string, unknown> | undefined = typeof window !== "undefined"
    ? (window as unknown as Record<string, unknown>)
    : undefined
): SpeechRecognitionConstructor | null {
  if (!win) return null;
  const ctor = win.SpeechRecognition ?? win.webkitSpeechRecognition;
  return typeof ctor === "function" ? (ctor as SpeechRecognitionConstructor) : null;
}

export function getVoiceSupport(
  win: Record<string, unknown> | undefined = typeof window !== "undefined"
    ? (window as unknown as Record<string, unknown>)
    : undefined
): VoiceSupport {
  if (!win) {
    return { recognition: false, synthesis: false };
  }
  return {
    recognition: getSpeechRecognitionConstructor(win) !== null,
    synthesis: "speechSynthesis" in win && win.speechSynthesis !== undefined
  };
}

export function formatSpeechText(markdownText: string): string {
  return markdownText
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[*_~#>]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function mapSpeechError(errorCode: string): string {
  switch (errorCode) {
    case "not-allowed":
    case "service-not-allowed":
      return "Microphone permission was denied. Allow microphone access in your browser settings or type your request.";
    case "no-speech":
      return "No speech was detected. Please try speaking again.";
    case "audio-capture":
      return "No microphone was found on this device.";
    case "network":
      return "Speech recognition network error. Please try again.";
    default:
      return `Voice recognition error (${errorCode}). You can still type your request.`;
  }
}

export function composeVoiceInput(baseText: string, voiceTranscript: string): string {
  const base = baseText.replace(/\s+/g, " ").trim();
  const voice = voiceTranscript.replace(/\s+/g, " ").trim();
  if (!voice) return base;
  if (!base) return voice;
  return `${base} ${voice}`;
}

export function startVoiceRecognition(params: {
  ctor: SpeechRecognitionConstructor;
  onTranscript: (text: string) => void;
  onError: (message: string) => void;
  onEnd: () => void;
  lang?: string;
}): SpeechRecognitionInstance {
  const recognition = new params.ctor();
  recognition.lang = params.lang ?? "en-IN";
  recognition.interimResults = false;
  recognition.continuous = false;
  recognition.maxAlternatives = 1;

  let committedFinalTranscript = "";

  recognition.onresult = (event) => {
    const finalParts: string[] = [];
    for (let i = 0; i < event.results.length; i += 1) {
      const result = event.results[i];
      if (!result || result.isFinal === false) {
        continue;
      }
      const alt = result[0]?.transcript;
      if (alt) {
        const normalized = alt.replace(/\s+/g, " ").trim();
        if (normalized) {
          finalParts.push(normalized);
        }
      }
    }

    const finalTranscript = finalParts.join(" ").replace(/\s+/g, " ").trim();
    if (!finalTranscript || finalTranscript === committedFinalTranscript) {
      return;
    }

    committedFinalTranscript = finalTranscript;
    params.onTranscript(finalTranscript);
  };

  recognition.onerror = (event) => {
    params.onError(mapSpeechError(event.error));
  };

  recognition.onend = () => {
    params.onEnd();
  };

  recognition.start();
  return recognition;
}

export function speakCompletedText(params: {
  text: string;
  synthesis: SpeechSynthesisLike | undefined;
  utteranceCtor?: typeof SpeechSynthesisUtterance;
  onStart?: () => void;
  onEnd?: () => void;
}): boolean {
  const cleaned = formatSpeechText(params.text);
  if (!cleaned || !params.synthesis) {
    return false;
  }

  const UtteranceClass =
    params.utteranceCtor ??
    (typeof SpeechSynthesisUtterance !== "undefined" ? SpeechSynthesisUtterance : undefined);
  if (!UtteranceClass) {
    return false;
  }

  params.synthesis.cancel();
  const utterance = new UtteranceClass(cleaned);
  utterance.lang = "en-IN";
  utterance.rate = 1;
  utterance.onstart = () => params.onStart?.();
  utterance.onend = () => params.onEnd?.();
  utterance.onerror = () => params.onEnd?.();

  params.onStart?.();
  params.synthesis.speak(utterance);
  return true;
}
