# Twiggy Genie — Voice Ordering Guide

## Overview

Twiggy Genie includes hands-free **Voice Ordering** in the web chat workspace (`apps/web`) using the browser's native **Web Speech API** (`SpeechRecognition` / `webkitSpeechRecognition` for speech-to-text and `speechSynthesis` for spoken replies).

## User Flow

1. Click the **Microphone (`Mic`)** button next to the chat input.
2. Grant microphone permission when prompted by the browser.
3. Speak a request (e.g., *"Find me a vegetarian restaurant in Pune and order something spicy under 300 rupees without peanuts"*).
4. Recognized text is inserted directly into the chat input box so you can review or edit it before clicking **Send**.
5. Genie processes the request through the same `/api/chat` -> Gemini -> Remote MCP Server -> Commerce API pipeline.
6. Once the assistant finishes streaming its response, Genie reads the completed message aloud (if **Voice Reply** is enabled).
7. Explicit approval (e.g., *"Yes, place the order"*) is still required before `place_order` executes.

## Controls & Safety

- **Edit-before-send**: Speech recognition populates the text input rather than auto-submitting, preventing accidental orders.
- **Voice Reply toggle**: Users can mute/unmute spoken responses at any time (`Voice Reply: On` / `Off`).
- **Stop Speaking button**: Immediately cancels `speechSynthesis` playback while speaking.
- **Completed-message speech only**: Individual streaming tokens are never spoken; only the final completed assistant reply is synthesized.
- **Guardrails & secrets**: Zero API keys are exposed to the browser; all diet, allergen, budget, and confirmation guardrails remain enforced server-side.

## Browser Support & Limitations

- **Supported**: Desktop and Android Chrome, Microsoft Edge, and Safari (where `SpeechRecognition` or `webkitSpeechRecognition` and `speechSynthesis` are available).
- **Unsupported browsers / denied permissions**: Firefox and some headless/embedded browsers do not implement `SpeechRecognition`. When unavailable or when microphone permission is denied, Genie displays a clear fallback message and normal text chat continues unaffected.
