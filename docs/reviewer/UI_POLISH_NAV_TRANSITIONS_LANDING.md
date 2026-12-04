# UI polish: navigation highlight, transitions, redundant sections, landing page (November 29, 2026)

## 1. Enhancement implemented

The owner tested preview APK 1.0.4 and asked for these polish fixes:

1. **The nav bar selection highlight had inconsistent shapes.** Every dock and rail now uses the same pill. It is defined once as `NAV_PILL` (56 × 32, fully rounded) in `constants/theme.ts`. Before, the shapes were:
   - phone app: 56 × 32 pill
   - phone web: 52 × 30
   - desktop rail: a 12-radius rectangle when expanded and a 48 × 48 rounded square when collapsed

   The desktop rail now uses full pills: the whole row when expanded, and 56 × 40 when collapsed.
2. **Transition animation was inconsistent.**
   - Before: web cross-faded between tabs, but the phone app switched with no animation. Each card on the phone also slid up separately, at a different speed from the rest.
   - Now: every platform uses one transition, `TabTransition`, a 180 ms cross-fade. It is turned off when the system's reduced-motion setting is on.
   - The per-card slide-in is removed.
   - The landing page uses the same 180 ms fade, on native only. On web, Reanimated's entering animation could stop part-way and leave the page faded; this was seen in testing.
3. **Redundant sections across roles.** These sections only repeated the dock and rail:

   | Role | Removed | Why |
   |---|---|---|
   | Faculty | "More" section (Department updates, Academic calendar) | Both are dock and rail destinations; notices are now first on the page. |
   | Staff | "Manage queue" and "Post announcement" shortcuts; the second "Open advising queue" button on the yellow card | Both are header buttons on the same page. The remaining shortcuts (Rooms; Notices and room changes) are not in the phone dock. The section is renamed "Also in the office". |
   | Administrator | "Ticket operations" and "System analytics" tools; the second "Open advising queue" button on the yellow card | The queue is a header button, and Analytics is in the dock and rail. |
4. **The landing page had no clear design hierarchy or typography.**
   - **One headline.** The display headline is the largest text (34 phone, 52 desktop). The brand name is smaller: 30 on the desktop panel, and a compact 15 pt brand row on phones in place of the dark block.
   - **The role choice comes right after the headline,** under the label "Choose how you sign in". Each card has one icon, a 20 pt title, a description and a full-width pill button.
   - **Removed the "What you can do here" list.** It repeated the intro text and the role cards.
   - **Kept the request lifecycle card,** which covers the research-required four states. Its text now mentions the estimated wait.
   - **One trust note.** On desktop it sits in the brand panel; on phones it is at the bottom.

## 2. Research requirement addressed

- Base44 design consistency (AGENTS.md section 7): one consistent selection and motion pattern, and less duplicated navigation.
- Lifecycle visibility (four states) stays on the landing page.

## 3. Existing behaviour preserved

Every destination that was removed from a dashboard is still reachable from the dock, the rail or a header button on the same page. Routes, permissions, data queries and the database are unchanged. The reduced-motion preference is respected on every platform.

## 4. Files

| File | Change |
|---|---|
| `Frontend/src/constants/theme.ts` | New `NAV_PILL` and `TabTransition` |
| `Frontend/src/components/app-tabs.tsx` | Phone app dock uses `NAV_PILL` and an 11 pt label to match web; tab cross-fade with reduced-motion check |
| `Frontend/src/components/app-tabs.web.tsx` | Rail and phone web dock use the pill; shared transition |
| `Frontend/src/components/ui/academic-ui.tsx` | Removed the per-card slide-in on native |
| `Frontend/src/components/auth/auth-landing-screen.tsx` | Hierarchy and typography rewrite (see 1.4) |
| `Frontend/src/components/dashboard/faculty-dashboard.tsx`, `staff-dashboard.tsx`, `admin-dashboard-home.tsx` | Duplicate sections and buttons removed |
| `DESIGN.md` | Navigation highlight and motion rule |

## 5. Validation

| Check | Result |
|---|---|
| `npx tsc --noEmit` | Pass |
| `npm run lint` | Pass, 0 warnings |
| `npm run build:web` | Pass |
| Landing at 360 px and 1440 px (local web export) | Headline is dominant, the role choice is on the first phone screen, and the content is fully visible (no stuck fade) |
| Student Home at 390 px; staff Home at 1440 px (test accounts, hosted project) | Dock and rail pills have the same shape; the staff duplicates are gone |
| Phone app (native) | Not yet checked on a device. A new preview APK is needed. |
| Faculty and administrator dashboards | Typecheck and lint only. There is no faculty test account, and the administrator view was not signed in. |

## 6. Deployment (owner approved)

- **Test website (Preview):** `cas-assist-pk5yx03k2-nerkynerk.vercel.app` is now behind `cas-assist-git-octup-safe-enhancements-nerkynerk.vercel.app` (returns 200).
  - Signed in as the test student on the live alias: Home shows notices first, the rail pill and the profile photo. This also confirms O11 end to end.
  - The upload was a staged copy of 148 `Frontend/` files, with no environment files.
  - Production was not changed.
- **Rollback (website):** `vercel alias set cas-assist-gmb1gi57c-nerkynerk.vercel.app cas-assist-git-octup-safe-enhancements-nerkynerk.vercel.app`
- **Preview APK 1.0.5** (versionCode 6): EAS build `a007ddd7-e347-4e4d-befc-f819a4bb2faf` finished. It has the first landing revision, not the rebalanced one in section 8.
- **Push (O3):** after the FCM v1 key upload, the last two status-change notifications to the test student's Android device are recorded as `sent`. Earlier attempts failed with `InvalidCredentials`.

