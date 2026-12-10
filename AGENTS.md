# Project engineering rules

- Use `src/lib/securityOutput.ts` for browser HTML and CSV escaping so output protections stay consistent across pages.
- Keep public Watch section visibility in `src/lib/watchVisibility.ts` so the live-status and posted-link rule is independently testable.
- Store the quick announcement as one fixed-ID `media_content` record and share it through a query hook; existing Media/IT publishing policies enforce edits, while refetches and live updates keep navigation current.