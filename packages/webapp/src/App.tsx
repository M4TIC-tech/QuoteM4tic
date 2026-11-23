import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { CalculateQuoteOutput, ExtractRequestOutput, RenderQuoteOutput } from "@quotem4tic/core";
import type { CalculateQuoteInput, RenderQuoteInput, ServiceType } from "@quotem4tic/core";

const steps = ["Messaggio", "Dati del preventivo", "Risultato"] as const;
const euro = new Intl.NumberFormat("it-IT", {
  style: "currency", currency: "EUR", useGrouping: true,
});
const percent = new Intl.NumberFormat("it-IT", { style: "percent", maximumFractionDigits: 2 });
const rangeIssue = "richiesta fuori range: il listino prevede al massimo 5 visite/settimana (lun-ven)";
type Step = 1 | 2 | 3;

function Icon({ name }: { name: "document" | "arrow" | "reset" | "check" | "download" }) {
  const paths = {
    document: "M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z M14 3v6h6 M8 13h8 M8 17h6",
    arrow: "M4 12h15m-6-6 6 6-6 6",
    reset: "M3 11a9 9 0 1 1 2.7 7M3 4v7h7",
    check: "m5 12 4 4L19 6",
    download: "M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5",
  };
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <path d={paths[name]} />
    </svg>
  );
}

