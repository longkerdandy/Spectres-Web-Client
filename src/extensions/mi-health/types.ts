export type BindingState = "unbound" | "authenticated" | "reauth_required";

export interface BindingStatus {
  status: BindingState;
  region: "cn";
  bound_at: string | null;
  last_verified_at: string | null;
  last_renewed_at: string | null;
}

export interface QRChallenge {
  challenge_id: string;
  qr_payload: string;
  created_at: string;
  server_timeout_seconds: number | null;
}

export interface QRPollResult {
  state: "waiting" | "authenticated" | "owner_action_required" | "failed";
  failure_code: string | null;
  binding: BindingStatus | null;
}

export type SyncRunStatus =
  | "queued"
  | "running"
  | "succeeded"
  | "partially_failed"
  | "failed"
  | "interrupted"
  | "skipped";

export type SyncRunStreamStatus =
  | "pending"
  | "running"
  | "succeeded"
  | "failed"
  | "skipped";

export type SyncFailureStage =
  | "provider_read"
  | "record_mapping"
  | "database_write"
  | "checkpoint_conflict"
  | "authentication";

export interface SyncRunStream {
  stream: string;
  status: SyncRunStreamStatus;
  record_count: number;
  failure_stage: SyncFailureStage | null;
  error_code: string | null;
  started_at: string | null;
  finished_at: string | null;
}

export interface SyncRun {
  id: string;
  status: SyncRunStatus;
  streams: SyncRunStream[];
  error_code: string | null;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
}

export type SyncStreamHealthStatus = "never_synced" | "succeeded" | "failed";

export interface SyncStreamHealth {
  stream: string;
  status: SyncStreamHealthStatus;
  last_run_started_at: string | null;
  last_succeeded_at: string | null;
  last_failed_at: string | null;
  last_successful_window_end: string | null;
  backfill_completed: boolean;
  last_error_code: string | null;
}

export interface SyncStatus {
  active_run: SyncRun | null;
  last_run: SyncRun | null;
  streams: SyncStreamHealth[];
}
