import { z } from "zod";
import { RequestedDay, ServiceType, VisitsPerWeek } from "./quote.js";

export const ExtractRequestOutput = z.object({
  service: ServiceType.nullable(),
  mq: z.number().positive().nullable(),
  visitsPerWeek: VisitsPerWeek.nullable(),
  requestedDays: z.array(RequestedDay).nullable(),
  clientName: z.string().nullable(),
  ambiguities: z.array(z.string()),
  missingFields: z.array(z.string()),
}).superRefine((data, ctx) => {
  const missingVisits = data.missingFields.includes("visitsPerWeek");
  if (data.service === "fine_lavori" && (data.visitsPerWeek !== null || missingVisits)) {
    ctx.addIssue({ code: "custom", path: ["visitsPerWeek"], message: "Per fine lavori le visite settimanali non si applicano." });
  }
  if (data.service === "uffici" && data.visitsPerWeek === null && !missingVisits) {
    ctx.addIssue({ code: "custom", path: ["missingFields"], message: "Indica visitsPerWeek tra i campi mancanti." });
  }
});
export type ExtractRequestOutput = z.infer<typeof ExtractRequestOutput>;
