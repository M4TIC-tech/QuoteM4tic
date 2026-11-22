import { z } from "zod";
import { ServiceType, VisitsPerWeek } from "./quote.js";

export const QuoteData = z.object({
  service: ServiceType,
  visitsPerWeek: VisitsPerWeek.optional(),
  cliente: z.string().optional(),
  mq: z.number(),
  prezzoIntervento: z.number(),
  passaggi: z.number().int(),
  imponibilePrimaSconto: z.number().optional(),
  scontoTier: z.number().optional(),
  scontoExtra: z.number().optional(),
  imponibileTier: z.number().optional(),
  imponibile: z.number(),
  iva: z.number(),
  totale: z.number(),
  listinoVersion: z.string(),
  // Il renderer userà la data odierna se il campo è omesso.
  data: z.string().optional(),
});

export type QuoteData = z.infer<typeof QuoteData>;

export const RenderQuoteInput = z.object({
  quoteData: QuoteData,
  outputPath: z.string().optional(),
});
export type RenderQuoteInput = z.infer<typeof RenderQuoteInput>;

export const RenderQuoteOutput = z.object({
  ok: z.boolean(),
  pdfPath: z.string().optional(),
  error: z.string().optional(),
});
export type RenderQuoteOutput = z.infer<typeof RenderQuoteOutput>;
