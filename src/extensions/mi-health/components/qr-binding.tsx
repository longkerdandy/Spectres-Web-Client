import { ExternalLink, Loader2, QrCode, RefreshCw, X } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { useTranslation } from "react-i18next";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type { QRChallenge } from "../types";

export type QRBindingMode =
  | "initial"
  | "waiting"
  | "owner_action_required"
  | "failed";

interface QRBindingProps {
  mode: QRBindingMode;
  reauthorizing: boolean;
  challenge: QRChallenge | null;
  starting: boolean;
  polling: boolean;
  cancelling: boolean;
  errorMessage: string | null;
  validationMessage: string | null;
  onStart: () => void;
  onCancel: () => void;
  onRetryPoll: () => void;
}

export function QRBinding({
  mode,
  reauthorizing,
  challenge,
  starting,
  polling,
  cancelling,
  errorMessage,
  validationMessage,
  onStart,
  onCancel,
  onRetryPoll,
}: QRBindingProps) {
  const { t } = useTranslation("mi_health");
  const pending = starting || cancelling;

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("binding.title")}</CardTitle>
        <CardDescription>
          {reauthorizing
            ? t("binding.reauthDescription")
            : t("binding.description")}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {mode === "owner_action_required" && (
          <Alert>
            <QrCode />
            <AlertTitle>{t("qr.ownerActionTitle")}</AlertTitle>
            <AlertDescription>
              {t("qr.ownerActionDescription")}
            </AlertDescription>
          </Alert>
        )}
        {mode === "failed" && (
          <Alert variant="destructive">
            <QrCode />
            <AlertTitle>{t("qr.failedTitle")}</AlertTitle>
            <AlertDescription>
              {errorMessage ?? t("qr.failedDescription")}
            </AlertDescription>
          </Alert>
        )}
        {mode === "waiting" && challenge && (
          <div className="space-y-4" aria-live="polite">
            <p className="max-w-prose text-sm">{t("qr.instructions")}</p>
            <div className="inline-flex max-w-full rounded-lg bg-card p-3 ring-1 ring-foreground/10">
              <QRCodeSVG
                value={challenge.qr_payload}
                size={320}
                level="M"
                marginSize={4}
                role="img"
                aria-label={t("qr.accessibility")}
                className="h-auto max-w-full"
              />
            </div>
            <div className="space-y-1 text-sm">
              <div className="flex items-center gap-2">
                {polling && <Loader2 className="size-4 animate-spin" />}
                <span>
                  {polling ? t("qr.waiting") : t("qr.retryHint")}
                </span>
              </div>
              {challenge.server_timeout_seconds !== null && (
                <p className="text-xs text-muted-foreground">
                  {t("qr.timeout", {
                    seconds: challenge.server_timeout_seconds,
                  })}
                </p>
              )}
              <p className="text-xs text-muted-foreground">
                {t("qr.cancelHint")}
              </p>
            </div>
          </div>
        )}
        {mode === "waiting" && errorMessage && (
          <Alert variant="destructive">
            <AlertDescription>
              {errorMessage}
              {validationMessage && (
                <span className="mt-1 block">{validationMessage}</span>
              )}
            </AlertDescription>
          </Alert>
        )}
        <div className="flex flex-wrap gap-2">
          {mode === "waiting" && challenge ? (
            <>
              <Button
                variant="outline"
                disabled={pending || polling}
                onClick={onRetryPoll}
              >
                <RefreshCw className={polling ? "animate-spin" : undefined} />
                {t("actions.retryPoll")}
              </Button>
              <Button variant="outline" asChild>
                <a
                  href={challenge.qr_payload}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <ExternalLink />
                  {t("actions.openApproval")}
                </a>
              </Button>
              <Button
                variant="outline"
                disabled={pending}
                onClick={onCancel}
              >
                {cancelling ? <Loader2 className="animate-spin" /> : <X />}
                {cancelling ? t("actions.cancelling") : t("actions.cancel")}
              </Button>
              <Button variant="ghost" disabled={pending} onClick={onStart}>
                <QrCode />
                {t("actions.newQR")}
              </Button>
            </>
          ) : (
            <Button disabled={pending} onClick={onStart}>
              {starting ? <Loader2 className="animate-spin" /> : <QrCode />}
              {starting
                ? t("actions.starting")
                : mode === "owner_action_required" || mode === "failed"
                  ? t("actions.newQR")
                  : reauthorizing
                    ? t("actions.reauthorize")
                    : t("actions.bind")}
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
