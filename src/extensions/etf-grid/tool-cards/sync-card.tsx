import { RefreshCw } from "lucide-react";
import { useTranslation } from "react-i18next";
import { syncNotice } from "../notice";
import type { SyncGridData } from "../tool-types";
import { ToolCardFrame, type ToolCardProps } from "./frame";

function SyncBody({ data }: { data: SyncGridData }) {
  const { t } = useTranslation("etf_grid");
  const sync = syncNotice(t, data);
  return (
    <div className="space-y-1 text-xs">
      {sync.lines.map((line) => (
        <div key={line}>{line}</div>
      ))}
      {sync.errors.map((line) => (
        <div key={line} className="text-destructive">
          {line}
        </div>
      ))}
    </div>
  );
}

export function SyncToolCard({ status, result }: ToolCardProps) {
  const { t } = useTranslation("etf_grid");
  return (
    <ToolCardFrame
      icon={RefreshCw}
      title={t("tools.sync.title")}
      status={status}
      result={result}
      renderData={(data: SyncGridData) => <SyncBody data={data} />}
    />
  );
}
