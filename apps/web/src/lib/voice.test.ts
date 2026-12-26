import { describe, expect, it, vi } from "vitest";
import {
  formatSpeechText,
  getVoiceSupport,
  mapSpeechError,
  speakCompletedText,
  startVoiceRecognition,
  type SpeechRecognitionConstructor,
  type SpeechSynthesisLike
} from "./voice.js";

describe("voice support detection and sanitization", () => {
  it("detects SpeechRecognition, webkitSpeechRecognition, and speechSynthesis", () => {
    expect(getVoiceSupport({})).toEqual({ recognition: false, synthesis: false });
    expect(
      getVoiceSupport({
        webkitSpeechRecognition: function () {},
        speechSynthesis: {}
      })
    ).toEqual({ recognition: true, synthesis: true });
  });

  it("strips markdown formatting for natural speech synthesis", () => {
    const cleaned = formatSpeechText(
      "### Order Summary\n**Masala Kitchen 17** (`R017`) — Total: ₹383. [Track](https://example.com)"
    );
    expect(cleaned).toBe("Order Summary Masala Kitchen 17 (R017) — Total: ₹383. Track");
  });

  it("maps microphone permission denial to a clear user message", () => {
    expect(mapSpeechError("not-allowed")).toContain("Microphone permission was denied");
    expect(mapSpeechError("no-speech")).toContain("No speech was detected");
  });
});

describe("startVoiceRecognition", () => {
  it("captures transcript into callback and handles permission errors", () => {
    const instanceRef: Record<string, unknown> = {
      start: vi.fn(),
      stop: vi.fn()
    };
    const MockCtor = function () {
      return instanceRef;
    } as unknown as SpeechRecognitionConstructor;

    const onTranscript = vi.fn();
    const onError = vi.fn();
    const onEnd = vi.fn();

    startVoiceRecognition({
      ctor: MockCtor,
      onTranscript,
      onError,
      onEnd
    });

    (instanceRef.onresult as (e: unknown) => void)({
      results: [[{ transcript: "Find vegetarian restaurants in Pune" }]]
    });
    expect(onTranscript).toHaveBeenCalledWith("Find vegetarian restaurants in Pune");

    (instanceRef.onerror as (e: unknown) => void)({ error: "not-allowed" });
    expect(onError).toHaveBeenCalledWith(expect.stringContaining("Microphone permission was denied"));

    (instanceRef.onend as () => void)();
    expect(onEnd).toHaveBeenCalledTimes(1);
  });
});

describe("speakCompletedText", () => {
  it("speaks completed text and supports cancellation", () => {
    const speak = vi.fn();
    const cancel = vi.fn();
    const synthesis: SpeechSynthesisLike = {
      speaking: true,
      speak,
      cancel
    };

    class MockUtterance {
      text: string;
      lang = "";
      rate = 1;
      onstart: (() => void) | null = null;
      onend: (() => void) | null = null;
      onerror: (() => void) | null = null;
      constructor(text: string) {
        this.text = text;
      }
    }

    const onStart = vi.fn();
    const started = speakCompletedText({
      text: "**Order placed!**",
      synthesis,
      utteranceCtor: MockUtterance as unknown as typeof SpeechSynthesisUtterance,
      onStart
    });

    expect(started).toBe(true);
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(speak).toHaveBeenCalledTimes(1);
    expect(onStart).toHaveBeenCalledTimes(1);
  });

  it("returns false gracefully when speechSynthesis is unavailable", () => {
    expect(
      speakCompletedText({
        text: "Hello",
        synthesis: undefined
      })
    ).toBe(false);
  });
});
