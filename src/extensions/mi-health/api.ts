import { RuntimeApiError, runtimeRequest } from "@/lib/runtime-api";
import type {
  BindingStatus,
  QRChallenge,
  QRPollResult,
  SyncRun,
  SyncStatus,
} from "./types";

const API_BASE = "/api/v1/extensions/mi-health";

interface ValidationErrorItem {
  msg?: unknown;
}

export class MiHealthApiError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly validation: string[];

  constructor(
    status: number,
    message: string,
    code?: string,
    validation: string[] = [],
  ) {
    super(message);
    this.name = "MiHealthApiError";
    this.status = status;
    this.code = code;
    this.validation = validation;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  try {
    return await runtimeRequest<T>(`${API_BASE}${path}`, init);
  } catch (error) {
    if (!(error instanceof RuntimeApiError)) throw error;
    const detail =
      error.body && typeof error.body === "object" && "detail" in error.body
        ? error.body.detail
        : undefined;
    const code =
      detail && typeof detail === "object" && !Array.isArray(detail) &&
      "code" in detail && typeof detail.code === "string"
        ? detail.code
        : undefined;
    const validation = Array.isArray(detail)
      ? detail.flatMap((item: ValidationErrorItem) =>
          typeof item?.msg === "string" ? [item.msg] : [],
        )
      : [];
    throw new MiHealthApiError(error.status, error.message, code, validation);
  }
}

export function getBindingStatus(signal?: AbortSignal): Promise<BindingStatus> {
  return request("/status", { signal });
}

export function createQRChallenge(signal?: AbortSignal): Promise<QRChallenge> {
  return request("/auth/qr-challenges", { method: "POST", signal });
}

export function pollQRChallenge(
  challengeId: string,
  signal?: AbortSignal,
): Promise<QRPollResult> {
  const id = encodeURIComponent(challengeId);
  return request(`/auth/qr-challenges/${id}/poll`, { method: "POST", signal });
}

export function cancelQRChallenge(
  challengeId: string,
  signal?: AbortSignal,
): Promise<void> {
  const id = encodeURIComponent(challengeId);
  return request(`/auth/qr-challenges/${id}`, { method: "DELETE", signal });
}

export function unbind(signal?: AbortSignal): Promise<void> {
  return request("/binding", { method: "DELETE", signal });
}

export function verifySession(signal?: AbortSignal): Promise<BindingStatus> {
  return request("/session/verify", { method: "POST", signal });
}

export function renewSession(signal?: AbortSignal): Promise<BindingStatus> {
  return request("/session/renew", { method: "POST", signal });
}

export function startSync(signal?: AbortSignal): Promise<SyncRun> {
  return request("/sync", { method: "POST", signal });
}

export function getSyncStatus(signal?: AbortSignal): Promise<SyncStatus> {
  return request("/sync/status", { signal });
}

export function miHealthErrorCodeKey(code: string | null | undefined): string | null {
  switch (code) {
    case "extension_disabled":
    case "challenge_not_found":
    case "challenge_expired":
    case "owner_action_required":
    case "authentication_required":
    case "binding_exists":
    case "not_bound":
    case "sync_in_progress":
    case "provider_unavailable":
    case "credential_protection_unavailable":
    case "checkpoint_conflict":
    case "invalid_provider_record":
    case "database_write_failed":
    case "sync_failed":
    case "interrupted":
      return `errors.${code}`;
    default:
      return null;
  }
}

export function miHealthErrorKey(error: unknown): string {
  if (error instanceof MiHealthApiError) {
    const codeKey = miHealthErrorCodeKey(error.code);
    if (codeKey !== null) return codeKey;
    if (error.status === 401) return "errors.authentication";
    if (error.status === 403) return "errors.forbidden";
    if (error.status === 422) return "errors.validation";
  }
  if (error instanceof TypeError) return "errors.network";
  return "errors.request";
}

export function validationMessage(error: unknown): string | null {
  if (!(error instanceof MiHealthApiError) || error.validation.length === 0) {
    return null;
  }
  return error.validation.join("; ");
}
