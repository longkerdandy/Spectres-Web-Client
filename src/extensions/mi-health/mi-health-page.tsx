import { useCallback, useEffect, useRef, useState } from "react";
import { CircleAlert, Loader2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  cancelQRChallenge,
  createQRChallenge,
  getBindingStatus,
  MiHealthApiError,
  miHealthErrorKey,
  pollQRChallenge,
  renewSession,
  unbind,
  validationMessage,
  verifySession,
} from "./api";
import {
  BindingStatusCard,
  type ConnectionOperation,
} from "./components/binding-status";
import { QRBinding } from "./components/qr-binding";
import type { BindingStatus, QRChallenge } from "./types";

type PageState =
  | { phase: "loading" }
  | { phase: "load_failed"; error: unknown }
  | { phase: "unbound" }
  | { phase: "authenticated"; binding: BindingStatus }
  | { phase: "reauth_required"; binding: BindingStatus }
  | { phase: "creating"; returnBinding: BindingStatus | null }
  | {
      phase: "waiting";
      challenge: QRChallenge;
      returnBinding: BindingStatus | null;
      polling: boolean;
      cancelling: boolean;
      error: unknown;
    }
  | { phase: "owner_action"; returnBinding: BindingStatus | null }
  | {
      phase: "failed";
      returnBinding: BindingStatus | null;
      errorKey: string;
    }
  | {
      phase: "operation";
      binding: BindingStatus;
      operation: Exclude<ConnectionOperation, null>;
    }
  | {
      phase: "operation_failed";
      binding: BindingStatus;
      operation: Exclude<ConnectionOperation, null>;
      error: unknown;
    }
  | { phase: "disabled" };

function stateForBinding(binding: BindingStatus): PageState {
  if (binding.status === "authenticated") return { phase: "authenticated", binding };
  if (binding.status === "reauth_required") {
    return { phase: "reauth_required", binding };
  }
  return { phase: "unbound" };
}

function isDisabled(error: unknown): boolean {
  return (
    error instanceof MiHealthApiError &&
    error.status === 403 &&
    error.code === "extension_disabled"
  );
}

function pollFailureKey(code: string | null): string {
  switch (code) {
    case "challenge_expired":
    case "challenge_not_found":
    case "owner_action_required":
    case "authentication_required":
    case "provider_unavailable":
    case "credential_protection_unavailable":
      return `errors.${code}`;
    default:
      return "errors.request";
  }
}

