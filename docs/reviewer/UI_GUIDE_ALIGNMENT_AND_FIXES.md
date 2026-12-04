# UI guide alignment and fixes

**November 26, 2026. Deployed to Preview. Production unchanged.** This pass supersedes the glass look in [GLASS_REDESIGN_AND_UI_CONSISTENCY.md](GLASS_REDESIGN_AND_UI_CONSISTENCY.md).

## Request

The user reported three bugs and asked to drop glassmorphism in favor of a supplied guide:

1. **Adaptive, intent-driven interfaces**
2. **Purposeful motion**
3. **Depth and selective translucency for hierarchy**
4. **Accessibility and frictionless flows**
5. **Data storytelling**

## Bugs fixed

| Report | Cause | Fix |
|---|---|---|
| Dark mode: the selected chip's text disappears (Updates, "All room changes") | The chip applied a static ink text color after the theme color, giving ink on ink | Updates uses the shared `FilterChips` (theme colors, check mark on the selected chip) |
| Selecting "Announcements" hid the other options | Filters for each section sat in global rows that appeared and disappeared with the type filter | Each section now carries its own controls: Room changes has its acknowledgement filter; Announcements has search and sort. The type filter shows counts. |
| The Documents status badges stayed on screen after returning to Home | Reanimated's web entrance animations set `visibility: initial`, which overrode the hidden state inherited from the inactive screen | Inactive tab screens now use `display: none`, which nothing inside can override |

## Further dark-mode defects found by an audit

A script listed every style with a hard-coded light color and no theme override. The following were fixed:
- **Admin:** the active tab label (ink on ink) and the tab divider.
- **Accounts:** the account initials (ink on dark).
- **AI chat:** the info banner and the "Thinking" bubble (white).
- **Error and success boxes:** on Admin, Documents, Profile and Updates; now the shared `Notice`.
- **Buttons:** profile "Save" and faculty "Publish notice" (white text on the mint dark-mode primary); now `ActionButton`.
- **Access restricted screen:** now themed.

## Guide alignment

- **Depth and translucency:**
  - Content uses solid, high-contrast surfaces with two elevation levels.
  - Translucency with blur is reserved for the floating top bar and phone dock.
  - The light field, grid and grain are removed.
- **Accessibility:**
  - Secondary text is `#43575D` and tertiary `#5A6C71` on white (about 7:1 and 5.5:1).
  - Inactive chips use ink text.
  - Selected chips show a check mark, so selection is not conveyed by color alone.
  - Labels are plural and correct, e.g. "For students, faculty, CAS staff, administrators" instead of "Facultys, Staffs".
- **Lifecycle colors:**
  - Submitted, Under Evaluation, Action Required and Resolved now use blue, teal, orange and a neutral gray.
  - The previous slate and teal failed color-vision separation (ΔE 2.7, deuteranopia).
  - The new set passes the dataviz validator on all pairs in both themes. Gray Resolved is intentionally achromatic, and its contrast is covered by visible labels.
- **Purposeful motion:**
  - Buttons and chips give 160 ms press and hover feedback (slight scale, deeper shadow on primary).
  - Tab changes fade in.
  - The fade and transitions are disabled when the system asks for reduced motion.
- **Adaptive:** when a request is in Action Required, the student Home header leads with "Open T-XXXX". "New request" becomes a secondary button.
- **Data storytelling:** the staff and administrator queue opens with "Queue at a glance" (`components/tickets/queue-composition.tsx`):
  - a one-sentence summary
  - a stacked bar of the four stages with hover details
  - a legend with counts

  Selecting a stage filters the queue and syncs the Status filter; selecting it again clears it.

## Files

- **Created:**
  - `Frontend/src/components/tickets/queue-composition.tsx`
  - `Frontend/src/lib/roles.ts`
- **Modified:**
  - Tokens and global styles: `constants/theme.ts`, `global.css`, `public/index.html`
  - Shared UI and shell: `components/ui/academic-ui.tsx` (`glass()` replaced by `material()`), `components/app-tabs.web.tsx`, `components/role-guard.tsx`
  - Screens: `app/explore.tsx`, `app/admin.tsx`, `app/documents.tsx`, `app/profile.tsx`, `app/chatbot.tsx`
  - Other components: `components/dashboard/student-dashboard.tsx`, `components/dashboard/faculty-dashboard.tsx`, `components/auth/auth-landing-screen.tsx`

No backend, database, permission or business-rule change.

## Validation

| Check | Result |
|---|---|
| Frontend `tsc --noEmit`, `expo lint` | Pass, 0 problems |
| `expo export --platform web` | Pass |
| Palette validator (light and dark, all pairs) | Pass except the intended neutral |
| Signed-in browser runs: dark Updates chip selection, Announcements filter, Documents to Home, staff queue filter and hover, phone Updates (dark) | Reviewed; only the active screen's headings are visible after each switch |
| Preview bundle | Backend alias present, old backend absent, no service-role marker, fixes present |

**Not verified:**
- Screen-reader pass.
- Real-device Safari.
- Native builds.
- The authenticated error boundary still uses light colors (class component; shown only after a crash).

## Deployment and rollback

- **Preview:** `cas-assist-n9afz3r1i-nerkynerk.vercel.app` (`dpl_9FaNUUepkpynrzYG6x3RiaTqDyhF`), behind `cas-assist-git-octup-safe-enhancements-nerkynerk.vercel.app`.
- **Rollback (glass version, with these bugs):** `vercel alias set cas-assist-71n16t47x-nerkynerk.vercel.app cas-assist-git-octup-safe-enhancements-nerkynerk.vercel.app`
