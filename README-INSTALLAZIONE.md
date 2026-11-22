# Installazione di Preventivi Nitida su Windows

## Preparazione

1. Installa Node.js 22.18 o successivo, pnpm e LibreOffice. Verifica che il comando `node` sia disponibile da un nuovo terminale.
2. Configura `GROQ_API_KEY` nel file locale `.env` alla radice del progetto. Se l'account Groq richiede un modello diverso, configura anche `GROQ_MODEL`.
3. Dalla cartella del progetto esegui questi comandi alla prima installazione e dopo gli aggiornamenti del codice.

   ```powershell
   pnpm install
   pnpm build
   ```

4. Verifica che il workbook operativo sia in `data\nitida.xlsx`. Per una nuova installazione senza workbook, esegui `pnpm build:workbook` per creare il modello iniziale.

## Collegamento sul desktop

1. Fai clic destro su `start-hidden.vbs`. Su Windows 11 scegli **Mostra altre opzioni**, poi **Invia a** → **Desktop (crea collegamento)**.
2. Sul desktop, rinomina il collegamento in **Preventivi Nitida**.
3. Fai clic destro sul collegamento e apri **Proprietà** → **Collegamento** → **Cambia icona**. Inserisci `%SystemRoot%\System32\shell32.dll` e scegli un'icona, per esempio un documento.
4. Apri il collegamento con un doppio clic. L'app si apre nel browser su `http://127.0.0.1:3000`.

## Primo avvio e avvii successivi

Il doppio clic sull'icona mostra una finestra con una barra di caricamento animata. Il primo avvio della giornata può richiedere fino a 45 secondi mentre Windows legge dal disco Node.js e i suoi moduli. Gli avvii successivi con il sistema spento possono richiedere circa 5–10 secondi se i file sono ancora nella cache. Se il sistema è già attivo, il collegamento apre subito il browser.

Se dopo 45 secondi il sistema non risponde, la finestra mostra un errore. Attendi che si chiuda e riprova. Se il problema persiste, contatta il supporto.

## Arresto e diagnosi

- Apri **Gestione attività** → **Dettagli** e termina il processo `node.exe` del backend. Per individuare il PID corretto, usa `netstat -ano -p tcp | findstr :3000` e cerca la riga in ascolto con indirizzo locale `127.0.0.1:3000`. Puoi usare **Termina albero processi** sul PID per fermare anche il processo MCP avviato dal backend.
- Per l'avvio da terminale usa `start.bat`. I log dell'ultimo avvio sono in `data\backend.log` e `data\backend-error.log`.
- Per il collaudo, apri il collegamento due volte e verifica che il PID in ascolto resti lo stesso. Dopo aver fermato il backend, rinomina temporaneamente la sua cartella `dist` e verifica l'avviso di build mancante. Ripristina la cartella al termine.
