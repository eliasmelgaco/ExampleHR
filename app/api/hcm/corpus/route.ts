// GET /api/hcm/corpus — every cell at once. The breadth read, for hydration and
// periodic reconciliation (TRD 5.1). Expensive in the real HCM; cheap here.
import { listCells } from "../_lib/store";

export const dynamic = "force-dynamic";

export function GET(): Response {
  return Response.json({
    cells: listCells(),
    serverTime: new Date().toISOString(),
  });
}
