const API_ORIGIN = (import.meta.env.VITE_GHHF_API_ORIGIN || "http://localhost:4001").replace(/\/$/, "");

// Independent Agent portal session storage key. Never reuse the Admin token key
// so Admin and Agent sessions can coexist without interference.
export const AGENT_TOKEN_KEY = "ghhf_agent_token";
export const SUBAGENT_TOKEN_KEY = "ghhf_subagent_token";

// Independent Employee portal session storage key. Never reuse the Admin,
// Agent or Sub-Agent token keys so all portals can coexist without interference.
export const EMPLOYEE_TOKEN_KEY = "ghhf_employee_token";

// Independent Member portal session storage key. Never reuse the Admin,
// Agent, Sub-Agent or Employee token keys so all portals can coexist without interference.
export const MEMBER_TOKEN_KEY = "ghhf_member_token";

function buildUrl(path: string): string {
  // Callers use two conventions: some pass "/api/..." (already prefixed) and
  // some pass "/admin/..." (unprefixed). Normalise so we never emit a double
  // "/api/api/..." which the server answers with 404 "Endpoint not implemented".
  if (path.startsWith("/api/")) return API_ORIGIN + path;
  return API_ORIGIN + "/api" + (path.startsWith("/") ? path : "/" + path);
}

export type ApiRequestOptions = RequestInit & {
  body?: BodyInit | Record<string, unknown> | null;
};

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export async function apiRequest<T = any>(
  path: string,
  options: ApiRequestOptions = {}
): Promise<T> {
  const token = localStorage.getItem(AGENT_TOKEN_KEY) || "";
  const { body, headers, ...rest } = options;

  const requestBody =
    body == null
      ? undefined
      : typeof body === "string"
        ? body
        : JSON.stringify(body);

  const response = await fetch(buildUrl(path), {
    ...rest,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(headers as Record<string, string> | undefined),
    },
    body: requestBody,
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new ApiError((data && data.message) || "Request failed", response.status);
  }

  return data as T;
}

export default apiRequest;

// Sub-Agent portal request helper (independent session token).
export async function subAgentRequest<T = any>(
  path: string,
  options: ApiRequestOptions = {}
): Promise<T> {
  const token = localStorage.getItem(SUBAGENT_TOKEN_KEY) || "";
  const { body, headers, ...rest } = options;
  const requestBody =
    body == null ? undefined : typeof body === "string" ? body : JSON.stringify(body);
  const response = await fetch(buildUrl(path), {
    ...rest,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(headers as Record<string, string> | undefined),
    },
    body: requestBody,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new ApiError((data && data.message) || "Request failed", response.status);
  }
  return data as T;
}

// Member portal request helper (independent session token).
export async function memberRequest<T = any>(
  path: string,
  options: ApiRequestOptions = {}
): Promise<T> {
  const token = localStorage.getItem(MEMBER_TOKEN_KEY) || "";
  const { body, headers, ...rest } = options;
  const requestBody =
    body == null ? undefined : typeof body === "string" ? body : JSON.stringify(body);
  const response = await fetch(buildUrl(path), {
    ...rest,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(headers as Record<string, string> | undefined),
    },
    body: requestBody,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new ApiError((data && data.message) || "Request failed", response.status);
  }
  return data as T;
}
// Employee portal request helper (independent session token).
export async function employeeRequest<T = any>(
  path: string,
  options: ApiRequestOptions = {}
): Promise<T> {
  const token = localStorage.getItem(EMPLOYEE_TOKEN_KEY) || "";
  const { body, headers, ...rest } = options;
  const requestBody =
    body == null ? undefined : typeof body === "string" ? body : JSON.stringify(body);
  const response = await fetch(buildUrl(path), {
    ...rest,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(headers as Record<string, string> | undefined),
    },
    body: requestBody,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new ApiError((data && data.message) || "Request failed", response.status);
  }
  return data as T;
}