export default function MiHealthPage() {
  const { t } = useTranslation("mi_health");
  const [state, setState] = useState<PageState>({ phase: "loading" });
  const [unbindOpen, setUnbindOpen] = useState(false);
  const generationRef = useRef(0);
  const controllersRef = useRef(new Set<AbortController>());
  const mountedRef = useRef(false);

  const beginRequest = useCallback(() => {
    generationRef.current += 1;
    for (const controller of controllersRef.current) controller.abort();
    controllersRef.current.clear();
    return generationRef.current;
  }, []);

  const trackController = useCallback((generation: number) => {
    const controller = new AbortController();
    if (generationRef.current === generation) {
      controllersRef.current.add(controller);
    } else {
      controller.abort();
    }
    return controller;
  }, []);

  const isCurrent = useCallback(
    (generation: number) =>
      mountedRef.current && generationRef.current === generation,
    [],
  );

  const loadStatus = useCallback(async () => {
    const generation = beginRequest();
    const controller = trackController(generation);
    setState({ phase: "loading" });
    try {
      const binding = await getBindingStatus(controller.signal);
      if (isCurrent(generation)) setState(stateForBinding(binding));
    } catch (error) {
      if (!isCurrent(generation) || controller.signal.aborted) return;
      setState(
        isDisabled(error)
          ? { phase: "disabled" }
          : { phase: "load_failed", error },
      );
    } finally {
      controllersRef.current.delete(controller);
    }
  }, [beginRequest, isCurrent, trackController]);

  useEffect(() => {
    const controllers = controllersRef.current;
    mountedRef.current = true;
    void loadStatus();
    return () => {
      mountedRef.current = false;
      generationRef.current += 1;
      for (const controller of controllers) controller.abort();
      controllers.clear();
    };
  }, [loadStatus]);

  const pollChallenge = useCallback(
    async (
      challenge: QRChallenge,
      returnBinding: BindingStatus | null,
      generation: number,
    ) => {
      const controller = trackController(generation);
      setState({
        phase: "waiting",
        challenge,
        returnBinding,
        polling: true,
        cancelling: false,
        error: null,
      });
      try {
        const result = await pollQRChallenge(
          challenge.challenge_id,
          controller.signal,
        );
        if (!isCurrent(generation)) return;
        if (result.state === "authenticated" && result.binding) {
          setState(stateForBinding(result.binding));
        } else if (result.state === "waiting") {
          setState({
            phase: "waiting",
            challenge,
            returnBinding,
            polling: false,
            cancelling: false,
            error: null,
          });
        } else if (result.state === "owner_action_required") {
          setState({ phase: "owner_action", returnBinding });
        } else if (result.state === "failed") {
          setState({
            phase: "failed",
            returnBinding,
            errorKey: pollFailureKey(result.failure_code),
          });
        } else {
          setState({
            phase: "failed",
            returnBinding,
            errorKey: "errors.request",
          });
        }
      } catch (error) {
        if (!isCurrent(generation) || controller.signal.aborted) return;
        if (isDisabled(error)) {
          setState({ phase: "disabled" });
        } else if (
          error instanceof MiHealthApiError &&
          (error.code === "challenge_expired" ||
            error.code === "challenge_not_found")
        ) {
          setState({
            phase: "failed",
            returnBinding,
            errorKey: miHealthErrorKey(error),
          });
        } else if (
          error instanceof MiHealthApiError &&
          error.code === "owner_action_required"
        ) {
          setState({ phase: "owner_action", returnBinding });
        } else {
          setState({
            phase: "waiting",
            challenge,
            returnBinding,
            polling: false,
            cancelling: false,
            error,
          });
        }
      } finally {
        controllersRef.current.delete(controller);
      }
    },
    [isCurrent, trackController],
  );

  async function startChallenge() {
    const returnBinding =
      "returnBinding" in state
        ? state.returnBinding
        : state.phase === "reauth_required"
          ? state.binding
          : null;
    const generation = beginRequest();
    const controller = trackController(generation);
    setState({ phase: "creating", returnBinding });
    try {
      const challenge = await createQRChallenge(controller.signal);
      if (!isCurrent(generation)) return;
      await pollChallenge(challenge, returnBinding, generation);
    } catch (error) {
      if (!isCurrent(generation) || controller.signal.aborted) return;
      setState(
        isDisabled(error)
          ? { phase: "disabled" }
          : {
              phase: "failed",
              returnBinding,
              errorKey: miHealthErrorKey(error),
            },
      );
    } finally {
      controllersRef.current.delete(controller);
    }
  }

  async function cancelChallenge() {
    if (state.phase !== "waiting") return;
    const { challenge, returnBinding } = state;
    const generation = beginRequest();
    const controller = trackController(generation);
    setState({
      phase: "waiting",
      challenge,
      returnBinding,
      polling: false,
      cancelling: true,
      error: null,
    });
    try {
      await cancelQRChallenge(challenge.challenge_id, controller.signal);
      if (!isCurrent(generation)) return;
      setState(returnBinding ? stateForBinding(returnBinding) : { phase: "unbound" });
    } catch (error) {
      if (!isCurrent(generation) || controller.signal.aborted) return;
      if (isDisabled(error)) {
        setState({ phase: "disabled" });
      } else if (
        error instanceof MiHealthApiError &&
        error.code === "challenge_not_found"
      ) {
        setState({
          phase: "failed",
          returnBinding,
          errorKey: miHealthErrorKey(error),
        });
      } else {
        setState({
          phase: "waiting",
          challenge,
          returnBinding,
          polling: false,
          cancelling: false,
          error,
        });
      }
    } finally {
      controllersRef.current.delete(controller);
    }
  }

  async function retryPoll() {
    if (state.phase !== "waiting" || state.polling || state.cancelling) return;
    const generation = beginRequest();
    await pollChallenge(state.challenge, state.returnBinding, generation);
  }

  async function runSessionOperation(operation: "verify" | "renew") {
    if (state.phase !== "authenticated" && state.phase !== "operation_failed") {
      return;
    }
    const { binding } = state;
    const generation = beginRequest();
    const controller = trackController(generation);
    setState({ phase: "operation", binding, operation });
    try {
      const result = await (operation === "verify"
        ? verifySession(controller.signal)
        : renewSession(controller.signal));
      if (isCurrent(generation)) setState(stateForBinding(result));
    } catch (error) {
      if (!isCurrent(generation) || controller.signal.aborted) return;
      if (isDisabled(error)) {
        setState({ phase: "disabled" });
      } else if (
        error instanceof MiHealthApiError &&
        error.code === "authentication_required"
      ) {
        setState({
          phase: "reauth_required",
          binding: { ...binding, status: "reauth_required" },
        });
      } else if (
        error instanceof MiHealthApiError &&
        error.code === "not_bound"
      ) {
        setState({ phase: "unbound" });
      } else {
        setState({ phase: "operation_failed", binding, operation, error });
      }
    } finally {
      controllersRef.current.delete(controller);
    }
  }

  async function confirmUnbind() {
    if (
      state.phase !== "authenticated" &&
      state.phase !== "operation_failed"
    ) {
      return;
    }
    const { binding } = state;
    const generation = beginRequest();
    const controller = trackController(generation);
    setState({ phase: "operation", binding, operation: "unbind" });
    try {
      await unbind(controller.signal);
      if (!isCurrent(generation)) return;
      setUnbindOpen(false);
      setState({ phase: "unbound" });
    } catch (error) {
      if (!isCurrent(generation) || controller.signal.aborted) return;
      if (isDisabled(error)) {
        setUnbindOpen(false);
        setState({ phase: "disabled" });
      } else if (
        error instanceof MiHealthApiError &&
        error.code === "not_bound"
      ) {
        setUnbindOpen(false);
        setState({ phase: "unbound" });
      } else {
        setUnbindOpen(false);
        setState({
          phase: "operation_failed",
          binding,
          operation: "unbind",
          error,
        });
      }
    } finally {
      controllersRef.current.delete(controller);
    }
  }

  const pendingOperation: ConnectionOperation =
    state.phase === "operation" ? state.operation : null;
  const operationError =
    state.phase === "operation_failed" ? state.error : null;
  const operationBinding =
    state.phase === "authenticated" ||
    state.phase === "operation" ||
    state.phase === "operation_failed"
      ? state.binding
      : null;

  return (
    <div className="flex h-full flex-col">
      <header className="border-b px-6 py-4">
        <h1 className="text-lg font-semibold">{t("page.title")}</h1>
        <p className="text-sm text-muted-foreground">{t("page.description")}</p>
      </header>
      <div className="flex-1 overflow-auto px-6 py-4">
        <div className="mx-auto max-w-3xl space-y-4">
          {state.phase === "loading" && (
            <div
              className="flex items-center gap-2 text-sm text-muted-foreground"
              role="status"
            >
              <Loader2 className="size-4 animate-spin" />
              {t("loading")}
            </div>
          )}
          {state.phase === "load_failed" && (
            <Alert variant="destructive">
              <CircleAlert />
              <AlertTitle>{t(miHealthErrorKey(state.error))}</AlertTitle>
              <AlertDescription>
                {validationMessage(state.error)}
                <Button
                  variant="outline"
                  size="sm"
                  className="mt-3"
                  onClick={() => void loadStatus()}
                >
                  {t("actions.retryStatus")}
                </Button>
              </AlertDescription>
            </Alert>
          )}
          {state.phase === "disabled" && (
            <Alert>
              <CircleAlert />
              <AlertTitle>{t("disabled.title")}</AlertTitle>
              <AlertDescription>{t("disabled.description")}</AlertDescription>
            </Alert>
          )}
          {(state.phase === "unbound" ||
            state.phase === "reauth_required" ||
            state.phase === "creating" ||
            state.phase === "waiting" ||
            state.phase === "owner_action" ||
            state.phase === "failed") && (
            <>
              {state.phase === "reauth_required" && (
                <Alert>
                  <CircleAlert />
                  <AlertTitle>{t("status.reauth_required")}</AlertTitle>
                  <AlertDescription>
                    {t("connection.reauthNeeded")}
                  </AlertDescription>
                </Alert>
              )}
              <QRBinding
                mode={
                  state.phase === "waiting"
                    ? "waiting"
                    : state.phase === "owner_action"
                      ? "owner_action_required"
                      : state.phase === "failed"
                        ? "failed"
                        : "initial"
                }
                reauthorizing={
                  state.phase === "reauth_required" ||
                  ("returnBinding" in state &&
                    state.returnBinding?.status === "reauth_required")
                }
                challenge={state.phase === "waiting" ? state.challenge : null}
                starting={state.phase === "creating"}
                polling={state.phase === "waiting" && state.polling}
                cancelling={state.phase === "waiting" && state.cancelling}
                errorMessage={
                  state.phase === "waiting" && state.error
                    ? t(miHealthErrorKey(state.error))
                    : state.phase === "failed"
                      ? t(state.errorKey)
                      : null
                }
                validationMessage={
                  state.phase === "waiting"
                    ? validationMessage(state.error)
                    : null
                }
                onStart={() => void startChallenge()}
                onCancel={() => void cancelChallenge()}
                onRetryPoll={() => void retryPoll()}
              />
            </>
          )}
          {operationBinding && (
            <BindingStatusCard
              binding={operationBinding}
              pending={pendingOperation}
              errorMessage={
                operationError ? t(miHealthErrorKey(operationError)) : null
              }
              validationMessage={validationMessage(operationError)}
              onVerify={() => void runSessionOperation("verify")}
              onRenew={() => void runSessionOperation("renew")}
              onUnbind={() => setUnbindOpen(true)}
            />
          )}
        </div>
      </div>
      <Dialog
        open={unbindOpen}
        onOpenChange={(open) => {
          if (!open && pendingOperation === "unbind") return;
          setUnbindOpen(open);
        }}
      >
        <DialogContent showCloseButton={pendingOperation !== "unbind"}>
          <DialogHeader>
            <DialogTitle>{t("unbind.title")}</DialogTitle>
            <DialogDescription>{t("unbind.description")}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline" disabled={pendingOperation === "unbind"}>
                {t("actions.cancel")}
              </Button>
            </DialogClose>
            <Button
              variant="destructive"
              disabled={pendingOperation !== null || !operationBinding}
              onClick={() => void confirmUnbind()}
            >
              {pendingOperation === "unbind" && (
                <Loader2 className="animate-spin" />
              )}
              {pendingOperation === "unbind"
                ? t("actions.unbinding")
                : t("unbind.confirm")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
