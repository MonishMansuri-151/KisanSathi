# KisanSathi – Phase 1: UI Design System

## Design Tokens (`web/tailwind.config.ts`)

- **Surface:** `surface.page` (`#F8F9F6`), `surface.card` (`#FFFFFF`), `surface.muted` (`#F1F3EE`)
- **Primary Accent:** `forest.700` (`#1B5E20`), `forest.800` (`#144718`), `forest.50` (`#EDF7EE`)
- **Typography Ink:** `ink.primary` (`#171A16`), `ink.secondary` (`#4B5549`), `ink.muted` (`#6B7268`)
- **Borders:** `border.subtle` (`#E2E6DF`), `border.strong` (`#CBD2C7`)

## Components (`web/src/components/ui/`)

- `Button`, `Card` (`CardHeader`, `CardTitle`, `CardDescription`), `Input`, `Select`, `Badge`, `Alert`, `Spinner`, `EmptyState`, `BrandLogo`

## Routes (`web/src/App.tsx`)

- `/`: Dashboard foundation with live `GET /api/health` check.
- `/design-system`: Interactive component and token showcase.
- `*`: 404 fallback page.
