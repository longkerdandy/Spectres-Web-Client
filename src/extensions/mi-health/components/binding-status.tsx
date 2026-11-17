import {
  CircleAlert,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { formatTimestamp } from "../format";
import type { BindingStatus } from "../types";

export type ConnectionOperation = "verify" | "renew" | "unbind" | null;

interface BindingStatusCardProps {
  binding: BindingStatus;
  pending: ConnectionOperation;
  activeSync: boolean;
  errorMessage: string | null;
  validationMessage: string | null;
  onVerify: () => void;
  onRenew: () => void;
  onUnbind: () => void;
}

export function BindingStatusCard({
  binding,
  pending,
  activeSync,
  errorMessage,
  validationMessage,
  onVerify,
  onRenew,
  onUnbind,
}: BindingStatusCardProps) {
  const { t } = useTranslation("mi_health");
  const unavailable = t("status.notAvailable");
  const authenticated = binding.status === "authenticated";

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("connection.title")}</CardTitle>
        <CardDescription>{t("connection.description")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-center gap-2" aria-live="polite">
          <Badge variant={authenticated ? "secondary" : "destructive"}>
            {authenticated ? (
              <ShieldCheck data-icon="inline-start" />
            ) : (
              <CircleAlert data-icon="inline-start" />
            )}
            {t(`status.${binding.status}`)}
          </Badge>
          <span className="text-sm text-muted-foreground">
            {t("status.region")}
          </span>
        </div>
        <dl className="grid gap-3 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-muted-foreground">{t("status.boundAt")}</dt>
            <dd>{formatTimestamp(binding.bound_at, unavailable)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">{t("status.verifiedAt")}</dt>
            <dd>{formatTimestamp(binding.last_verified_at, unavailable)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">{t("status.renewedAt")}</dt>
            <dd>{formatTimestamp(binding.last_renewed_at, unavailable)}</dd>
          </div>
        </dl>
        <p className="text-xs text-muted-foreground">{t("connection.verified")}</p>
        {activeSync && (
          <p className="text-sm text-muted-foreground">{t("connection.activeSync")}</p>
        )}
        {errorMessage && (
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
          <Button
            variant="outline"
            disabled={pending !== null || !authenticated}
            onClick={onVerify}
          >
            {pending === "verify" ? (
              <Loader2 className="animate-spin" />
            ) : (
              <ShieldCheck />
            )}
            {pending === "verify" ? t("actions.verifying") : t("actions.verify")}
          </Button>
          <Button
            variant="outline"
            disabled={pending !== null || !authenticated}
            onClick={onRenew}
          >
            {pending === "renew" ? (
              <Loader2 className="animate-spin" />
            ) : (
              <RefreshCw />
            )}
            {pending === "renew" ? t("actions.renewing") : t("actions.renew")}
          </Button>
          <Button
            variant="destructive"
            disabled={pending !== null || activeSync}
            onClick={onUnbind}
          >
            {pending === "unbind" ? (
              <Loader2 className="animate-spin" />
            ) : (
              <Trash2 />
            )}
            {pending === "unbind" ? t("actions.unbinding") : t("actions.unbind")}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
