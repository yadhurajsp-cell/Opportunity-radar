---
name: "Signal Grid — AI Opportunity Radar Design System"
description: "A warm, playful, high-clarity light-mode SaaS design system built around tangerine coral, fresh mint teal, and friendly geometric typography for student AI/ML opportunity discovery."
---

## Overview

Signal Grid is the visual and interaction language for **AI Opportunity Radar** — a discovery, eligibility evaluation, and deadline management platform for undergraduate students, CS/engineering majors, and aspiring AI/ML practitioners.

The system embodies a **Playful Studio & Student-First Utility** personality: energetic, approachable, warm, and encouraging—never stiff or overly corporate—while keeping deadlines, eligibility, and location radius scannable at a glance.

### Do's and Don'ts
- **Do** use warm tonal surfaces (`surface` → `surface-container-lowest` / `surface-container-low`), friendly rounded corners (`8px`–`12px`), and crisp `1px` borders (`outline-variant`).
- **Do** keep match scores (relevance percentage) visually distinct from verification status (source-checked badge).
- **Do** display `Undisclosed` in muted monospace or label styling whenever organizer data (prize pool, fee, or exact venue) is missing—never fabricate numbers.
- **Don't** use purple-to-blue gradients, neon glow blobs, backdrop-blur glassmorphism, or heavy drop shadows.
- **Don't** use `border-l-4` accent stripes or stiff, austere corporate styling.

## Colors

The palette pairs a warm peach-cream ground (`#FFF8F6`) and crisp white card surfaces (`#FFFFFF`) with an energetic tangerine coral primary (`#A12F00` / `#C8410C`), a fresh mint-teal secondary (`#006A61` / `#86F2E4`), and warm amber (`#864700` / `#D97707`) for urgent deadlines and highlights.

- **Primary (`#A12F00` / `#C8410C`):** Primary CTAs, active navigation highlights, and energetic focal actions.
- **Secondary (`#006A61` / `#86F2E4`):** Friendly category tags, active filter pills, and supporting controls.
- **Tertiary / Signal Amber (`#864700` / `#D97707`):** Deadline urgency, closing-soon alerts, and milestone markers.
- **Semantic Status:** `success` (`#146C2E`) for verified/eligible/registered states; `warning` (`#9A4D00`) for closing-soon (< 72h) deadlines; `error` (`#BA1A1A`) for closed/ineligible/failed source checks.

```yaml
colors:
  primary: "#A12F00"
  on-primary: "#FFFFFF"
  primary-container: "#C8410C"
  on-primary-container: "#FFF2EE"
  secondary: "#006A61"
  on-secondary: "#FFFFFF"
  secondary-container: "#B3F5EB"
  on-secondary-container: "#003732"
  tertiary: "#864700"
  on-tertiary: "#FFFFFF"
  tertiary-container: "#FFEDE3"
  on-tertiary-container: "#4D2600"
  accent: "#D97707"
  on-accent: "#2A2A2A"
  success: "#146C2E"
  on-success: "#FFFFFF"
  success-container: "#E6F4EA"
  on-success-container: "#0D4E20"
  warning: "#9A4D00"
  on-warning: "#FFFFFF"
  warning-container: "#FFF3E0"
  on-warning-container: "#5C2F00"
  error: "#BA1A1A"
  on-error: "#FFFFFF"
  error-container: "#FFDAD6"
  on-error-container: "#93000A"
  background: "#FFF8F6"
  on-background: "#261814"
  surface: "#FFF8F6"
  surface-dim: "#EED4CD"
  surface-bright: "#FFFFFF"
  surface-container-lowest: "#FFFFFF"
  surface-container-low: "#FFF1ED"
  surface-container: "#FFE9E3"
  surface-container-high: "#FDE3DB"
  surface-container-highest: "#F7DDD5"
  on-surface: "#261814"
  surface-variant: "#FFDBD0"
  on-surface-variant: "#5A4139"
  outline: "#735850"
  outline-variant: "#E2BFB5"
  inverse-surface: "#3D2D28"
  inverse-on-surface: "#FFEDE8"
  inverse-primary: "#FFB59E"
```

## Typography

A friendly, approachable three-role pairing: **Rubik** for rounded, expressive headlines, **Plus Jakarta Sans** for lively, legible UI copy and card scanning, and **Spline Sans Mono** for dates, countdowns, match percentages, and distances (`tabular-nums`).

