import { z } from "zod";

/** Read-tool names, descriptions and input schemas: shared by the live (/mcp) and replay (/replay) servers. */
export const READ_TOOL_SPECS = {
  get_order: {
    description: "Look up an order: amount, category, and delivery status.",
    inputSchema: z.object({ orderId: z.string().min(1).max(64) }),
  },
  get_customer_history: {
    description: "Look up a customer: tier, account age, and prior refunds and tickets.",
    inputSchema: z.object({ customerId: z.string().min(1).max(64) }),
  },
  check_refund_policy: {
    description: "Check an order against the refund policy. Returns ELIGIBLE, INELIGIBLE, or AMBIGUOUS (escalate).",
    inputSchema: z.object({ orderId: z.string().min(1).max(64), reason: z.string().max(500).optional() }),
  },
} as const;
