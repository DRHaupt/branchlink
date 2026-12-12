// Get help: creates a ticket in the DeskForge help desk on behalf of the signed-in person.
// Configure with DESKFORGE_URL and DESKFORGE_API_KEY (an API key with ticket.create and
// ticket.create_on_behalf). Without a key the browser falls back to the help desk's own form.

export const HELPDESK_URL = (process.env.DESKFORGE_URL || 'https://helpdesk.drhaupt.ca').replace(/\/+$/, '');
const API_KEY = process.env.DESKFORGE_API_KEY || '';
const TICKET_TYPE = process.env.DESKFORGE_TICKET_TYPE || 'incident';

/** Extra ticket fields the help desk requires for this type, as JSON, e.g. {"location":"Remote"}. */
function extraFields(): Record<string, unknown> {
  try {
    return process.env.DESKFORGE_FIELDS ? (JSON.parse(process.env.DESKFORGE_FIELDS) as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export function helpdeskConfig() {
  return { enabled: !!API_KEY, url: HELPDESK_URL, portalUrl: `${HELPDESK_URL}/portal/new?type=${encodeURIComponent(TICKET_TYPE)}` };
}

export interface HelpRequest {
  subject: string;
  category: string;
  description: string;
  urgency?: 'low' | 'normal' | 'high';
  context: Record<string, string>;
}

export interface Requester {
  email: string;
  name: string;
  role: string;
  branch: string;
}

const clip = (v: unknown, n: number) => String(v ?? '').slice(0, n);

/** Plain-text ticket body: what the person wrote, then the details collected automatically. */
export function ticketBody(req: HelpRequest, who: Requester) {
  const lines = [
    clip(req.description, 8000).trim() || '(No description given.)',
    '',
    '--- Sent from BranchLink ---',
    `Category: ${clip(req.category, 80)}`,
    `Urgency: ${req.urgency ?? 'normal'}`,
    `Person: ${who.name} <${who.email}>`,
    `Role: ${who.role}`,
    `Branch: ${who.branch}`,
  ];
  for (const [k, v] of Object.entries(req.context ?? {}).slice(0, 20)) if (v) lines.push(`${clip(k, 40)}: ${clip(v, 500)}`);
  return lines.join('\n');
}

export class HelpdeskError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

export async function createTicket(req: HelpRequest, who: Requester): Promise<{ number: string; url: string }> {
  if (!API_KEY) throw new HelpdeskError('The help desk connection is not set up.', 503);
  const subject = clip(req.subject, 190).trim();
  if (subject.length < 3) throw new HelpdeskError('Enter a short summary of the problem.', 400);
  let res: Response;
  try {
    res = await fetch(`${HELPDESK_URL}/api/v1/tickets`, {
      method: 'POST',
      headers: { authorization: `Bearer ${API_KEY}`, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        type: TICKET_TYPE,
        title: `BranchLink: ${subject}`,
        description: ticketBody(req, who),
        descriptionFormat: 'text',
        requesterEmail: who.email,
        requesterName: who.name,
        fields: extraFields(),
        tags: ['branchlink'],
      }),
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new HelpdeskError("Couldn't reach the help desk.", 502);
  }
  const body = (await res.json().catch(() => ({}))) as { number?: string; error?: string; fields?: Record<string, string> };
  if (!res.ok || !body.number) {
    const detail = body.fields ? ` (${Object.entries(body.fields).map(([k, v]) => `${k}: ${v}`).join(', ')})` : '';
    throw new HelpdeskError(`The help desk refused the ticket: ${body.error ?? res.status}${detail}`, 502);
  }
  return { number: body.number, url: `${HELPDESK_URL}/portal/tickets/${encodeURIComponent(body.number)}` };
}
