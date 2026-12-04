# Dashboard reference redesign and official seal

**November 27, 2026. Deployed to Preview. Production unchanged. Nothing committed.**

This pass supersedes the look described in [UI_GUIDE_ALIGNMENT_AND_FIXES.md](UI_GUIDE_ALIGNMENT_AND_FIXES.md). It keeps that pass's behaviour: section filters, lifecycle colors, reduced motion, adaptive actions and Queue at a glance.

## Request

The user supplied three dashboard references and asked for the interface to look like them, for imperfections to be fixed, and for the official CAS seal to be used as the logo. The user also shared two screenshots of a double border on the Admin tools cards. The common traits of the references:
- a dark icon rail and one rounded canvas on a soft sage backdrop
- large display titles
- pill tabs and pill buttons
- a single headline card split into segments
- mixed-size bento cards, including one bold highlight card
- link tiles with an arrow
- lists with colored initials

Only appearance and layout changed. No route, query, permission, business rule, backend or database changed.

## Defects fixed

| Report or finding | Cause | Fix |
|---|---|---|
| Admin tools cards showed a double border and a sliver below (user screenshots) | `DashboardActionCard` drew an outline on every focus, including mouse clicks, 2 px outside the card. Hover also recolored the inner card's border and lifted it 2 px. | The tile is now one bordered surface. Hover changes only its fill and the arrow. Keyboard focus uses the global `:focus-visible` ring, so a click never adds an outline. |
| Landing role cards had the same click outline | Same pattern in `RoleOptionCard` | Same fix |
| Admin overview repeated its numbers in three places | Metric cards, a Service activity card and an Account overview card showed the same counts | One segmented stats card, a Recently registered list and one highlight card |
| Staff home ended with a status overview that repeated the metric row | Duplicate summary | Removed; the segmented card links to the queue |
| Faculty home: the "Today" header link did nothing | `onAction={() => {}}` | It is now a description; the schedule view uses the shared pill filter |
| The Management tab bar was wider than the content beneath it | `width: 100%` plus side margins | Pill tabs inside the content width |
| Roles shown in lower case ("super admin") on the admin overview | `role.replace('_', ' ')` | Named roles: Student, Faculty, CAS staff, Administrator |
| Admin overview hid query failures | Errors were not checked | An error notice with Retry |
| Calendar day numbers fell back to a monospaced look | Tabular figures in Public Sans | Display face without tabular figures |
| Documents empty state said "Tap the plus button" | The button is labelled "New request" | Copy matches the button |
| Profile actions did not match the other buttons | Custom flat rectangles | Shared pill `ActionButton`s (secondary and danger) |
| Pages started at different heights | Each page set its own top padding (0 to 32 px) | 8 px everywhere; the top bar provides the rest |

## Design

**Frame (desktop, 980 px and wider):**
- Each tab screen is a rounded canvas (radius 28) on a sage backdrop, set through `sceneStyle`.
- The CAS ink rail floats to its left with the seal, grouped links and the account.
- From 1280 px the rail shows labels. Between 980 and 1279 px it starts as icons with tooltips. People can expand or collapse it with the top-bar button.
- The top bar sits on the canvas and shows the college, the workspace, theme, inbox and profile.

**Frame (phones):**
- A slim top bar shows the seal and name, and grows into the notch area.
- The bottom dock is ink with a white pill for the active tab.

**Seal:**
- `SealMark` always draws the seal on a white disc, so it reads on ink and in dark mode.
- It appears on:
  - the rail
  - the phone top bar
  - the landing brand panel
  - the login, registration and verification screens
  - the favicon, PWA icons (192, 512, maskable) and Apple touch icon
- Sizes were rendered from the supplied 8149 px file with progressive downscaling. The source corners are transparent.

**Type:** Albert Sans for titles and figures, and Public Sans for interface text. `--font-serif` now aliases the display face, so older serif styles follow it. Newsreader is no longer loaded.

**Color tokens:**
- Backdrop sage `#C4D0C7`, canvas `#F0F3F0`, cards white, ink `#0F2B37`, teal `#0A7A72`.
- Seal sun `#F6D24E` (dark mode `#E2BE3C`) with dedicated dark text.
- Rail tokens for the navigation, and mint and sky tints.

