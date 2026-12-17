---
name: Homelab Ledger
description: A shared inventory of servers, deployments and maintenance work.
colors:
  ink: "#111"
  ink-hover: "#242424"
  white: "#fff"
  body: "#384251"
  muted: "#5e6673"
  rule: "#e5e7eb"
  field: "#d1d5dc"
  soft: "#f9fafb"
  selected: "#f1f2f4"
  track: "#f3f5f6"
  focus: "#2563eb"
  danger: "#b42318"
  danger-bg: "#fff1ef"
  open: "#854300"
  open-bg: "#fff4db"
  progress: "#1d4ed8"
  progress-bg: "#eff6ff"
  completed: "#06704f"
  completed-bg: "#ecfdf5"
typography:
  display:
    fontFamily: "Cal Sans, Inter, sans-serif"
    fontSize: "3rem"
    fontWeight: 600
    lineHeight: 1.1
    letterSpacing: "-1.5px"
  headline:
    fontFamily: "Cal Sans, Inter, sans-serif"
    fontSize: "2.25rem"
    fontWeight: 600
    lineHeight: 1.15
    letterSpacing: "-1px"
  title:
    fontFamily: "Cal Sans, Inter, sans-serif"
    fontSize: "1.75rem"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "-0.5px"
  section:
    fontFamily: "Inter, sans-serif"
    fontSize: "1.375rem"
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: "-0.3px"
  body:
    fontFamily: "Inter, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "Inter, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 500
    lineHeight: 1.5
  button:
    fontFamily: "Inter, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 600
    lineHeight: 1.35
  caption:
    fontFamily: "Inter, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 400
    lineHeight: 1.45
  version:
    fontFamily: "Ledger Zero, JetBrains Mono, ui-monospace, monospace"
    fontSize: "1.25rem"
    fontWeight: 400
    lineHeight: 1.5
rounded:
  badge: "6px"
  control: "8px"
  row: "10px"
  panel: "12px"
  dialog: "16px"
  pill: "999px"
  circle: "50%"
spacing:
  gap: "8px"
  inset: "16px"
  section: "24px"
components:
  button-primary:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.white}"
    typography: "{typography.button}"
    rounded: "{rounded.control}"
    padding: "8px 16px"
  button-primary-hover:
    backgroundColor: "{colors.ink-hover}"
  button-secondary:
    backgroundColor: "{colors.white}"
    textColor: "{colors.ink}"
    typography: "{typography.button}"
    rounded: "{rounded.control}"
    padding: "8px 16px"
  button-danger:
    backgroundColor: "{colors.white}"
    textColor: "{colors.danger}"
    rounded: "{rounded.control}"
    padding: "8px 16px"
  button-icon:
    backgroundColor: "{colors.white}"
    textColor: "{colors.ink}"
    rounded: "{rounded.circle}"
    size: "36px"
  button-text:
    textColor: "{colors.ink}"
    typography: "{typography.label}"
  input:
    backgroundColor: "{colors.white}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.control}"
    padding: "8px 16px"
  nav-current:
    backgroundColor: "{colors.selected}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "8px"
  deployment-switch:
    backgroundColor: "{colors.track}"
    rounded: "{rounded.pill}"
    padding: "4px"
  status-open:
    backgroundColor: "{colors.open-bg}"
    textColor: "{colors.open}"
    rounded: "{rounded.badge}"
    padding: "3px 8px"
  version-panel:
    backgroundColor: "{colors.soft}"
    textColor: "{colors.ink}"
    typography: "{typography.version}"
    rounded: "{rounded.panel}"
    padding: "{spacing.inset}"
---

# Homelab Ledger

## Overview

**Creative North Star — "The shared ledger"**

A task should tell you what needs doing, where and by whom. Put the task name first, the target and assignee beneath it, and the due date within the same row.

