import { HNN_DRAWING_EMPTY_DATA } from "../lib/hnn/drawingPayload"
import { HNN_LIMITS } from "../lib/hnn/limits"

/** Fill seven MiB of test documents using decodable drawings with JSON whitespace padding. */
export function shellBudgetDrawings() {
  const empty = HNN_DRAWING_EMPTY_DATA
  const escapedOverhead = JSON.stringify(empty).length - empty.length
  const data = empty.padEnd(HNN_LIMITS.maxDrawingAttrBytes - escapedOverhead)
  return Array.from({ length: 7 }, (_, index) => ({
    type: "drawing",
    attrs: { nodeId: `123e4567-e89b-42d4-a456-${String(index).padStart(12, "0")}`, data }
  }))
}