```yaml
typography:
  display-lg:
    fontFamily: "Rubik"
    fontSize: 48px
    fontWeight: 700
    lineHeight: 54px
    letterSpacing: -0.75px
  display-lg-mobile:
    fontFamily: "Rubik"
    fontSize: 32px
    fontWeight: 700
    lineHeight: 38px
    letterSpacing: -0.5px
  headline-lg:
    fontFamily: "Rubik"
    fontSize: 34px
    fontWeight: 600
    lineHeight: 40px
    letterSpacing: -0.4px
  headline-lg-mobile:
    fontFamily: "Rubik"
    fontSize: 26px
    fontWeight: 600
    lineHeight: 32px
    letterSpacing: -0.25px
  headline-md:
    fontFamily: "Rubik"
    fontSize: 24px
    fontWeight: 600
    lineHeight: 30px
    letterSpacing: -0.2px
  headline-sm:
    fontFamily: "Rubik"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: -0.1px
  title-lg:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: 0px
  title-md:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 22px
    letterSpacing: 0px
  title-sm:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0px
  body-lg:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 24px
    letterSpacing: 0px
  body-md:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 21px
    letterSpacing: 0px
  body-sm:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 13px
    fontWeight: 400
    lineHeight: 18px
    letterSpacing: 0px
  label-lg:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 14px
    fontWeight: 500
    lineHeight: 20px
    letterSpacing: 0.1px
  label-md:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0.2px
  label-sm:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 12px
    fontWeight: 600
    lineHeight: 16px
    letterSpacing: 0.25px
  mono-md:
    fontFamily: "Spline Sans Mono"
    fontSize: 13px
    fontWeight: 500
    lineHeight: 18px
    letterSpacing: 0px
  mono-sm:
    fontFamily: "Spline Sans Mono"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0.1px
```

## Layout & Spacing

Desktop-first (`1280px`+) fluid container capped at `1360px` max-width for data-dense discovery views, with a persistent `240px` left navigation rail on authenticated app pages and a single-row top site header on the landing page. Below `1024px`, the navigation rail collapses into a compact header drawer and multi-column grids stack cleanly to single-column cards. All spacing adheres to a `4px` base grid.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 16px
  gutter-lg: 24px
  gutter-xl: 32px
  section: 48px
  page-margin: 24px
```

## Elevation & Depth

Signal Grid uses **Warm Tonal Layering + Soft Outlines** with zero heavy drop shadows. Hierarchy is established by stepping warm surface brightness (`surface` `#FFF8F6` → `surface-container-low` `#FFF1ED` → `surface-container-lowest` `#FFFFFF`) bounded by `1px` `outline-variant` (`#E2BFB5`) borders. Interactive cards shift border color to `primary` on hover rather than floating with blur shadows.

## Shapes

Friendly, approachable corners soften the interface without turning cards into bubbles. Content cards use `12px` (`md`), interactive inputs and buttons use `8px` (`DEFAULT`), and status/topic chips use `6px`–`8px`—reserving `full` (`9999px`) strictly for small status dots.

```yaml
rounded:
  sm: 4px
  DEFAULT: 8px
  md: 12px
  lg: 16px
  full: 9999px
```

## Motion & Micro-interaction

Motion is crisp, fast, and strictly functional. Hover states and filter toggles respond within `120ms`; drawers and panels enter with a `200ms` decelerating curve. Only `transform`, `opacity`, `border-color`, and `background-color` are animated. Respect `prefers-reduced-motion`.

```yaml
motion:
  state-change:
    duration: 120ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 200ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-exit:
    duration: 150ms
    delay: 0ms
    timingFunction: cubic-bezier(0.3, 0, 1, 1)
```

## Voice & Content Strategy

- **Tone:** Direct, analytical, student-friendly, and transparent. Avoid hype ("Revolutionize your AI career"); prefer concrete utility ("Track 42 open hackathons within 250 km of Bengaluru").
- **Capitalisation:** Sentence case for headings, buttons, and navigation labels; uppercase monospace only for compact micro-labels if needed.
- **Terminology:** Always distinguish **Match Score** (personalized relevance, e.g., `94% match`) from **Verification** (source-checked status, e.g., `Verified · Devpost`). Use `Undisclosed` for any missing prize, fee, or venue field.
- **Button Labels:** Action-oriented verb phrases (`Explore Opportunities`, `Save Opportunity`, `Mark as Registered`, `Open Official Page`).
- **Dates & Numbers:** ISO-clear short dates (`Dec 22, 2026`) and explicit countdowns (`4d left`, `Closes today`) rendered in `mono-md`/`mono-sm` with `tabular-nums`.

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Input Field** → `@components/input-field.html` — `input-field-text`, `input-field-icon`
- **Tabs** → `@components/tabs.html` — `tabs-horizontal`, `tabs-with-icon`
