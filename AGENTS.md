# Project engineering rules

- Use `src/lib/securityOutput.ts` for browser HTML and CSV escaping so output protections stay consistent across pages.
- Keep public Watch section visibility in `src/lib/watchVisibility.ts` so the live-status and posted-link rule is independently testable.