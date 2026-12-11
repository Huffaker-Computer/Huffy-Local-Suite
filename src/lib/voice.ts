export function speechRecognitionSupported(): boolean {
  return typeof window !== "undefined" && ("SpeechRecognition" in window || "webkitSpeechRecognition" in window);
}

export function speechSynthesisSupported(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}

function getRecognitionCtor(): (new () => SpeechRecognitionLike) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as Record<string, unknown>;
  const ctor = (w["SpeechRecognition"] ?? w["webkitSpeechRecognition"]) as (new () => SpeechRecognitionLike) | undefined;
  return ctor ?? null;
}

export class VoiceInput {
  private recognition: SpeechRecognitionLike | null = null;

  start(onText: (text: string, isFinal: boolean) => void, onError?: (err: string) => void): boolean {
    const Ctor = getRecognitionCtor();
    if (!Ctor) { onError?.("Speech recognition is not supported in this environment"); return false; }
    this.recognition = new Ctor();
    this.recognition.lang = navigator.language || "en-US";
    this.recognition.interimResults = true;
    this.recognition.continuous = true;
    this.recognition.onresult = (e) => {
      for (let i = 0; i < e.results.length; i++) {
        const result = e.results[i];
        const alt = result?.[0];
        if (alt) onText(alt.transcript, i === e.results.length - 1);
      }
    };
    this.recognition.onerror = (e) => onError?.(e.error);
    try { this.recognition.start(); return true; } catch (err) { onError?.(String(err)); return false; }
  }

  stop(): void {
    try { this.recognition?.stop(); } catch { /* noop */ }
    this.recognition = null;
  }
}

export function speakText(text: string): void {
  if (!speechSynthesisSupported()) return;
  window.speechSynthesis.cancel();
  const clean = text.replace(/```[\s\S]*?```/g, "").replace(/[#>*_`]/g, "").trim();
  if (!clean) return;
  const utter = new SpeechSynthesisUtterance(clean.slice(0, 2000));
  utter.lang = navigator.language || "en-US";
  window.speechSynthesis.speak(utter);
}

export function stopSpeaking(): void {
  if (speechSynthesisSupported()) window.speechSynthesis.cancel();
}
