# Email templates

The emails are sent through Resend templates. These files are copies of what is published there,
so the design is versioned with the code. If you change one, update it in Resend too and publish it.

| File | Resend alias | Used for |
|------|--------------|----------|
| `notification.html` | `tashmak-notification` | Every job email (assigned, design changes, ready for production, quality check, rework, ...) |
| `reset-code.html` | `tashmak-reset-code` | Password reset codes |

The job email copy (headline, intro, button) lives in `lib/email.ts`. Which emails are sent is chosen in
Settings → Notifications; the list of events is in `lib/emailEvents.ts`.

Variables use Resend's `{{{NAME}}}` syntax and are inserted as raw HTML, so `lib/email.ts` escapes every value.
`DETAILS_HTML` and `NOTE_HTML` are pre-rendered rows and must stay under Resend's 2000-character limit per variable.

The plain-text part of `tashmak-notification` is set by hand in Resend (no `DETAILS_HTML`/`NOTE_HTML`), because the
auto-generated text would show raw HTML.

The older templates (`job-assignment-notification`, `job-completion-notice`, `password-reset`) are no longer used by
the app. They are left in Resend as a fallback and can be deleted once the new ones have run for a while.
