import { Link } from "react-router";
import { Button } from "@/components/ui/button";

interface RouteStateProps {
  title: string;
  description: string;
  actionLabel?: string;
  actionTo?: string;
}

export function RouteState({
  title,
  description,
  actionLabel,
  actionTo,
}: RouteStateProps) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-4 p-6 text-center">
      <div className="space-y-2">
        <h1 className="text-lg font-semibold">{title}</h1>
        <p className="max-w-md text-sm text-muted-foreground">{description}</p>
      </div>
      {actionLabel && actionTo ? (
        <Button asChild>
          <Link to={actionTo}>{actionLabel}</Link>
        </Button>
      ) : null}
    </div>
  );
}