**Radius:** chip 8 < control 12 < tile 16 < card 22 < canvas 28. Buttons, tabs, search fields and badges are pills.

**Components:**
- `StatStrip`: one card split into equal segments. On phones it uses two columns, and an odd last item spans the row.
- `Avatar`: initials, with a tint derived from the name.
- `SurfaceCard tone`: `sun`, `mint`, `sky`, `muted`.
- Reworked `DashboardActionCard`: icon, arrow, title and help text.
- `AuthFrame`: frames the sign-in pages on desktop.

**One highlight per screen:**
- Staff: requests waiting for a staff response, with the oldest reference and an Open advising queue button.
- Administrator: requests waiting to be opened.
- Student: the wait estimate, still labelled as an estimate.
- Landing: the request lifecycle.

All figures come from the existing queries.

## Files

- **Created:**
  - `Frontend/src/components/auth/auth-frame.tsx`
  - `Frontend/assets/images/cas-seal.png`
  - `Frontend/public/icons/cas-seal-192.png`, `Frontend/public/icons/cas-seal-512.png`, `Frontend/public/icons/cas-seal-maskable-512.png`
  - `Frontend/public/apple-touch-icon.png`
  - `Frontend/public/fonts/albert-sans-latin.woff2`
- **Replaced:** `Frontend/assets/images/favicon.png`, now the seal.
- **Modified:**
  - Tokens, global styles and web metadata: `constants/theme.ts`, `global.css`, `public/index.html`, `public/manifest.json`, `public/fonts/LICENSE.txt`
  - Shell: `components/app-tabs.web.tsx`
  - Shared UI: `components/ui/academic-ui.tsx`, `components/dashboard/dashboard-primitives.tsx`
  - Home dashboards: `components/dashboard/staff-dashboard.tsx`, `admin-dashboard-home.tsx`, `student-dashboard.tsx`, `faculty-dashboard.tsx`
  - Other components: `components/tickets/queue-estimate-card.tsx`
  - Sign-in: `components/auth/auth-landing-screen.tsx`, `login-screen.tsx`, `register-screen.tsx`, `verification-pending-screen.tsx`
  - Screens: `app/admin.tsx`, `app/tickets.tsx`, `app/documents.tsx`, `app/profile.tsx`, `app/calendar.tsx`, `app/explore.tsx`, `app/notifications.tsx`

## Validation

| Check | Result |
|---|---|
| Frontend `tsc --noEmit` | Pass |
| Frontend `expo lint` | Pass, 0 problems |
| `expo export --platform web` | Pass |
| WCAG contrast of the new pairs: 20 pairs in both themes (sun text, rail text, secondary and tertiary text, teal links) | All at least 4.5:1; lowest 4.65:1 (teal on canvas) |
| Signed-in headless screenshots, reviewed by eye | Landing at 1440 and 390 px; login in light and dark; staff home light and dark at 1440 px; staff home at 1180 px with the icon rail and tooltip; staff home and queue at 390 px; staff Management queue; student home light at 1440 px and light and dark at 390 px; Updates, My requests, Documents, Calendar, Profile, Ask CAS AI and FAQ (dark) |
| Live Preview | Index, seal, icons, font, manifest and favicon return 200. Bundle has the backend alias and the new screens, and no service-role marker. |

**Not verified:**
- The administrator overview was not seen signed in, because there is no administrator test account. The faculty home was not opened either. Both compile and use the same components.
- Screen-reader pass.
- Real-device Safari, including the notch inset on the phone top bar.
- Native builds. Native app icons were not changed, because they need adaptive and monochrome variants.

## Deployment and rollback

- **Preview:** `cas-assist-gmb1gi57c-nerkynerk.vercel.app` (`dpl_4B1HwmJFtuqjDUzK6pecL1LuXJR1`), behind `cas-assist-git-octup-safe-enhancements-nerkynerk.vercel.app`.
- **Rollback to the guide-alignment version:** `vercel alias set cas-assist-n9afz3r1i-nerkynerk.vercel.app cas-assist-git-octup-safe-enhancements-nerkynerk.vercel.app`
