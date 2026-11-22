import { z } from "zod";

export const ServiceType = z.enum(["uffici", "fine_lavori"]);
export type ServiceType = z.infer<typeof ServiceType>;

export const VisitsPerWeek = z.number().int().min(1).max(5);
export const RequestedDay = z.enum(["lun", "mar", "mer", "gio", "ven"]);

export const CalculateQuoteInput = z.object({
  service: ServiceType,
  mq: z.number().int().positive().max(10000),
  // Opzionale per `fine_lavori` (sempre intervento singolo). Obbligatorio per `uffici`.
  visitsPerWeek: VisitsPerWeek.optional(),
  extraDiscount: z.number().min(0).max(50).optional(),
  requestedDays: z.array(RequestedDay).optional(),
});
export type CalculateQuoteInput = z.infer<typeof CalculateQuoteInput>;

export const CalculateQuoteOutput = z.object({
  ok: z.boolean(),
  errors: z.array(z.string()),
  prezzoIntervento: z.number().optional(),
  passaggi: z.number().int().optional(),
  imponibilePrimaSconto: z.number().optional(),
  visitsPerWeek: VisitsPerWeek.optional(),
  scontoTier: z.number().optional(),
  scontoExtra: z.number().optional(),
  imponibileTier: z.number().optional(),
  imponibile: z.number().optional(),
  iva: z.number().optional(),
  totale: z.number().optional(),
  disponibilita: z.enum(["DISPONIBILE", "PARZIALE", "ASSENTE", "NON_SPECIFICATO"]).optional(),
  listinoVersion: z.string(),
});
export type CalculateQuoteOutput = z.infer<typeof CalculateQuoteOutput>;
