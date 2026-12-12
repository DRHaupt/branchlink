# BranchLink

Unified equipment operations platform for Rocky Mountain Equipment Rentals (working title).
This is the **Phase 1 release: Asset Visibility & Readiness**.

## What's in Phase 1

| Area | What it does |
| --- | --- |
| **Dashboard** | One per role, chosen by who is signed in. **Operations:** fleet readiness by branch, returns due, open exceptions, units needing sign-off. **Branch:** what goes out and comes back in the next 3 days (check out and check in from there), what's ready to commit by type, transfers, branch alerts. **Maintenance:** review queue (soonest booking first), out-of-service units already booked, inspections and services coming due, returns to inspect. **Dispatch:** today's run, jobs needing a truck, transfers on the road, truck capacity for the week. Administrators can switch between all four; branch-scoped dashboards have a branch picker. |
| **Assets** | Enterprise asset registry. Search and filter by branch, category, readiness, rental status. Sortable, CSV export. |
| **Asset record** | Answers the eight core questions (where, available, ready, who, returning, maintenance, deliverable, responsible) plus reservations, inspections, service history and an activity log. Update readiness, report exceptions, add notes, set transfer eligibility. |
| **Availability** | Cross-branch availability for a type and rental window, by branch, with transfer eligibility. No calls to other branches needed. |
| **Exceptions** | Conflicting data between systems becomes a record with an owner, a status workflow (Open → Investigating → Resolved), comments and an audit trail. |
| **Field Check** | Mobile screen for technicians: enter or scan an asset tag, set readiness with a quick reason, submit. |
| **Data Standards** | Enterprise definitions for readiness states, rental status, exception types, branch codes and categories. |

**Also in Phase 1:**
- **Add asset:** register a new unit from the Overview or Assets page. The asset number is suggested from the category. Duplicate asset numbers and serials are refused.
- **Check out and check in:** from the asset drawer or record.
  - **Check out** rents an available unit to a customer, or fulfils its upcoming reservation. Customers on credit hold and units that aren't rental ready are refused.
  - **Check in** closes the contract and records the post-rental inspection. Pass puts the unit back to Rental Ready, Pass with notes sends it to Maintenance Review, and Fail puts it Out of Service in the shop.
- **Dark mode:** System, Light or Dark under Appearance in the user menu, remembered per browser.

**Everyday actions:**
- **Equipment:**
  - **Edit** an asset's number, serial, make, model, year, category and type, home branch, yard bay, hour meter and next service.
  - **Record inspection** (annual, CVIP, pre- or post-rental). A passed annual inspection sets the next one a year out; a fail puts the unit Out of Service.
  - **Record service** (work order and work done). The next service becomes due 250 hours later.
- **Bookings:**
  - **Reserve** a unit for future dates, from the asset or from a customer with **Book equipment**. Book equipment lists free units across branches with delivery confidence.
  - Change a booking's dates, **Extend** a rental that's out, or **Cancel** a booking (with a reason; its truck job is released).
  - The contract drawer offers whichever applies: check out, check in, change dates, cancel, report incident.
  - Overlapping bookings and bookings for customers on credit hold are refused.
- **Customers:**
  - Edit contacts from the Overview card, the Contacts tab or an incoming-call card.
  - Edit opportunities (title, category, units, value, close date, stage).
  - Administrators set credit status and limit. Credit hold blocks check-outs and bookings.
- **Exceptions:** change priority.
- **Dispatch:** cancel a booked job. Administrators add, edit and remove trucks per branch, including jobs per day. A truck with upcoming jobs can't be removed.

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
| `ADMIN_EMAIL=you@company.com ADMIN_NAME="First Last"` | First administrator. Asked for on first install if not set. |
| `BASIC_AUTH_USER=ops` | Optional extra shared password in front of the whole site. Not needed now that the app has its own sign-in. |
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
- **Who made a change:** taken from the signed-in session on the server, never from the browser.

## Sign-in and access

- **Accounts:** email and password, created by an administrator on **Users and access** (sidebar, administrators only). Add a new person, or create a sign-in for someone already in the data. A temporary password is shown once; the person must choose their own (10+ characters) at first sign-in.
- **First administrator:** created by `deploy/setup.sh` on first install. If everyone is ever locked out: `sudo ./deploy/create-admin.sh you@company.com "First Last"`.
- **Administrators can:** add people, change role, branch and admin rights, reset passwords, disable accounts (signs them out immediately), and reset demo data. At least one active administrator is always kept.
- **Security:** passwords hashed with scrypt; HttpOnly, SameSite session cookies (Secure over HTTPS), 7 days, renewed while in use; changing a password signs out other devices; repeated failed sign-ins are throttled for 15 minutes; requests that change data must carry a header only the app sends, which blocks cross-site requests. Credentials never reach the browser or the shared data.
- **HTTPS:** on plain HTTP, passwords travel unencrypted. Keep the server on your internal network or VPN, or set `SERVER_NAME` and `LETSENCRYPT_EMAIL` for a certificate.
- **Microsoft Entra ID:** the `accounts` table has `provider` and `external_id` columns so single sign-on can be added alongside or instead of passwords.
- **No server:** browser-only demo mode has no sign-in and keeps the demo user picker.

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
| **Customer record** | Edit details (name, main phone, industry, city, home branch, account manager). Add, edit and remove contacts and choose the primary one; phone numbers are stored as 403-555-0140. **New customer** on the Customers page. |
| **Customer record (activity)** | Active and upcoming rentals, full rental history, service incidents (assign, close, reopen), branch interactions (log a call, email, visit or Teams chat), opportunities (create, move through stages) and contacts. Credit hold or review shows as a banner. |
| **Rentals** | Every contract, with views for out on rent, due in 7 days, overdue, reserved and recently returned. The drawer shows the equipment lifecycle: reserved, out on rent, returned, post-rental inspection, maintenance, back in fleet. |
| **Links** | Asset records, the asset drawer and Ctrl/⌘ K all link through to the customer and contract. |

