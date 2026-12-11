# Maree Desktop

Maree Desktop è uno sfondo animato gratuito per macOS, con sorgente disponibile su GitHub e codice distribuito con licenza GNU GPLv3. Include **AlexEmme Beach**, una spiaggia interattiva che si adatta alle icone e ai widget della Scrivania. Il tema segue il ciclo giorno e notte e include un orologio e un timer di concentrazione. L’edizione pubblica include un atlante sostitutivo dei conigli.

## Aprire l’app

Apri il file **Maree Desktop.app** dal Finder. Nella barra dei menu trovi l’icona con le onde di **Maree Desktop**. Se l’app è già in esecuzione, riaprila dal Finder per mostrare le impostazioni. [Codice e versioni su GitHub](https://github.com/alexm2407/alexemme-desktop/releases)

Nel menu con le onde, **Pausa animazione** ferma la scena corrente, **Disattiva sfondo** mostra lo sfondo di macOS e **Esci da Maree Desktop** chiude l’app. Se la scena rimane ferma dopo aver ripreso l’animazione, scegli **Ricarica sfondo**. La voce **Guida di Maree Desktop…** apre la guida disponibile anche in **Impostazioni… → Guida**.

### Interagire con la spiaggia

I conigli partono da due. Gli adulti si avvicinano e nascono cuccioli quando trovano spazio sulla sabbia, fino a 15 esemplari. Conigli e passeggiatori occupano più zone di terra. La colonia può raggiungere l’isola centrale e la parte bassa della costa. Dopo il picco il gruppo si riduce gradualmente a due e il ciclo riparte. In **Impostazioni… → Animali e passeggiatori** puoi cambiare il limite, la velocità o disattivare la colonia.

Gli alligatori inseguono brevemente chi passeggia sulla sabbia e poi si immergono. I passeggiatori riescono sempre a sfuggire all’alligatore. Puoi attivarli o disattivarli in **Animali e passeggiatori → Mostra alligatori**. In mare si vedono a tratti le pinne e le sagome degli squali, pesci che saltano e razze che risalgono i bassi fondali prima di tornare al largo.

Fai clic su fauna, passeggiatori, imbarcazioni, palme o faro per provocare una reazione. Puoi fare clic anche sulle ombre proiettate. Velieri, canoe e pellicani virano e seguono una nuova rotta. La prua segue lo spostamento delle imbarcazioni e il faro inverte il senso di rotazione della luce. Un clic su una palma fa oscillare le fronde e la loro ombra. Tre clic rapidi consecutivi sulla stessa palma fanno cadere le noci di cocco. Se cadono in mare, vedrai gli schizzi e i cerchi sull’acqua.

Un clic in acqua libera produce un’increspatura. I pellicani volano su rotte indipendenti e passano davanti alle imbarcazioni, con ombre che seguono il battito delle ali. Per usare i clic, attiva **Effetti del puntatore** in **Preset e prestazioni**. Per i clic su gabbiani e pellicani, attiva anche **Reazione degli uccelli al clic** in **Animali e passeggiatori**.

### Tsunami

Regola lo tsunami in **Mare e onde**. Il valore iniziale è 300 secondi, pari a 5 minuti di animazione, e puoi impostare un intervallo da 42 secondi a 3.600 secondi. Qui puoi anche spegnere l’effetto.

Animali e passeggiatori cercano riparo. Sulla terra, solo quelli raggiunti e sommersi dall’onda nella fascia esposta vicino alla riva possono svanire. Velieri e kayak intercettati seguono la corrente e si tengono distanziati. Dopo l’approdo svaniscono gradualmente e tornano visibili in punti diversi in mare. Gli uccelli cambiano rotta, le palme si piegano con le loro ombre e il faro lampeggia.

### Timer di concentrazione

Fai clic su **Durata…** nel riquadro del timer, oppure scegli **Timer di concentrazione → Durata del timer…** nel menu con le onde. In **Orologio e timer** puoi digitare i minuti per la concentrazione, la pausa breve e la pausa lunga. Le modifiche vengono salvate e si applicano dalla prossima fase. Per usarle subito, premi **Azzera**.

### Usare lo sfondo con Mostra scrivania

In **Impostazioni di Sistema → Scrivania e Dock**, nella sezione **Scrivania e Stage Manager**, imposta il clic sullo sfondo su **Solo in Stage Manager** e lascia Stage Manager disattivato. Usa il gesto del trackpad o la scorciatoia **Mostra scrivania** per spostare le finestre ai bordi e interagire con lo sfondo. Ripeti il gesto o la scorciatoia per riportare le finestre al loro posto.

### Costa adattiva

Dal menu con le onde apri **Isole dalle icone…**. In **Generale**, usa **Consenti accesso al Finder** e decidi nel dialogo di Automazione di macOS. L’app legge la geometria delle icone per adattare la costa. I clic sullo sfondo restano disponibili anche quando la lettura delle icone è temporaneamente incompleta. Le finestre, il Dock, i widget e le zone occupate dalle icone rilevate mantengono la priorità.

La costa presenta sabbia asciutta e bagnata e piccoli gruppi di rocce affioranti o visibili nei bassi fondali. Ogni icona isolata può generare un’isola. Anche i widget nativi della Scrivania, come Calendario e Meteo, contribuiscono alla forma della costa. Oggetti vicini condividono la stessa terra e la costa si rimodella quando li sposti. L’orologio e il timer dell’app lasciano spazio ai widget di macOS. Quando manca l’accesso al Finder o le posizioni disponibili sono incomplete, l’app può mostrare un arcipelago dimostrativo. L’ordinamento automatico e **Usa pile** possono limitare il rilevamento della posizione delle icone.

## Importare e cambiare tema

Apri il menu con le onde e scegli **Sfondi → Importa temi o sfondi…**. Puoi selezionare più file o cartelle insieme. Per applicare un tema, scegli il suo nome nello stesso menu oppure in **Impostazioni → Generale → Tema attivo**. Il tema scelto viene ripristinato al prossimo avvio. Le impostazioni della scena restano associate al tema e le durate del timer valgono per tutti i temi.

- Scegli **Sfondi → Costa fotografica** per usare la vista aerea statica di una spiaggia dorata. L’orologio e il timer rimangono disponibili.
- Per uno sfondo personale, importa un PNG, JPEG, WebP statico o GIF. Puoi anche importare una cartella con l’immagine e un `theme.json` versione 1.
- Per creare una variante animata della spiaggia, usa un file JSON versione 2 con estensione `.alexemmetheme` o `.json`. Puoi anche chiamarlo `theme.json` e inserirlo in una cartella da condividere.

```json
{
  "version": 2,
  "name": "Costa del mattino",
  "settings": {
    "daylightMode": 2,
    "waterPalette": 1,
    "sandPalette": 1,
    "warp": 59,
    "foam": 78
  }
}
```

Puoi importare direttamente [Costa del mattino](examples/Costa-del-mattino.alexemmetheme). Le chiavi e i valori disponibili sono descritti in [deskland.json](theme/deskland.json). Le opzioni numerate partono da zero.

Per un tema basato su un’immagine, aggiungi `"image": "spiaggia.png"` e salva l’immagine accanto al manifest. `fit` accetta `cover` o `contain`, e `clickEffect` accetta `ripple` o `none`. Lo schema usa file locali e parametri predefiniti. Il limite è 40 MiB, 8.192 pixel per lato e 24 milioni di pixel per immagine. Una GIF può contenere fino a 120 fotogrammi e 38 milioni di pixel complessivi.

## Consumi

Su macOS, la qualità **Bassa** usa fino a 18 fotogrammi al secondo, **Bilanciata** fino a 20 e **Alta** fino a 28. Scegli la qualità in **Impostazioni → Preset e prestazioni → Qualità grafica**. In modalità Risparmio energetico o sotto pressione termica elevata, AlexEmme Beach usa un buffer grafico più piccolo e un massimo di 15 fotogrammi al secondo. La sospensione automatica ferma il rendering quando le finestre coprono l’area utile dello schermo e lo riprende quando torni alla Scrivania. Le GIF importate mostrano un fotogramma statico durante la pausa o il risparmio energetico.

## Sviluppo locale

Il repository offre gratuitamente il codice sorgente, le risorse pubbliche e gli script di compilazione con licenza GNU GPLv3. Le versioni distribuite come sorgenti si compilano con Xcode.

Il progetto richiede macOS 14 o successivo. Lo sviluppo locale è stato eseguito con Xcode 27.2 su Apple Silicon. Apri [il progetto Xcode](AlexEmmeDesktop.xcodeproj), scegli lo schema **AlexEmmeDesktop**, la destinazione **My Mac** e premi **⌘R**. Per creare l’app di consegna dalla radice del progetto esegui:

```sh
./scripts/build.sh
```

L’app compilata finisce in `dist/Maree Desktop.app`. La firma locale ad hoc serve all’uso sul Mac di sviluppo. Per cambiare le impostazioni del renderer modifica `theme/deskland.json`, poi esegui `python3 scripts/update-theme.py` e ricompila. Il tema è incluso nel bundle e WebKit carica i file dalla cartella locale delle risorse.

## Origine

La scrivania usa il campo di altezze e le palette del tema **Spiaggia**. Le sorgenti vicino alle icone si sommano nel campo costiero originale e la linea di riva si aggiorna con una transizione. In modalità **Giorno**, la palette iniziale riprende il mare turchese, la menta dei bassi fondali e la sabbia avorio del prototipo. Le altre ore modificano gradualmente la luce. [Confronta il sorgente GPL di Spiaggia](https://github.com/BLEZZ0102/Deskland/blob/024cef23eaacf4bcc8a887f55683166a27b32832/prototype/flat.html)

Il sistema di finestre usa API pubbliche AppKit e WebKit. AlexEmme Beach deriva da Deskland Preview. La vista aerea della spiaggia, il dettaglio delle rocce e la texture della sabbia sono immagini generate per questa versione. L’icona Maree Desktop e l’atlante pubblico dei conigli sono generati dai sorgenti in `scripts/draw-app-icon.swift` e `scripts/draw-rabbit.swift`. [Licenza GPLv3](theme/LICENSE.txt), [attribuzioni](theme/NOTICE.txt)

Il progetto Mural è stato consultato come riferimento per il posizionamento di una finestra per schermo sotto le icone e per la sospensione. [Architettura di Mural](https://github.com/NoahLaforet/Mural/blob/main/docs/ARCHITECTURE.md)

[Verifiche](VERIFICHE.md) · [Audit del progetto](AUDIT.md)

[Preparazione per il Mac App Store](PREPARAZIONE-STORE.md) · [Distribuzione gratuita e licenza](DISTRIBUZIONE.md) · [Verifica della licenza per lo Store](LICENZA-STORE.md)
