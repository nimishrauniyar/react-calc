import type { Manifest } from "../runtime/types";
import type { LlmCall } from "./types";

const ORG_MEMBERSHIPS = "paths./organization_memberships.get";

export const CALENDLY_OFFLINE: Manifest = {
  app: "Calendly",
  base_url: "https://api.calendly.com",
  docs_source: "https://developer.calendly.com/openapi/calendly-api.yaml",
  auth: {
    type: "bearer",
    scopes: ["users:read", "organizations:read", "scheduled_events:read"],
    evidence: [{ quote: "Personal Access Token", location: "components.securitySchemes.personal_access_token" }],
  },
  rate_limit: { on_status: 429, max_retries: 4, retry_after_header: "Retry-After", evidence: [] },
  bootstrap: [
    {
      id: "current_user",
      request: "GET /users/me",
      extract: [
        { name: "org", path: "$.resource.current_organization" },
        { name: "org_uuid", path: "$.resource.current_organization", transform: "last_segment" },
      ],
      evidence: [{ quote: "Returns basic information about your user account.", location: "paths./users/me.get" }],
    },
  ],
  streams: [
    {
      id: "org_members",
      entity: "users",
      request: "GET /organization_memberships",
      params: [{ name: "organization", value: "{{bootstrap.org}}" }],
      records: "$.collection",
      pagination: { type: "cursor", next: "$.pagination.next_page_token", param: "page_token", size_param: "count", size: 100 },
      map: [
        { field: "external_id", path: "$.user.uri" },
        { field: "email", path: "$.user.email" },
        { field: "name", path: "$.user.name" },
        { field: "role", path: "$.role" },
        { field: "status", const: "active" },
      ],
      confidence: "high",
      evidence: [{ quote: "Use this to list the Organization Memberships for all users belonging to an organization", location: ORG_MEMBERSHIPS }],
    },
    {
      id: "org_invitations",
      entity: "users",
      request: "GET /organizations/{{bootstrap.org_uuid}}/invitations",
      params: [],
      records: "$.collection",
      pagination: { type: "cursor", next: "$.pagination.next_page_token", param: "page_token", size_param: "count", size: 100 },
      map: [
        { field: "external_id", path: "$.uri" },
        { field: "email", path: "$.email" },
        {
          field: "status",
          path: "$.status",
          enum_map: [
            { from: "pending", to: "pending" },
            { from: "accepted", to: "active" },
            { from: "declined", to: "inactive" },
          ],
        },
      ],
      confidence: "high",
      note: "Pending seats live in invitations, not memberships. Accepted invitations dedupe against members by email.",
      evidence: [{ quote: "Returns a list of Organization Invitations that were sent to the organization's members.", location: "paths./organizations/{uuid}/invitations.get" }],
    },
    {
      id: "scheduled_meetings",
      entity: "usage",
      request: "GET /scheduled_events",
      params: [
        { name: "organization", value: "{{bootstrap.org}}" },
        { name: "min_start_time", value: "{{since}}" },
        { name: "status", value: "active" },
      ],
      records: "$.collection",
      explode: "$.event_memberships[*]",
      pagination: { type: "cursor", next: "$.pagination.next_page_token", param: "page_token", size_param: "count", size: 100 },
      map: [
        { field: "user_ref", path: "$item.user" },
        { field: "metric", const: "meeting_scheduled" },
        { field: "value", const: "1" },
        { field: "timestamp", path: "$.start_time" },
      ],
      confidence: "medium",
      note: "Usage is derived: one event per host per scheduled meeting. Requires admin or owner for organization-wide events.",
      evidence: [{ quote: "Pass `organization` parameter to return events for that organization (requires admin/owner privilege)", location: "paths./scheduled_events.get" }],
    },
  ],
  gaps: [
    {
      field: "last_active_at",
      reason: "No user, membership or invitation response has a last-login or last-active field.",
      suggestion: "Derive it from the most recent scheduled meeting per user (usage stream), or use /activity_log_entries on Enterprise plans.",
    },
  ],
};

export const offline: LlmCall = async function* () {
  const text = JSON.stringify(CALENDLY_OFFLINE, null, 2);
  for (let i = 0; i < text.length; i += 400) {
    await new Promise((r) => setTimeout(r, 25));
    yield text.slice(i, i + 400);
  }
};