async function post<T>(path: string, data: unknown, schema: { parse: (data: unknown) => T }, signal: AbortSignal): Promise<T> {
  const response = await fetch(`/api/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
    signal,
  });
  if (!response.ok) throw new Error("Richiesta non riuscita.");
  return schema.parse(await response.json());
}

function Action({ loading, busyLabel, children, disabled, type = "submit", onClick }: {
  loading: boolean; busyLabel: string; children: ReactNode; disabled?: boolean;
  type?: "submit" | "button"; onClick?: () => void;
}) {
  return (
    <button className="primary" type={type} disabled={loading || disabled} onClick={onClick}>
      {loading ? <><span className="spinner" aria-hidden="true" />{busyLabel}</> : <>{children}<Icon name="arrow" /></>}
    </button>
  );
}

function quoteError(message: string): string {
  if (/visitsPerWeek|visite\/settimana/i.test(message)) return "Controlla il numero di visite a settimana.";
  if (/\bmq\b|superficie/i.test(message)) return "Controlla la superficie in metri quadrati.";
  if (/service|servizio/i.test(message)) return "Controlla il servizio selezionato.";
  return "Non riesco a calcolare il preventivo. Controlla i dati e riprova.";
}

type ActiveConfig = {
  vertical: string;
  name: string;
  workbookPath: string;
  documentTemplate: string;
  extractionPrompt: string;
  extractionSchema: string;
  outputDirectory: string;
  llm: { provider: string; model: string };
  inputCells: Record<string, { sheet: string; cell: string }>;
  outputCells: Record<string, { sheet: string; cell: string }>;
};

type ExtractionFieldValue = { code: string; label: string; visitsPerWeekRule?: string };
type ExtractionField = {
  name: string;
  type: string;
  required: boolean;
  nullable: boolean;
  min?: number;
  max?: number;
  integer?: boolean;
  values?: ExtractionFieldValue[];
  items?: { type: string; values?: Array<{ code: string; label: string }> };
};
type ExtractionSchema = { fields: ExtractionField[] };

type AppConfig = { active: ActiveConfig; schema: ExtractionSchema };

export function App() {
  const [appConfig, setAppConfig] = useState<AppConfig | null>(null);
  const [configError, setConfigError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/config")
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json() as Promise<AppConfig>;
      })
      .then((data) => {
        if (!cancelled) setAppConfig(data);
      })
      .catch((err) => {
        if (!cancelled) setConfigError(err instanceof Error ? err.message : String(err));
      });
    return () => { cancelled = true; };
  }, []);

  const [step, setStep] = useState<Step>(1);
  const [message, setMessage] = useState("");
  const [originalText, setOriginalText] = useState("");
  const [showOriginalMessage, setShowOriginalMessage] = useState(false);
  const [extractedData, setExtractedData] = useState<ExtractRequestOutput | null>(null);
  const [extraDiscount, setExtraDiscount] = useState<number | null>(0);
  const [quoteResult, setQuoteResult] = useState<CalculateQuoteOutput | null>(null);
  const [pdfPath, setPdfPath] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [openingExcel, setOpeningExcel] = useState(false);
  const [excelError, setExcelError] = useState<string | null>(null);
  const pending = useRef<AbortController | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const previousStep = useRef<Step>(1);

  useEffect(() => {
    if (previousStep.current !== step) {
      if (step === 1) textarea.current?.focus();
      else heading.current?.focus();
    }
    previousStep.current = step;
  }, [step]);
  useEffect(() => () => pending.current?.abort(), []);

  function restart() {
    pending.current?.abort();
    pending.current = null;
    setMessage("");
    setOriginalText("");
    setShowOriginalMessage(false);
    setExtractedData(null);
    setExtraDiscount(0);
    setQuoteResult(null);
    setPdfPath(null);
    setError(null);
    setExcelError(null);
    setLoading(false);
    setStep(1);
    textarea.current?.focus();
  }

  async function openExcel() {
    setOpeningExcel(true);
    setExcelError(null);
    try {
      const response = await fetch("/api/open/workbook", { method: "POST" });
      if (!response.ok) throw new Error("Apertura non riuscita.");
    } catch {
      setExcelError("Non riesco ad aprire il file Excel. Riprova tra poco.");
    } finally {
      setOpeningExcel(false);
    }
  }

  async function run(work: (signal: AbortSignal) => Promise<void>, failure: string) {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setError(null);
    setLoading(true);
    try {
      await work(controller.signal);
    } catch {
      if (!controller.signal.aborted) setError(failure);
    } finally {
      if (pending.current === controller) {
        pending.current = null;
        setLoading(false);
      }
    }
  }

  function updateData(changes: Partial<ExtractRequestOutput>) {
    setExtractedData((current) => current && { ...current, ...changes });
    setError(null);
  }

  const missingService = !extractedData?.service;
  const mq = extractedData?.mq;
  const badArea = mq == null || !Number.isInteger(mq) || mq < 1 || mq > 10000;
  const serviceField = appConfig?.schema.fields.find((f) => f.name === "service");
  const serviceValues = serviceField?.values ?? [];
  const selectedServiceConfig = serviceValues.find((v) => v.code === extractedData?.service);
  const visitsNotApplicable = selectedServiceConfig?.visitsPerWeekRule === "notApplicable";
  const visits = extractedData?.visitsPerWeek;
  const badVisits = !visitsNotApplicable && (visits == null || !Number.isInteger(visits) || visits < 1 || visits > 5);
  const badDiscount = extraDiscount !== null && (!Number.isInteger(extraDiscount) || extraDiscount < 0 || extraDiscount > 50);
  const ambiguities = extractedData?.ambiguities.filter((item) => item !== rangeIssue) ?? [];
  const quoteInput: CalculateQuoteInput | null = extractedData?.service && !badArea && !badVisits && !badDiscount && mq != null
    ? {
        service: extractedData.service,
        mq,
        visitsPerWeek: visitsNotApplicable ? undefined : visits ?? undefined,
        extraDiscount: extraDiscount ?? 0,
        requestedDays: extractedData.requestedDays ?? undefined,
      }
    : null;

  function analyze(event: FormEvent) {
    event.preventDefault();
    if (!message.trim()) return;
    void run(async (signal) => {
      setOriginalText(message);
      const data = await post("extract", { text: message }, ExtractRequestOutput, signal);
      if (signal.aborted) return;
      setExtractedData(data);
      setExtraDiscount(0);
      setShowOriginalMessage(false);
      setStep(2);
    }, "Non riesco a leggere questo messaggio. Prova a incollarlo di nuovo.");
  }

  function editMessage() {
    setMessage(originalText);
    setError(null);
    setStep(1);
  }

  function calculate(event: FormEvent) {
    event.preventDefault();
    if (!quoteInput) return;
    void run(async (signal) => {
      const result = await post("calculate", quoteInput, CalculateQuoteOutput, signal);
      if (signal.aborted) return;
      setQuoteResult(result);
      setPdfPath(null);
      setStep(3);
    }, "Non riesco a calcolare il preventivo. Riprova tra poco.");
  }

  const readyQuote = quoteResult?.ok && quoteResult.totale !== undefined &&
    quoteResult.prezzoIntervento !== undefined && quoteResult.passaggi !== undefined &&
    quoteResult.imponibile !== undefined && quoteResult.iva !== undefined ? {
      totale: quoteResult.totale,
      prezzoIntervento: quoteResult.prezzoIntervento,
      passaggi: quoteResult.passaggi,
      imponibilePrimaSconto: quoteResult.imponibilePrimaSconto,
      visitsPerWeek: quoteResult.visitsPerWeek,
      scontoTier: quoteResult.scontoTier,
      scontoExtra: quoteResult.scontoExtra,
      imponibileTier: quoteResult.imponibileTier,
      imponibile: quoteResult.imponibile,
      iva: quoteResult.iva,
      listinoVersion: quoteResult.listinoVersion,
    } : null;
  const { imponibilePrimaSconto, imponibileTier, scontoTier = 0, scontoExtra = 0 } = readyQuote ?? {};

  function generatePdf() {
    if (!readyQuote || !quoteInput) return;
    const quoteData: RenderQuoteInput["quoteData"] = {
      ...readyQuote, service: quoteInput.service, mq: quoteInput.mq, cliente: extractedData?.clientName?.trim() || undefined,
    };

    void run(async (signal) => {
      const result = await post("render", { quoteData }, RenderQuoteOutput, signal);
      if (signal.aborted) return;
      if (!result.ok || !result.pdfPath) throw new Error("PDF mancante.");
      setPdfPath(result.pdfPath);
    }, "Non riesco a creare il PDF. Riprova tra poco.");
  }

  function editData() {
    setError(null);
    setPdfPath(null);
    setQuoteResult(null);
    setShowOriginalMessage(false);
    setStep(2);
  }

  const availability = {
    PARZIALE: "Le squadre sono disponibili solo in alcuni dei giorni richiesti.",
    ASSENTE: "Nessuna squadra è disponibile nei giorni richiesti.",
    NON_SPECIFICATO: "Verifica la disponibilità delle squadre. I giorni richiesti non sono indicati.",
  };
  const status = quoteResult?.disponibilita;
  const warning = status === "DISPONIBILE" ? null : availability[status ?? "NON_SPECIFICATO"];
  const filename = pdfPath?.split(/[\\/]/).at(-1);

  if (configError) {
    return <div className="shell"><p>Impossibile caricare la configurazione: {configError}</p></div>;
  }
  if (!appConfig) {
    return <div className="shell"><p>Caricamento configurazione…</p></div>;
  }

  const requestedDaysField = appConfig.schema.fields.find((f) => f.name === "requestedDays");
  const requestedDayValues = (requestedDaysField?.items?.values ?? []) as Array<{
    code: NonNullable<ExtractRequestOutput["requestedDays"]>[number];
    label: string;
  }>;

  return (
    <>
      <header className="topbar">
        <div className="shell topbar-inner">
          <div className="brand"><span className="brand-icon"><Icon name="document" /></span> {appConfig.active.name}</div>
          <button className="reset" type="button" onClick={restart}><Icon name="reset" /> Ricomincia</button>
          <button className="secondary" type="button" onClick={openExcel} disabled={openingExcel}>Apri Excel</button>
          {excelError && <p className="notice error excel-error" role="alert">{excelError}</p>}
        </div>
      </header>
      <main className="shell main">
        <h1>Nuovo preventivo</h1>
        <ol className="steps" aria-label="Fasi del preventivo">
          {steps.map((label, index) => (
            <li key={label} aria-current={step === index + 1 ? "step" : undefined} className={step > index + 1 ? "complete" : ""}>
              <span className="step-number">{step > index + 1 ? <Icon name="check" /> : index + 1}</span>
              <span>{label}</span>
            </li>
          ))}
        </ol>

        <section className="panel" aria-labelledby="step-title">
          {step === 1 && <>
            <h2 id="step-title" ref={heading} tabIndex={-1}>Incolla il messaggio</h2>
            <p className="intro">Parti dalla richiesta del cliente. Potrai controllare i dati prima di calcolare il preventivo.</p>
            <form onSubmit={analyze}>
              <label htmlFor="message">Messaggio del cliente</label>
              <textarea id="message" ref={textarea} value={message} onChange={(event) => setMessage(event.target.value)} disabled={loading}
                placeholder="Incolla qui il messaggio del cliente (WhatsApp, email, appunto telefonico)" />
              {error && <p className="notice error" role="alert">{error}</p>}
              <div className="actions">
                <Action loading={loading} disabled={!message.trim()} busyLabel="Sto leggendo il messaggio...">Analizza richiesta</Action>
              </div>
            </form>
          </>}

          {step === 2 && extractedData && <>
            <h2 id="step-title" ref={heading} tabIndex={-1}>Conferma i dati</h2>
            <p className="intro">Controlla i dati trovati nel messaggio e completa quelli mancanti.</p>
            {ambiguities.length > 0 && (
              <div className="notice warning" role="status"><strong>Da verificare:</strong>
                <ul>{ambiguities.map((item, index) => <li key={index}>{item}</li>)}</ul>
              </div>
            )}
            <form onSubmit={calculate}>
              <fieldset className="fields" disabled={loading}>
                <div className="field">
                  <label htmlFor="service">Servizio</label>
                  <select id="service" aria-invalid={missingService} aria-describedby={missingService ? "service-error" : undefined}
                    value={extractedData.service ?? ""} onChange={(event) => {
                      const service = (event.target.value || null) as ServiceType | null;
                      const nextServiceConfig = serviceValues.find((v) => v.code === service);
                      updateData(nextServiceConfig?.visitsPerWeekRule === "notApplicable" ? { service, visitsPerWeek: null } : { service });
                    }}>
                    <option value="">Seleziona un servizio</option>
                    {serviceValues.map((v) => (
                      <option key={v.code} value={v.code}>{v.label}</option>
                    ))}
                  </select>
                  {missingService && <small id="service-error" className="field-error">Seleziona un servizio.</small>}
                </div>
                <div className="field">
                  <label htmlFor="area">Superficie in mq</label>
                  <input id="area" type="number" min={1} max={10000} step={1} inputMode="numeric" value={mq ?? ""}
                    aria-invalid={badArea} aria-describedby={badArea ? "area-error" : undefined}
                    onChange={(event) => {
                      const value = event.target.valueAsNumber;
                      updateData({ mq: Number.isFinite(value) ? value : null });
                    }} />
                  {badArea && <small id="area-error" className="field-error">{mq == null ? "Indica la superficie." : "Inserisci un numero intero tra 1 e 10.000."}</small>}
                </div>
                <div className="field">
                  <label htmlFor="visits-per-week">Visite a settimana</label>
                  {visitsNotApplicable ? <input id="visits-per-week" value="Intervento singolo" readOnly disabled /> :
                    <input id="visits-per-week" type="number" min={1} max={5} step={1} inputMode="numeric"
                      aria-invalid={badVisits} aria-describedby={badVisits ? "visits-per-week-error" : undefined}
                      value={visits ?? ""} onChange={(event) => {
                        const value = event.target.valueAsNumber;
                        updateData({ visitsPerWeek: Number.isNaN(value) ? null : value });
                      }} />}
                  {badVisits && <small id="visits-per-week-error" className="field-error">
                    {extractedData.missingFields.includes("visitsPerWeek")
                      ? "La richiesta non rientra nel listino (max 5 visite/settimana, lun-ven). Chiarisci con il cliente e inserisci il numero di visite."
                      : "Inserisci un numero intero da 1 a 5."}
                  </small>}
                </div>
                <fieldset className="field day-field">
                  <legend>Giorni richiesti <span>Facoltativo</span></legend>
                  <div className="days">
                    {requestedDayValues.map((day) => (
                      <label key={day.code}>
                        <input type="checkbox" value={day.code} checked={extractedData.requestedDays?.includes(day.code) ?? false} onChange={(event) => {
                          const selected = new Set(extractedData.requestedDays ?? []);
                          if (event.target.checked) selected.add(day.code);
                          else selected.delete(day.code);
                          const requestedDays = requestedDayValues.map(({ code }) => code).filter((key) => selected.has(key));
                          updateData({ requestedDays: requestedDays.length ? requestedDays : null });
                        }} />
                        {day.label}
                      </label>
                    ))}
                  </div>
                </fieldset>
                <div className="field">
                  <label htmlFor="client">Cliente <span>Facoltativo</span></label>
                  <input id="client" value={extractedData.clientName ?? ""} onChange={(event) => updateData({ clientName: event.target.value || null })} />
                </div>
              </fieldset>
              <details>
                <summary className="original-message-toggle">Applica sconto extra (opzionale)</summary>
                <div className="field">
                  <label htmlFor="extra-discount">Sconto extra (%)</label>
                  <input id="extra-discount" type="number" min={0} max={50} step={1} inputMode="numeric"
                    aria-invalid={badDiscount} aria-describedby={badDiscount ? "extra-discount-error" : undefined}
                    disabled={loading} value={extraDiscount ?? ""} onChange={(event) => {
                      const value = event.target.valueAsNumber;
                      setExtraDiscount(Number.isNaN(value) ? null : value);
                      setError(null);
                    }} />
                  {badDiscount && <small id="extra-discount-error" className="field-error">Inserisci un numero intero da 0 a 50.</small>}
                </div>
              </details>
              {error && <p className="notice error" role="alert">{error}</p>}
              <div className="actions">
                <Action loading={loading} disabled={!quoteInput} busyLabel="Sto calcolando il preventivo...">Conferma e calcola</Action>
                <button className="secondary" type="button" onClick={editMessage} disabled={loading}>Modifica messaggio</button>
              </div>
            </form>
            <div className="original-message">
              <button className="original-message-toggle" type="button"
                aria-expanded={showOriginalMessage} aria-controls="original-message-box"
                onClick={() => setShowOriginalMessage((open) => !open)}>
                <span className="original-message-chevron" aria-hidden="true" />
                {showOriginalMessage ? "Nascondi messaggio" : "Mostra messaggio"}
              </button>
              <div id="original-message-box" className="original-message-box" hidden={!showOriginalMessage}
                tabIndex={0} role="region" aria-label="Messaggio originale del cliente">{originalText}</div>
            </div>
          </>}

          {step === 3 && <>
            <h2 id="step-title" ref={heading} tabIndex={-1}>Risultato del preventivo</h2>
            {readyQuote ? <>
              <dl className="summary">
                <div><dt>Prezzo per intervento</dt><dd>{euro.format(readyQuote.prezzoIntervento)}</dd></div>
                <div><dt>Passaggi mensili</dt><dd>{readyQuote.passaggi}</dd></div>
                {scontoTier > 0 && imponibilePrimaSconto !== undefined && imponibileTier !== undefined && <>
                  <div><dt>Imponibile prima degli sconti</dt><dd>{euro.format(imponibilePrimaSconto)}</dd></div>
                  <div><dt>Sconto visite settimanali ({percent.format(scontoTier / 100)})</dt>
                    <dd>{euro.format(imponibileTier - imponibilePrimaSconto)}</dd></div>
                  <div><dt>Imponibile dopo sconto visite</dt><dd>{euro.format(imponibileTier)}</dd></div>
                </>}
                {scontoExtra > 0 && imponibileTier !== undefined &&
                  <div><dt>Sconto extra ({percent.format(scontoExtra / 100)})</dt>
                    <dd>{euro.format(readyQuote.imponibile - imponibileTier)}</dd></div>}
                <div><dt>Imponibile netto</dt><dd>{euro.format(readyQuote.imponibile)}</dd></div>
                <div><dt>IVA (22%)</dt><dd>{euro.format(readyQuote.iva)}</dd></div>
                <div className="total"><dt>Totale <small>IVA inclusa</small></dt><dd>{euro.format(readyQuote.totale)}</dd></div>
              </dl>
              {warning && <p className="notice warning" role="status">{warning}</p>}
            </> : (
              <div className="notice error" role="alert">
                <strong>Preventivo da rivedere</strong>
                <ul>{[...new Set((quoteResult?.errors.length ? quoteResult.errors : [""]).map(quoteError))]
                  .map((item) => <li key={item}>{item}</li>)}</ul>
              </div>
            )}
            {error && <p className="notice error" role="alert">{error}</p>}
            {filename && <p className="pdf-ready" role="status"><Icon name="check" /> PDF pronto</p>}
            <div className="actions">
              {filename ? (
                <a className="primary" href={`/api/files/${encodeURIComponent(filename)}`} download>Scarica il PDF <Icon name="download" /></a>
              ) : readyQuote && <Action loading={loading} busyLabel="Sto preparando il PDF..." type="button" onClick={generatePdf}>Genera PDF</Action>}
              <button className="secondary" type="button" onClick={editData} disabled={loading}>Modifica dati</button>
            </div>
          </>}
          <span className="sr-only" role="status">{loading && (step === 1 ? "Sto leggendo il messaggio..." : step === 2 ? "Sto calcolando il preventivo..." : "Sto preparando il PDF...")}</span>
        </section>
      </main>
    </>
  );
}