The [Cal.com guide on getdesign.md](https://getdesign.md/cal/design-md) inspired the white canvas, dark actions and Cal Sans headings. Homelab Ledger uses that contrast to make long inventories easy to scan.

**Key characteristics**

- Thin rules group entries by server or task.
- Deployment labels sit beside application names.
- Aligned version numbers make releases easy to compare.

## Colors

- **Ink and white** carry headings, primary actions and server icons.
- **Slate and gray** share a 216° hue for tinted text, surfaces, rules and shadows. Use pale gray for the index, table headers and selected navigation.
- **Amber, blue and green** accompany Open, In progress and Completed. Red marks overdue dates, errors and destructive actions. Keep the blue focus outline visible on every control.

**The status rule.** Always name the state in text. A recorded status describes the last entry someone made.

## Typography

Use Cal Sans for the wordmark, page and record headings (36px), and form or index titles (28px).

Use Inter for section headings (22px), subsections (18px), task and server names (16px), body copy and controls (14px), captions (13px) and badges (12px). Keep notes within 72ch.

Use JetBrains Mono for hostnames and version values, with Ledger Zero providing the slashed zero. Keep them compact in the index (13px) and enlarge the two values in a release comparison (20px). Keep missing-value messages in Inter.

## Layout

Center the signed-in workspace (80rem maximum) with fluid side margins (16–64px). Keep navigation across the top. Give pending maintenance slightly more width than the server index and leave 24px between them.

Put the searchable index on the left (31%, at least 340px) and the selected record or form on the right. Align both panes with 24px of padding. Use 8px for small gaps, 16px between fields and 24px around sections. Keep control insets, optical adjustments and focus outlines separate from layout spacing. Center sign-in and registration in a single 27rem column with the wordmark above the form.

- Align the header and workspace edges. Below 75rem, move navigation to the next row. Below 54rem, use a top section menu with a 48px trigger. Show the current section next to it when space permits. Close open menus when the layout changes. Each link owns its leading gap. Keep the header in normal flow on narrow screens.
- At 1120px and below, narrow the index to 306px. When the index content is narrower than 18.5rem, use a two-by-two task filter with a single moving highlight. Below 11rem, stack the choices. At 480px height or less, put filters beside search in a disclosure.
- At 850px and below, stack the overview columns. Keep a 288px index alongside record details.
- At 650px and below, show one pane at a time. Place the return link above the record. Give buttons, navigation links, segments and overview links 48px of tap height. Use svh for stable full-height layouts and dynamic heights for dialogs.
- When the detail pane itself reaches 35rem or less, stack field labels above values and collapse forms to one column. Stack related records into labelled rows with linked titles and 48px touch targets.

## Elevation & Depth

Outline white panels with a single gray rule (1px). Use a faint shadow on buttons and fields. A selected record lifts slightly above the gray index and its icon turns white on black. Reserve the deeper shadow for dialogs and notices.

## Shapes

Use small corners for status and deployment labels (6px), controls (8px) and selectable rows (10px). Round panels (12px) and dialogs (16px) a little more. Use circles for account controls and pills for deployment tabs and task filters.

## Components

- **Actions** use a near-black fill for the main step and white with a border for secondary steps. Start at 40px tall. Move whole buttons to the next row and keep their labels on one line. Underline text actions and keep deletion at the end of the record.
- **Forms** keep labels above fields, with 8px between label and input and 16px between fields. Identify required fields on mixed forms and explain conditional requirements. Show field errors below the invalid control and move focus to the first error. Reserve the form alert for general failures. Let the selected target and assignee wrap inside their native pickers.
- **Navigation** marks the current section with a gray fill and heavier text. The avatar opens account and logout actions. Search opens instantly from its button, ⌘ K or Ctrl K. Keep the input fixed near the top as results change. Arrow keys move through results, Enter opens a record and Escape closes the dialog. Return to the selected record and scroll position when switching sections. View all always opens the unfiltered list. Move focus to the opened heading or first editable field, then back to the originating row on return.
- **Focus and motion** use a blue outline (3px) for keyboard focus. Keep keyboard navigation and reduced motion instant. For pointer actions, compress buttons to 97% over 120ms, slide the selected segment over 180ms, open dialogs from 96% scale over 200ms, and fade each notice as a unit with 4px of upward travel over 150ms. Reserve hover feedback for fine pointers with hover support. Open the account panel from the top right over 140ms for pointer input. Give the completion check a single 160ms spring effect from 90% to 106%, settling at 100%. Show the first results immediately. Append long lists in batches of 16 without staggering or fading rows. Check filter interactions against a 41.7ms frame budget in local performance tests.
- **Release comparisons** pair Installed and Latest on GitHub in equal gray panels. Stack long tags and use UTC for recorded and checked timestamps. Keep the installed value visible if the upstream lookup fails and offer Refresh release.

## Page structure

- **Landing page** pairs a two-line Cal Sans headline with a photo-style illustration of a compact server stack. Use the same near-black actions, white surface, slate text and button shapes as the app. Stack the copy above the image below 48rem. On narrow screens, anchor a single column of 48px links beneath the menu button without shifting the hero. At large text sizes let the headline wrap naturally. Keep the first Tab on Skip to content. Explain the shared workspace and regular role at registration.
- **Workspace demo** shows three linked examples. Keep the selected host when switching between Servers, Deployments and Maintenance. Mark all data as sample content. Keep a chevron on the deployment link. Focus the new heading when opening a deployment or task. Keep the completion button in place and show the due date and outcome alongside the task. Changes stay on the page. Visitors can try the demo without logging in.
- **Landing motion** introduces the heading, copy and actions at 45ms intervals, with a small upward fade and a 97% scale entrance for the server illustration. Start the artwork entrance when the image is ready. Include the demo in the introduction at 135ms only if it is visible. Slide the horizontal tab highlight over 180ms and keep stacked selections instant. Fade only changed values over 150ms with up to 4px of movement. Play the check once on completion. Keep questions stationary as answers fade over 120ms. Play the introduction once per visit. Skip it on direct section links, keep keyboard interactions immediate and honor reduced motion.

- **Overview** groups pending tasks by overdue, upcoming and undated work. Show up to five tasks, prioritizing personal assignments for regular users. Link to remaining work and keep server summaries alongside.
- **Servers** lead with purpose and operating system, then hardware, applications and maintenance. **Applications** pair repository and release information with linked instances. Use Deployments as the heading for lists containing planned records. Show task targets and status on each server.
- **Deployments** put the installed version beside the GitHub result. Keep recorded status and the interface link in Record. Give related work its own Maintenance tab. Carry the target into new tasks from either a server or a deployment.
- **Maintenance** combines All, Mine, Overdue and Completed with search and a status filter. Offer Completed in the status picker only within Mine. Keep a visible Clear filters action whenever a restriction applies. Use Sarajevo calendar dates and exclude completed tasks from overdue work. Show “Overdue” alongside the date in every related task table and read-only task context. Keep targets and dates visible when editing an assignment.
- **Users** show initials, email, role and assigned task count. Identify admin-only assignment choices and account deletion confirmations by name and email. **Your account** separates Profile, Password and Sessions. Temporary passwords lead directly to the required password change.
- **Feedback** shows placeholders during initial loading and GitHub lookups, a pending action while saving and confirmation after success. Keep the installed value and refresh button stable throughout. Lock submitted fields, remove cancellation once a request is sent and return focus to actionable errors.

## Do's and Don'ts

- **Do** keep the deployment label visible in lists, related tables and the overview.
- **Do** let long names and versions wrap without pushing actions off screen.
- **Don't** imply a server is being monitored with a live indicator.
- **Don't** infer that an update is needed from two different version strings.

## Assets

The server stack in `frontend/assets/homelab.webp` is original AI-generated artwork made for the landing page and encoded locally as a 1536 × 1024 WebP. The image illustrates example hardware. The LEDs carry no live status information.

The share card in `frontend/assets/preview.png` is a 1200 × 630 Chromium capture composed from the local wordmark and Overview panels with synthetic records. Keep the preview independent of signed-in data. The local PHP server supplies its validated loopback origin. Set the public HTTPS origin when deploying.

`frontend/assets/fonts/ledger-zero.woff2` is a one-glyph derivative of the bundled JetBrains Mono regular subset. It preserves the digit width and outer contour and replaces the dot with a diagonal stroke. The SIL Open Font License and attribution are in `frontend/assets/fonts/jetbrains-mono-LICENSE.txt`.