## Incoming calls (3CX)

**Call lookup** (`/call`) shows who is calling. It matches the number against customers' main numbers and their contacts' numbers. Any format works: `+17805552217`, `780.555.2217`, `(780) 555-2217`. The page shows:
- the customer and which contact is calling
- credit status and anything overdue
- equipment on rent and coming up
- open incidents, the last few interactions, and open opportunities
- **Log this call**, with the contact already selected

Withheld numbers get their own message. For a number with no match, you can add the caller as a new customer or as a contact on an existing one, so they're recognised next time. The last 10 lookups are kept in that browser.

**Free 3CX plan (no integrations):** use the browser extension in `extension/branchlink-3cx`. When someone has the 3CX web client open in Chrome or Edge, the extension reads the incoming-call notification and opens Call lookup with the number. It reuses one tab and ignores internal calls. Install steps are in [extension/branchlink-3cx/README.md](extension/branchlink-3cx/README.md).

**3CX plans with "Open Contact URL":**
1. In each person's 3CX web client, open Settings and find the integration option (it may be called "Open Contact URL").
2. Turn it on and set the address to `https://<your BranchLink address>/call?number=%CallerNumber%`. The Call lookup page shows the exact address to copy.

When someone answers a call, 3CX opens BranchLink with the caller's number. BranchLink only needs to be reachable from staff computers, not from the internet.

Limits:
- It fires when the call is answered, not while it rings.
- It only works while that person has the 3CX web client open.
- If your plan doesn't show the setting, type or paste numbers into Call lookup instead.

Paid 3CX plans allow tighter connections: CRM integration on Pro, and live call events through the Call Control API on Enterprise.

## Phase 3: Dispatch and logistics

| Area | What it does |
| --- | --- |
| **Dispatch** | Day board per branch: trucks as lanes, deliveries and pickups as blocks on a 06:00–18:00 timeline, with load per day across the week. A queue lists contracts that still need a truck, each with a suggested truck and window. Booking, rescheduling, en route, completed and failed are all manual. |
| **Delivery confidence** | Rule-based check for a unit, destination and date. It returns a delivery window and High, Medium, Low or Not deliverable, with every factor shown: readiness, availability, inspection, transfer needed, truck capacity and data freshness. Logic in `src/lib/confidence.ts`. Shown in Availability, the dispatch queue and the scheduling dialog. |
| **Transfers** | Request, approve or reject, mark departed (driver, ETA), mark received. The sending branch is responsible until receipt; receiving moves the asset to the new branch and logs it. |
| **Alerts** | Early warnings derived from live data: out-of-service units with bookings, failed inspections, deliveries at risk, transfers past ETA or stuck, uncertain locations, late returns blocking the next booking. Bell in the top bar and an Alerts page; people acknowledge them. Logic in `src/lib/alerts.ts`. |

Nothing in the confidence check or alerts commits inventory, books trucks or changes records on its own.

## Planned, not built yet

- **Integrations:** Microsoft Entra ID single sign-on, Teams app and alerts, Teams Phone call pop, rental/telematics/maintenance system feeds that raise exceptions automatically.

## Project layout

```
src/
  data/        types, seed data, store (state + actions)
  lib/         status definitions, formatting helpers
  components/  layout shell, shared UI, modals
  pages/       one file per screen
```

## Getting help (DeskForge)

Every page has a **Get help** button in the top bar. It opens a short form (category, urgency, summary, what happened) and shows the basics that go with it: the person's name, email, role and branch, the page and record they were on, browser, screen size and time.

**With an API key:** the ticket is created straight in DeskForge (`helpdesk.drhaupt.ca`) under the person's own email, and they get the ticket number and a link.
1. In DeskForge, open Administration → API keys and create a key with the permissions `ticket.create` and `ticket.create_on_behalf`.
2. On the BranchLink server, run `sudo ./deploy/helpdesk-key.sh` and paste the key. It checks the key, saves it to `/etc/branchlink/branchlink.env` and restarts BranchLink.
3. If the ticket type has required fields, add them as JSON, for example `DESKFORGE_FIELDS={"location":"Remote"}`, then run `sudo systemctl restart branchlink`.

Settings: `DESKFORGE_URL` (default `https://helpdesk.drhaupt.ca`), `DESKFORGE_API_KEY`, `DESKFORGE_TICKET_TYPE` (default `incident`), `DESKFORGE_FIELDS`. Tickets are titled `BranchLink: <summary>` and tagged `branchlink`.

**Without a key:** the form copies the details to the clipboard and opens the DeskForge portal so the person can paste them into a new ticket. The sign-in page and the "data service isn't answering" page also link to the help desk.

## Tracking

- **Recent changes** (`/activity`): every change, with who made it, their branch and what changed. Filter by branch, person or text. Changes other people make also pop up in the bottom-right corner; each person can turn this off on that page.
- **SLA tracker** (`/sla`): response targets for exceptions (by severity), service incidents (by type), transfer decisions and shop turnaround after a return. Items show as on track, due soon (75% of the target used), breached, met or missed. Admins can change the targets. Dashboards show the items closest to breaching.