## 7. Risks and rollback

Low risk: the changes are visual and removals only. To roll back, revert the files above. Nothing in the database or hosted settings changed.

## 8. Landing rebalance (second owner request)

The owner said the landing page looked unbalanced: the dark panel was empty in the middle, and the yellow lifecycle block outweighed the role cards.

- **Desktop:** the dark panel now holds three things, top to bottom: the brand (56 px seal, name, two-line caption), the four request stages as a vertical numbered timeline, and the trust note. The canvas holds one left-aligned column, centred vertically: the 56 pt headline set on two even lines, an 18 pt intro, then the two role cards. The yellow block is removed.
- **Phone:** brand row, headline, intro and role cards, then the same timeline in a light card, then the trust note.
- The timeline uses the research-defined stage labels (STATUS_LABEL) and states that staff, not AI, make decisions.
- Checked at 360, 1440 and 1912 px in the local web export and on the live alias. Typecheck, lint and web build pass.
- **Deployed (owner approved):** Preview `cas-assist-am130bsdt-nerkynerk.vercel.app` is now behind the test alias. Rollback: `vercel alias set cas-assist-pk5yx03k2-nerkynerk.vercel.app cas-assist-git-octup-safe-enhancements-nerkynerk.vercel.app`.
- **Preview APK 1.0.6** (versionCode 7): EAS build `cb0b6758-2560-4441-8d88-8d4432a9434f` finished (timeline version).

## 9. Larger brand, no timeline in the panel (third owner request)

The timeline was removed from the desktop ink panel; the phone keeps it as a light card. The seal is 152 px, "CAS Assist" is 44 pt and the caption 17 pt, centred vertically, with the trust note at the foot.
- **Deployed:** Preview `cas-assist-ds5ubdndi-nerkynerk.vercel.app` behind the test alias. Rollback: `vercel alias set cas-assist-am130bsdt-nerkynerk.vercel.app cas-assist-git-octup-safe-enhancements-nerkynerk.vercel.app`.
- **Preview APK 1.0.7** (versionCode 8): EAS build `fd70d4d4-7588-488b-9c01-4394a7475816` finished.

## 10. Centred brand and campus photo (fourth owner request)

- On the desktop ink panel, the seal, name, caption and trust note are centred.
- `Frontend/assets/images/neu_header.webp` (supplied by the owner; 4096 px, NEU main building) fills the panel behind an ink veil. The photo is at 32% opacity and the veil at 62%, so the white text keeps strong contrast. It renders with `expo-image`, `contentFit: cover`.
- Phones do not show the panel, so the photo is desktop only.
- **Deployed** (standing owner approval, November 29, 2026): Preview `cas-assist-bf9nb3ey4-nerkynerk.vercel.app` is behind the test alias. Rollback: `vercel alias set cas-assist-ds5ubdndi-nerkynerk.vercel.app cas-assist-git-octup-safe-enhancements-nerkynerk.vercel.app`.
- **Preview APK 1.0.8** (versionCode 9): EAS build `00ce8311-a454-4fa1-ac25-af8ba1228641` finished.

## 11. Campus photo across the whole landing page (fifth owner request)

- The photo now fills the whole screen behind the page. On desktop it shows in three places:
  - the ink panel, through a 74% ink veil
  - the gaps around the panels, unveiled
  - the light canvas, through an 86% page-colour veil
- On phones, it sits behind all the content under an 88% page-colour veil.
- The role cards stay solid, so text contrast is unchanged.
- **Deployed:** Preview `cas-assist-doqfjdsip-nerkynerk.vercel.app` is behind the test alias. Rollback: `vercel alias set cas-assist-bf9nb3ey4-nerkynerk.vercel.app cas-assist-git-octup-safe-enhancements-nerkynerk.vercel.app`.
- **Preview APK 1.0.9** (versionCode 10): EAS build `655f0b95-b971-4938-bb17-bb58662a80fe`.

## 12. Campus photo on every screen (sixth owner request)

- New `Frontend/src/components/campus-backdrop.tsx` draws the photo once at the app root (`app/_layout.tsx`), with a `backdropVeil` tint. The navigation background is transparent.
- New colour tokens in `constants/theme.ts`, light and dark:
  - `pageVeil`: the page colour at 90%
  - `backdropVeil`: the frame tint
- New `screenVeil` in `context/theme.tsx`:
  - It equals `pageVeil`, except inside the desktop web canvas. There it is clear, because the canvas (`app-tabs.web.tsx` scene style) carries the tint itself and keeps its rounded shape.
- Signed-in screens use `screenVeil`. The sign-in frames (`auth-frame.tsx`, `verification-pending-screen.tsx`) use `pageVeil`. The landing page uses the shared backdrop instead of its own copy of the photo.
- Cards, the rail, the docks and the phone top bar stay solid, so text contrast is unchanged.
- Checked in the local web export: student Home (1440 px), My requests (390 px), staff Management (390 px) and landing. Typecheck, lint and web build pass. Native not seen on a device.
- **Deployed:** Preview `cas-assist-mr5f5yhuj-nerkynerk.vercel.app` is behind the test alias. Rollback: `vercel alias set cas-assist-doqfjdsip-nerkynerk.vercel.app cas-assist-git-octup-safe-enhancements-nerkynerk.vercel.app`.
- **Preview APK 1.1.0** (versionCode 11): EAS build `ee42af9d-685a-4387-87fb-797345e44a2b` finished.
