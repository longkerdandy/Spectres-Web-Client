import { Calculator } from "lucide-react";
import { useTranslation } from "react-i18next";
import { computeNotice } from "../notice";
import type { ComputeGridSignalsData } from "../tool-types";
import { ToolCardFrame, type ToolCardProps } from "./frame";

function ComputeBody({ data }: { data: ComputeGridSignalsData }) {
  const { t } = useTranslation("etf_grid");
  const compute = computeNotice(t, data);
  return (
    <div className="space-y-1 text-xs">
      <div>{compute.done}</div>
      {compute.skipped && (
        <div className="text-muted-foreground">{compute.skipped}</div>
      )}
    </div>
  );
}

export function ComputeToolCard({ status, result }: ToolCardProps) {
  const { t } = useTranslation("etf_grid");
  return (
    <ToolCardFrame
      icon={Calculator}
      title={t("tools.compute.title")}
      status={status}
      result={result}
      renderData={(data: ComputeGridSignalsData) => <ComputeBody data={data} />}
    />
  );
}
