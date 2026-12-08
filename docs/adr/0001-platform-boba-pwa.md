# ADR 0001: Build physio as a Boba PWA with a shared pure-TypeScript core

Date: 2026-12-08 · Status: proposed

## Context

The app must work offline, talk to Arduino/ESP32 sensors, let an LLM call
deterministic tools, avoid vendor lock-in, and be governed by agentic-uplift.
Candidates: a Boba PWA; a SwiftUI macOS app; a Tauri or Electron desktop app.

Facts that decide it:

- Web Serial is in Chromium (since v89) and Firefox 151 (2026); Web Bluetooth
  is in Chromium desktop and Android. Safari supports neither.
- agentic-uplift's proof gate supports TS/JS, Python, Go and Rust; Swift is
  not listed.
- Boba ships a service worker, a web manifest and an MCP-capable CLI; the
  latex-emulator repo already runs a Boba PWA offline with IndexedDB storage
  and a bring-your-own-model assistant (including local llama.cpp).
- Node runs TypeScript directly, so one implementation can serve the browser,
  the CLI, the MCP server and the tests.
- iPhone apps outside the App Store need developer registration.

## Decision

Build a Boba PWA. Chromium desktop is the reference browser. Put all
deterministic logic in a pure TS core (no DOM) used by the app's worker, the
Node CLI and the MCP server.

## Consequences

- Works on macOS, Windows, Linux, ChromeOS and Android (Chrome); no Apple
  dependency.
- iOS cannot talk to sensors; it can still view reports and answer
  questionnaires. If native access is needed later, wrap the same core in
  Tauri (Rust, supported by the proof gate) rather than starting a Swift
  codebase.
- Firefox users get serial devices but not BLE; the app detects support and
  says which transport is available.
- One language for app, CLI, firmware tooling scripts and tests (firmware
  itself is Arduino C++).
