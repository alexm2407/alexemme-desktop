# AlexEmme Desktop

AlexEmme Desktop è uno sfondo animato gratuito per macOS, con sorgente disponibile su GitHub e codice distribuito con licenza GNU GPLv3. Include **AlexEmme Beach**, con mare e sabbia adattivi, palme, gabbiani, kayak, velieri, faro, pellicani, ciclo giorno e notte, effetto Tsunami, conigli e widget interattivi. La colonia usa un atlante di corsa originale creato per l’edizione pubblica.

## Aprire l’app

Scarica la versione gratuita dalla [pagina delle release](https://github.com/alexm2407/alexemme-desktop/releases/latest) oppure compila da sorgente seguendo le istruzioni qui sotto. Apri **AlexEmme Desktop.app** dal Finder. L’icona con le onde appare nella barra dei menu e il tema si avvia sulla Scrivania. Se l’app è già in esecuzione, riaprila dal Finder per mostrare le impostazioni. **Pausa animazione** ferma lo sfondo sulla scena corrente. **Disattiva sfondo** nasconde le finestre dell’app e mostra di nuovo lo sfondo sottostante. **Esci** chiude l’app.

I conigli partono da due. Gli adulti si avvicinano e nascono cuccioli quando trovano spazio sulla sabbia, fino a 15 esemplari. Conigli e passeggiatori occupano più zone di terra. La colonia può raggiungere l’isola centrale e la parte bassa della costa. Dopo il picco il gruppo si riduce gradualmente a due e il ciclo riparte. In **Impostazioni… → Animali e passeggiatori** puoi cambiare il limite, la velocità o disattivare la colonia.

Gli alligatori entrano in scena vicino alla riva. Inseguono brevemente chi passeggia sulla sabbia e poi rientrano in acqua, dove si immergono fino a sparire. I passeggiatori riescono sempre a sfuggire all’alligatore. Puoi attivarli o disattivarli in **Animali e passeggiatori → Mostra alligatori**.

Fai clic su fauna, passeggiatori, imbarcazioni, palme o faro per provocare una breve reazione. Il clic funziona anche sulle ombre proiettate e resta associato all’oggetto mentre si muove. Le imbarcazioni accennano una virata o una pagaiata e la chioma delle palme oscilla dalla base delle fronde alla punta. Gli uccelli passano davanti alle imbarcazioni e alle figure a terra. I pellicani seguono rotte indipendenti e la loro ombra segue il battito delle ali. Un clic in acqua libera produce un’increspatura. La voce **Effetti del puntatore** controlla le interazioni. Puoi disattivare separatamente i clic sugli uccelli. L’accesso al Finder permette all’app di riconoscere le icone e lasciare loro i clic.

**Mare e onde → Effetto Tsunami** è disattivato all’inizio. Animali e passeggiatori a terra cercano riparo. Solo quelli raggiunti e sommersi nel tratto esposto vicino alla riva possono svanire in dissolvenza. Velieri e kayak seguono la direzione della corrente e tornano in acqua dopo il ritiro. Gli uccelli cambiano rotta, le palme si piegano con le loro ombre e il faro lampeggia.

### Timer di concentrazione

Fai clic su **Durata…** nel riquadro del timer, oppure scegli **Timer di concentrazione → Durata del timer…** nel menu con le onde. In **Orologio e timer** puoi digitare i minuti per la concentrazione, la pausa breve e la pausa lunga. Le modifiche vengono salvate e si applicano dalla prossima fase. Per usarle subito, premi **Azzera**.

### Usare lo sfondo con Mostra scrivania

In **Impostazioni di Sistema → Scrivania e Dock**, nella sezione **Scrivania e Stage Manager**, imposta il clic sullo sfondo su **Solo in Stage Manager** e lascia Stage Manager disattivato. Usa il gesto del trackpad o la scorciatoia **Mostra scrivania** per spostare le finestre ai bordi e interagire con lo sfondo. Ripeti il gesto o la scorciatoia per riportare le finestre al loro posto.

### Costa adattiva

Dal menu con le onde apri **Isole dalle icone…**. In **Generale**, usa **Consenti accesso al Finder** e decidi nel dialogo di Automazione di macOS. L’app legge la geometria delle icone per adattare la costa e inoltrare i clic soltanto dove il desktop è libero. I file e i clic originali restano gestiti dal Finder.

La costa presenta sabbia asciutta e bagnata, rocce affioranti e rocce visibili attraverso i bassi fondali. Ogni icona isolata può generare un’isola. Anche i widget nativi della Scrivania, come Calendario e Meteo, contribuiscono alla forma della costa. Oggetti vicini condividono la stessa terra e la costa si rimodella quando li sposti. L’orologio e il timer dell’app lasciano spazio ai widget di macOS. Quando macOS non ha ancora concesso l’accesso, o Finder non fornisce posizioni affidabili, compare un arcipelago dimostrativo. L’ordinamento automatico e **Usa pile** possono limitare il rilevamento della posizione delle icone. La corsa di Leccamuffo e il timer dal menu restano disponibili.

## Importare e cambiare tema

Apri il menu con le onde e scegli **Sfondi → Importa temi o sfondi…**. Puoi selezionare più file o cartelle insieme. Per applicare un tema, scegli il suo nome nello stesso menu oppure in **Impostazioni → Generale → Tema attivo**. Il tema scelto viene ripristinato al prossimo avvio. Le impostazioni della scena restano associate al tema e le durate del timer valgono per tutti i temi.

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

Su macOS, la qualità Bassa usa fino a 20 fotogrammi al secondo, Bilanciata fino a 24 e Alta fino a 30. In modalità Risparmio energetico o sotto pressione termica elevata, AlexEmme Beach passa a un buffer grafico più piccolo e a un massimo di 15 fotogrammi al secondo. Se una finestra copre l’area utile dello schermo, la sospensione automatica ferma il rendering. Gli sfondi importati usano direttamente l’immagine e le GIF si fermano quando lo sfondo è in pausa o in risparmio energetico.

## Sviluppo locale

Il progetto richiede macOS 14 o successivo. Lo sviluppo locale è stato eseguito con Xcode 27.2 su Apple Silicon. Apri [il progetto Xcode](AlexEmmeDesktop.xcodeproj), scegli lo schema **AlexEmmeDesktop**, la destinazione **My Mac** e premi **⌘R**. Per creare l’app di consegna dalla radice del progetto esegui:

```sh
./scripts/build.sh
```

L’app compilata finisce in `dist/AlexEmme Desktop.app`. La firma locale ad hoc serve all’uso sul Mac di sviluppo. Per cambiare le impostazioni del renderer modifica `theme/deskland.json`, poi esegui `python3 scripts/update-theme.py` e ricompila. Il tema è incluso nel bundle e WebKit carica i file dalla cartella locale delle risorse.

## Origine

La scrivania usa il campo di altezze e le palette del tema **Spiaggia**. Le sorgenti vicino alle icone si sommano nel campo costiero originale e la linea di riva si aggiorna con una transizione. In modalità **Giorno**, la palette iniziale riprende il mare turchese, la menta dei bassi fondali e la sabbia avorio del prototipo. Le altre ore modificano gradualmente la luce. [Confronta il sorgente GPL di Spiaggia](https://github.com/BLEZZ0102/Deskland/blob/024cef23eaacf4bcc8a887f55683166a27b32832/prototype/flat.html)

Il sistema di finestre usa API pubbliche AppKit e WebKit. Il progetto [Mural](https://github.com/NoahLaforet/Mural/blob/main/docs/ARCHITECTURE.md) è stato consultato come riferimento per il posizionamento di una finestra per schermo sotto le icone e per la sospensione. AlexEmme Beach deriva da Deskland Preview e conserva la [licenza GPLv3](theme/LICENSE.txt) e le [attribuzioni](theme/NOTICE.txt). L’atlante per i conigli si può riprodurre con `swift scripts/draw-rabbit.swift theme/assets/leccamuffo-run.png`.

[Verifiche](VERIFICHE.md)
