// 100% fictional demo data for the documentation screenshots. Nothing here comes from a real setup.

const PALETTE = {
  alice: "#6366f1", bob: "#ec4899", carol: "#10b981", dave: "#f59e0b", erin: "#06b6d4", frank: "#8b5cf6",
};

/** A small round SVG avatar (initial on a coloured disc), embedded as a data URI. */
function avatar(name, color) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">` +
    `<stop offset="0" stop-color="${color}"/><stop offset="1" stop-color="#1b1e27"/></linearGradient></defs>` +
    `<rect width="64" height="64" fill="url(#g)"/><text x="32" y="43" font-family="system-ui,sans-serif" font-size="32" font-weight="600" ` +
    `fill="#fff" text-anchor="middle">${name[0].toUpperCase()}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

const agent = (id, name, description, emoji) => ({
  id, name, description, identity: { avatarUrl: avatar(name, PALETTE[id]), emoji, theme: PALETTE[id] },
});

export const AGENTS = [
  agent("alice", "Alice", "Coordinator — Planning and triage"),
  agent("bob", "Bob", "Frontend Engineer — Web interfaces"),
  agent("carol", "Carol", "Backend Engineer — APIs and services"),
  agent("dave", "Dave", "QA Engineer — Test automation"),
  agent("erin", "Erin", "Data Engineer — Pipelines and warehouses"),
  agent("frank", "Frank", "Mobile Engineer — iOS and Android"),
];

export const PROJECTS = [
  { id: "acme-web", displayName: "acme-web", repoRoot: "/srv/demo/acme-web" },
  { id: "data-pipeline", displayName: "data-pipeline", repoRoot: "/srv/demo/data-pipeline" },
  { id: "mobile-app", displayName: "mobile-app", repoRoot: "/srv/demo/mobile-app" },
];

// minutesAgo is resolved against the page clock so relative times ("12m", "3h") always look fresh.
let n = 0;
const session = (agentId, projectId, label, minutesAgo, extra = {}) => ({
  key: `agent:${agentId}:demo:${String(++n).padStart(4, "0")}`, agentId, projectId, label, minutesAgo, ...extra,
});

const checkout = session("bob", "acme-web", "Redesign checkout flow", 4, {
  hasActiveRun: true, status: "running", lastMessagePreview: "Splitting the payment step into its own route; running the visual diff now.",
});
const cart = session("dave", "acme-web", "Audit accessibility of the cart", 6, {
  hasActiveRun: true, status: "running", createdVia: "spawn", parentOf: checkout.key, lastMessagePreview: "Checking focus order and aria-labels on the quantity stepper.",
});
const specs = session("dave", "acme-web", "Write end-to-end specs for checkout", 41, {
  status: "done", createdVia: "spawn", parentOf: checkout.key, lastMessagePreview: "Added 14 specs; all green on the staging build.",
});
const etl = session("erin", "data-pipeline", "Nightly ETL fails on partition 42", 9, {
  hasActiveRun: true, status: "running", unread: true, lastMessagePreview: "The late-arriving partition breaks the dedupe window; testing a wider watermark.",
});
const backfill = session("carol", "data-pipeline", "Backfill the events table", 27, {
  hasActiveRun: true, status: "running", createdVia: "spawn", parentOf: etl.key, lastMessagePreview: "Backfilled 2024-01 to 2024-03, 11 months to go.",
});
const push = session("frank", "mobile-app", "Push notification permissions", 14, {
  hasActiveRun: true, status: "running", lastMessagePreview: "Android 13 needs a runtime prompt; adding a pre-permission rationale screen.",
});

export const SESSIONS = [
  checkout, cart, specs,
  session("bob", "acme-web", "Fix hydration mismatch on /pricing", 95, { unread: true, lastMessagePreview: "Cause: the currency formatter ran with a different locale on the server." }),
  session("alice", "acme-web", "Review landing page copy", 190, { lastMessagePreview: "Three headline variants ready for the A/B test." }),
  session("bob", "acme-web", "Migrate the build to Vite", 60 * 24 * 12, { archived: true, lastMessagePreview: "Done and merged." }),
  etl, backfill,
  session("erin", "data-pipeline", "Schema drift report", 60 * 26, { lastMessagePreview: "Two new nullable columns in the orders feed." }),
  session("carol", "data-pipeline", "Add retries to the ingest worker", 60 * 52, { lastMessagePreview: "Exponential backoff with jitter, capped at five attempts." }),
  push,
  session("alice", "mobile-app", "Release 2.4 checklist", 60 * 5, { unread: true, lastMessagePreview: "Waiting on store review for the iOS build." }),
  session("frank", "mobile-app", "Crash on Android 12 resume", 60 * 30, { lastMessagePreview: "Reproduced; the foreground service starts too late." }),
];

export const MAIN_THREAD = {
  title: "Redesign checkout flow",
  messages: [
    ["user", "Split the checkout into cart, shipping and payment steps. Keep the totals visible on every step."],
    ["agent", "Done for cart and shipping. I'm moving payment to its own route now and have asked Dave to audit the cart for accessibility in parallel."],
  ],
};
