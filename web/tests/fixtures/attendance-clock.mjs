// Preloaded exclusively by the isolated Playwright server. Freeze the Next.js
// server's date alongside the browser's fixed time, without freezing timers.
import { mock } from "node:test";
mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-19T12:00:00+07:00") });
