import { describe, expect, it, vi } from "vitest";
import {
  composeVoiceInput,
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

  it("ignores interim events, does not concatenate hypotheses, and commits final result once", () => {
    const instanceRef: Record<string, unknown> = {
      start: vi.fn(),
      stop: vi.fn()
    };
    const MockCtor = function () {
      return instanceRef;
    } as unknown as SpeechRecognitionConstructor;

    const onTranscript = vi.fn();
    startVoiceRecognition({
      ctor: MockCtor,
      onTranscript,
      onError: vi.fn(),
      onEnd: vi.fn()
    });

    expect(instanceRef.continuous).toBe(false);
    expect(instanceRef.interimResults).toBe(false);
    expect(instanceRef.maxAlternatives).toBe(1);

    const onResult = instanceRef.onresult as (e: unknown) => void;
    // Simulate interim results that some browsers emit
    onResult({ results: [Object.assign([{ transcript: "Veget" }], { isFinal: false })] });
    onResult({ results: [Object.assign([{ transcript: "Vegetarian" }], { isFinal: false })] });
    onResult({
      results: [Object.assign([{ transcript: "Vegetarian restaurants" }], { isFinal: false })]
    });
    expect(onTranscript).not.toHaveBeenCalled();

    // Final result arrives
    onResult({
      results: [
        Object.assign([{ transcript: "Find  vegetarian   restaurants in Pune." }], {
          isFinal: true
        })
      ]
    });
    // Duplicate final event should not fire again
    onResult({
      results: [
        Object.assign([{ transcript: "Find  vegetarian   restaurants in Pune." }], {
          isFinal: true
        })
      ]
    });

    expect(onTranscript).toHaveBeenCalledTimes(1);
    expect(onTranscript).toHaveBeenCalledWith("Find vegetarian restaurants in Pune.");
  });

  it("preserves legitimate repeated words in a spoken sentence and resets on a new session", () => {
    const instances: Array<Record<string, unknown>> = [];
    const MockCtor = function () {
      const inst: Record<string, unknown> = { start: vi.fn(), stop: vi.fn() };
      instances.push(inst);
      return inst;
    } as unknown as SpeechRecognitionConstructor;

    const onTranscript1 = vi.fn();
    startVoiceRecognition({
      ctor: MockCtor,
      onTranscript: onTranscript1,
      onError: vi.fn(),
      onEnd: vi.fn()
    });

    (instances[0]!.onresult as (e: unknown) => void)({
      results: [Object.assign([{ transcript: "two paneer and two roti" }], { isFinal: true })]
    });
    expect(onTranscript1).toHaveBeenCalledWith("two paneer and two roti");

    const onTranscript2 = vi.fn();
    startVoiceRecognition({
      ctor: MockCtor,
      onTranscript: onTranscript2,
      onError: vi.fn(),
      onEnd: vi.fn()
    });

    // Empty or failed recognition does not emit transcript
    (instances[1]!.onresult as (e: unknown) => void)({
      results: [Object.assign([{ transcript: "   " }], { isFinal: true })]
    });
    expect(onTranscript2).not.toHaveBeenCalled();

    (instances[1]!.onresult as (e: unknown) => void)({
      results: [Object.assign([{ transcript: "Show me my cart" }], { isFinal: true })]
    });
    expect(onTranscript2).toHaveBeenCalledTimes(1);
    expect(onTranscript2).toHaveBeenCalledWith("Show me my cart");
  });

  it("composeVoiceInput preserves user-typed prefix without duplicating", () => {
    expect(composeVoiceInput("", "Find vegetarian restaurants in Pune.")).toBe(
      "Find vegetarian restaurants in Pune."
    );
    expect(composeVoiceInput("Please", "Find vegetarian restaurants in Pune.")).toBe(
      "Please Find vegetarian restaurants in Pune."
    );
    expect(composeVoiceInput("Already typed", "")).toBe("Already typed");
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
