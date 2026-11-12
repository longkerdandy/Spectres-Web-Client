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
