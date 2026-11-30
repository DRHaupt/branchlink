# BranchLink

Unified equipment operations platform for Rocky Mountain Equipment Rentals (working title).
This is the **Phase 1 release: Asset Visibility & Readiness**.

## What's in Phase 1

| Area | What it does |
| --- | --- |
| **Overview** | Fleet readiness by branch, returns due, open exceptions, assets that need sign-off before commitment. Filter by region. |
| **Assets** | Enterprise asset registry. Search and filter by branch, category, readiness, rental status. Sortable, CSV export. |
| **Asset record** | Answers the eight core questions (where, available, ready, who, returning, maintenance, deliverable, responsible) plus reservations, inspections, service history and an activity log. Update readiness, report exceptions, add notes, set transfer eligibility. |
| **Availability** | Cross-branch availability for a type and rental window, by branch, with transfer eligibility. No calls to other branches needed. |
| **Exceptions** | Conflicting data between systems becomes a record with an owner, a status workflow (Open → Investigating → Resolved), comments and an audit trail. |
| **Field Check** | Mobile screen for technicians: enter or scan an asset tag, set readiness with a quick reason, submit. |
| **Data Standards** | Enterprise definitions for readiness states, rental status, exception types, branch codes and categories. |

Readiness model: **Rental Ready**, **Rental Ready – Advisory**, **Maintenance Review Required**, **Out of Service**. Definitions live in `src/lib/meta.ts`.

## Keyboard

| Key | Action |
| --- | --- |
| `Ctrl/⌘ K` | Search assets, serials, bays, customers, exceptions; jump to a page |
| `↑` `↓` (or `j` `k`) | Move through asset rows; updates the open drawer |
| `Enter` | Open the selected asset in the side drawer |
| `Esc` | Close the drawer, palette or dialog |
| `/` | Focus the asset filter |

## Running locally

```bash
npm install
npm run dev
```

Then open http://localhost:5173. `npm run build` produces a static build in `dist/`.

## Data

There is no backend yet. The app loads a deterministic demo fleet (8 Alberta branches, ~150 assets) from `src/data/seed.ts` and saves changes to the browser's local storage. Use the user menu (top right) to switch between demo users or reset the data.

All reads and writes go through `src/data/store.tsx` (a reducer with typed actions), so replacing local storage with an API is a change to that one file.

## Phase 2: Customers and rentals

| Area | What it does |
| --- | --- |
| **Customers** | Account list with on-rent and reserved counts, revenue this year, open pipeline, open incidents, last contact and credit standing. Views for accounts with equipment out, credit attention and open incidents. |
| **Customer record** | Active and upcoming rentals, full rental history, service incidents (assign, close, reopen), branch interactions (log a call, email, visit or Teams chat), opportunities (create, move through stages) and contacts. Credit hold or review shows as a banner. |
| **Rentals** | Every contract, with views for out on rent, due in 7 days, overdue, reserved and recently returned. The drawer shows the equipment lifecycle: reserved, out on rent, returned, post-rental inspection, maintenance, back in fleet. |
| **Links** | Asset records, the asset drawer and Ctrl/⌘ K all link through to the customer and contract. |

## Phase 3: Dispatch and logistics

| Area | What it does |
| --- | --- |
| **Dispatch** | Day board per branch: trucks as lanes, deliveries and pickups as blocks on a 06:00–18:00 timeline, with load per day across the week. A queue lists contracts that still need a truck, each with a suggested truck and window. Booking, rescheduling, en route, completed and failed are all manual. |
| **Delivery confidence** | Rule-based check for a unit, destination and date. It returns a delivery window and High, Medium, Low or Not deliverable, with every factor shown: readiness, availability, inspection, transfer needed, truck capacity and data freshness. Logic in `src/lib/confidence.ts`. Shown in Availability, the dispatch queue and the scheduling dialog. |
| **Transfers** | Request, approve or reject, mark departed (driver, ETA), mark received. The sending branch is responsible until receipt; receiving moves the asset to the new branch and logs it. |
| **Alerts** | Early warnings derived from live data: out-of-service units with bookings, failed inspections, deliveries at risk, transfers past ETA or stuck, uncertain locations, late returns blocking the next booking. Bell in the top bar and an Alerts page; people acknowledge them. Logic in `src/lib/alerts.ts`. |

Nothing in the confidence check or alerts commits inventory, books trucks or changes records on its own.

## Planned, not built yet

- **Integrations:** Microsoft Entra ID SSO and roles, Teams app and alerts, Teams Phone call pop, rental/telematics/maintenance system feeds that raise exceptions automatically.

## Project layout

```
src/
  data/        types, seed data, store (state + actions)
  lib/         status definitions, formatting helpers
  components/  layout shell, shared UI, modals
  pages/       one file per screen
```
