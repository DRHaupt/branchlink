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

Then open http://localhost:5173. `npm run build` produces the web app in `dist/` and the API in `dist-server/`.

## Hosting on an Ubuntu server

One script sets up everything on a fresh Ubuntu 22.04 or 24.04 VM: PostgreSQL, Node.js 22, the API as a systemd service, nginx in front, nightly database backups, and firewall rules.

**VM:** 2 vCPU, 4 GB RAM and 20 GB disk is plenty. It needs outbound internet during setup (Ubuntu packages, Node.js from NodeSource, npm), and port 80 reachable from your network.

```bash
sudo apt-get install -y git
git clone https://github.com/DRHaupt/branchlink.git
cd branchlink
sudo ./deploy/setup.sh
```

The repository is private, so `git clone` asks for your GitHub username and a personal access token (read-only access to this repo is enough) instead of your password.

When it finishes it prints the address to open. Options, set in front of the command:

| Setting | Effect |
| --- | --- |
| `BASIC_AUTH_USER=ops` | Ask for a username and password before the app loads (prompts for the password). Recommended until Entra ID sign-in exists. |
| `ENABLE_FIREWALL=yes` | Turn on ufw allowing only SSH and HTTP/HTTPS. |
| `SERVER_NAME=branchlink.example.com` | nginx server name. |
| `LETSENCRYPT_EMAIL=you@example.com` | With a public `SERVER_NAME`, get an HTTPS certificate. |

To update later: `./deploy/update.sh` (pulls, rebuilds, restarts; data is kept).

| What | Where |
| --- | --- |
| App files | `/opt/branchlink` |
| Settings and database password | `/etc/branchlink/branchlink.env` |
| Logs | `sudo journalctl -u branchlink -f` |
| Backups | `/var/backups/branchlink`, nightly, 14 days kept |
| Restore a backup | `sudo -u postgres pg_restore --clean -d branchlink /var/backups/branchlink/branchlink-YYYY-MM-DD.dump`, then `sudo systemctl restart branchlink` |

## How data works

- **Server:** `server/` is a small Node API on top of PostgreSQL. The browser sends each change as an action; the server applies it with the same reducer the browser uses (`src/data/reducer.ts`), saves only the records that changed, appends the action to an `events` table, and pushes it to every open browser over a live connection. Everyone sees the same data within a second.
- **Audit trail:** every change is in the `events` table with who made it and when. `GET /api/audit?limit=100` returns the latest.
- **First start:** an empty database is filled with the demo fleet. "Reset demo data" in the user menu reseeds it for everyone.
- **No server:** if the API isn't reachable (for example `npm run dev` on its own), the app falls back to demo data kept in that browser only. The sidebar shows which mode you're in.
- **Users:** there is no sign-in yet. The user picker in the sidebar sets who changes are attributed to. Entra ID will replace this.

### Local development with the database

```bash
cp .env.example .env
```

Edit `.env` to point at a local PostgreSQL, then run the API and the UI in two terminals:

```bash
npm run dev:server
```

```bash
npm run dev
```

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
