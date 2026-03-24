import { Badge } from "@/components/ui/badge";

interface TierBadgeProps {
  tier: 1 | 2 | 3 | null;
}

export function TierBadge({ tier }: TierBadgeProps) {
  switch (tier) {
    case 1:
      return <Badge variant="success">Confirmed</Badge>;
    case 2:
      return <Badge variant="warning">Needs Review</Badge>;
    case 3:
      return <Badge variant="muted">Not Detected</Badge>;
    default:
      return <Badge variant="muted">Unknown</Badge>;
  }
}
