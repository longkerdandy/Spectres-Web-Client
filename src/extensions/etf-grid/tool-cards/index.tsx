import { useEffect } from "react";
import { useCopilotKit, useRenderTool } from "@copilotkit/react-core/v2";
import {
  computeGridSignalsParams,
  getGridStatusParams,
  listGridTradesParams,
  recordGridTradeParams,
  syncGridDataParams,
} from "../tool-schemas";
import { ComputeToolCard } from "./compute-card";
import { ReceiptToolCard } from "./receipt-card";
import { StatusToolCard } from "./status-card";
import { SyncToolCard } from "./sync-card";
import { TradesToolCard } from "./trades-card";

const TOOL_NAMES = {
  status: "get_grid_status",
  sync: "sync_grid_data",
  compute: "compute_grid_signals",
  record: "record_grid_trade",
  trades: "list_grid_trades",
} as const;

/** Mounted by the chat page inside the CopilotKit provider. */
export function EtfGridToolCards() {
  const { copilotkit } = useCopilotKit();
  useRenderTool({
    name: TOOL_NAMES.status,
    parameters: getGridStatusParams,
    render: ({ status, result }) => (
      <StatusToolCard status={status} result={result} />
    ),
  });
  useRenderTool({
    name: TOOL_NAMES.sync,
    parameters: syncGridDataParams,
    render: ({ status, result }) => (
      <SyncToolCard status={status} result={result} />
    ),
  });
  useRenderTool({
    name: TOOL_NAMES.compute,
    parameters: computeGridSignalsParams,
    render: ({ status, result }) => (
      <ComputeToolCard status={status} result={result} />
    ),
  });
  useRenderTool({
    name: TOOL_NAMES.record,
    parameters: recordGridTradeParams,
    render: ({ status, result }) => (
      <ReceiptToolCard status={status} result={result} />
    ),
  });
  useRenderTool({
    name: TOOL_NAMES.trades,
    parameters: listGridTradesParams,
    render: ({ status, result }) => (
      <TradesToolCard status={status} result={result} />
    ),
  });
  useEffect(
    () => () => {
      for (const name of Object.values(TOOL_NAMES)) {
        copilotkit.removeHookRenderToolCall(name);
      }
    },
    [copilotkit],
  );
  return null;
}
