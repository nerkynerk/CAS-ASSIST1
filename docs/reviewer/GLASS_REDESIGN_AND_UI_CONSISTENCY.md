# Glass redesign and UI consistency fixes

**November 26, 2026. Deployed to Preview. Production unchanged.**

## Request

The user reported doubled, misaligned text-field borders (the sign-in email field) and other UI inconsistencies. They asked for a glassmorphism look in place of the previous flat design, explicitly setting aside `DESIGN.md`, and for the improvements to be deployed.

## Root cause of the doubled border

`Frontend/src/global.css` drew a 2px `:focus-visible` outline with a 2px offset on every focused element, including the bare `<input>` inside each field shell. It also forced `border-radius: 6px` on whatever had focus. The shell drew its own teal border, so a second, offset rectangle with a different radius appeared around the text area.

**Fix:**
- The global rule no longer changes an element's radius.
- Bare `input` and `textarea` elements draw no outline; the field shell draws the single border and a soft focus ring.
- Browser autofill no longer paints a second box inside the field.

Verified in a headless browser: the focused email field reports `outline-style: none` and shows one ring, in both themes.

## Other inconsistencies fixed

| Problem | Fix |
|---|---|
| Nine hand-built search boxes, each styled differently | New shared `SearchField` (icon, clear button, focus ring) used on Requests, Updates, Documents, FAQ and five admin tabs |
| Raw inputs with their own borders (announcement form, document note, profile name, faculty room change, document purpose) | Replaced with the shared `TextField` |
| Dark mode: active filter chips applied a static ink background after the theme color, giving dark text on ink | Chips use the theme primary with the matching on-primary text; inactive chips use the glass control style |
| White text and icons hard-coded on primary buttons (unreadable on the mint dark-mode primary) | One-off buttons replaced with `ActionButton`; remaining icons use the on-primary color |
| "New document request" button drew a white icon on a nearly transparent fill, so it was invisible on the light header | Replaced with a labelled `ActionButton` |
| About 220 text styles had no font family and fell back to the system font (Segoe UI or San Francisco) | Public Sans set explicitly; two headline modifiers restored to the serif |
| Mixed Title Case and sentence case | Sentence case throughout; the four research status names keep their exact capitalization |
| Admin metric panels taller than their content | Panels lay out by width |
| Top bar read "cas office staff workspace" | Role names for running text keep the CAS acronym |

## Visual direction

The concept is a frosted service window: the CAS office window, made digital.

**Backdrop and panes:**
- Pages sit over a fixed light field: teal from the upper left, dusk blue from the right, and a pale glacier wash from below.
- A faint ruled grid lies behind the panes. It blurs away under each pane, which is what makes the frosting legible.
- Panes are translucent white (dark: translucent ink) with a 20px backdrop blur, a fine grain, a top-edge highlight and a soft ink-tinted shadow.

**Chrome:** the sidebar, top bar and mobile dock float as raised panes inset 12px from the viewport edge.

**Controls:**
- Fields are recessed wells with an inset shadow.
- Primary buttons carry a light top sheen.

**Tokens and access:**
- Radius scale: chip 8, control 12, card 18, panel 24.
- Text keeps WCAG AA contrast: panes are at least 54% opaque, and secondary and tertiary text were darkened.
- `prefers-reduced-transparency` hides the grid.
- Native platforms get the flat canvas and solid-tinted panes, with no blur.

## Files

- **Tokens and global styles:** `Frontend/src/constants/theme.ts`, `Frontend/src/global.css`, `Frontend/public/index.html` (theme colors).
- **Shared components:** `Frontend/src/components/ui/academic-ui.tsx`.
  - New: `glass()`, `fieldWell()`, `SearchField`.
  - Restyled: `SurfaceCard`, `TextField`, `ActionButton`, `IconButton`, `FilterChips`, `Notice`, the status badge, the Lifecycle Rail halo and the chat button.
- **Shell:** `Frontend/src/components/app-tabs.web.tsx`.
- **Screens:**
  - Admin and management: `admin.tsx`, `system-analytics-screen.tsx`, `admin-dashboard-home.tsx`, `staff-dashboard.tsx`.
  - Student and faculty: `documents.tsx`, `explore.tsx`, `tickets.tsx`, `profile.tsx`, `chatbot.tsx`, `faq-screen.tsx`, `faculty-dashboard.tsx`.
  - Sign-in and entry: `auth-landing-screen.tsx`, `login-screen.tsx`, `register-screen.tsx`, `verification-pending-screen.tsx`.
  - Shell and error states: `_layout.tsx`, `role-guard.tsx`, `authenticated-error-boundary.tsx`.

No backend, database, route, permission or business-rule change. Status labels, transitions and data queries are untouched.

## Validation

| Check | Result |
|---|---|
| Frontend `tsc --noEmit` | Pass |
| Frontend `expo lint` | Pass, 0 problems |
| `expo export --platform web` | Pass |
| Local screenshots: landing, sign-in with focused field (light and dark), student home (light and dark), new request form, staff queue, phone home and AI chat | Reviewed |
| Preview bundle | Uses the backend alias; old backend absent; no service-role marker |
| Preview alias, backend CORS preflight, backend health | 200, 204, 200 |
| Hosted render (DOM dump) | Landing content present |

**Not verified:**
- Screen-reader pass and real-device Safari performance with many blurred panes.
- Native iOS and Android builds.

## Deployment

- **Frontend Preview:**
  - Deployment `cas-assist-pdsjchfhw-nerkynerk.vercel.app` (`dpl_BfQ6NERGq8ggBFqViuS2bMqYgZE7`), now behind `cas-assist-git-octup-safe-enhancements-nerkynerk.vercel.app`.
  - Built from a staged copy with the branch-scoped Preview settings and the backend alias as API origin.
- **Production:** unchanged.

## Rollback

`vercel alias set cas-assist-1vyh24s5g-nerkynerk.vercel.app cas-assist-git-octup-safe-enhancements-nerkynerk.vercel.app`

## Follow-up: overlapping screens (same day)

**Reported:** after visiting New advising request and then opening Inbox, both screens showed at once.

**Cause:**
- On web, the tab navigator keeps visited screens mounted underneath the active one (`zIndex: -1`).
- It relied on each screen's opaque background to cover them.
- The glass redesign made page backgrounds transparent, so earlier screens showed through.

**Fix:** `Frontend/src/components/app-tabs.web.tsx` hides unfocused scenes with `visibility: hidden` and `pointer-events: none`.
- Their scroll position and form state are kept.
- They also leave the keyboard tab order and the accessibility tree. Before the redesign, hidden screens could still receive keyboard focus.

**Verified** with in-app navigation in a signed-in headless browser:
- Desktop: request form → Inbox → My requests → Home → Inbox.
- Phone: request form → Inbox → Updates → Home.
- After each switch, only the active screen's headings are visible.
- The request form kept its state when reopened.
- `tsc` and `expo lint` pass.

**Deployment:**
- Frontend Preview `cas-assist-71n16t47x-nerkynerk.vercel.app` (`dpl_8Wi88gNVjTFUmUeW5krRSgv2YwJm`) now sits behind the branch alias.
- The hosted bundle contains the fix and uses the backend alias.

**Rollback:** `vercel alias set cas-assist-pdsjchfhw-nerkynerk.vercel.app cas-assist-git-octup-safe-enhancements-nerkynerk.vercel.app`. That build has the overlap bug; `cas-assist-1vyh24s5g` is the pre-glass design.
