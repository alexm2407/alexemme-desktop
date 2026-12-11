# Verifiche di Maree Desktop

## Build e avvio

- Build **Release arm64** con Xcode 27.2 su macOS 27.2.1. La firma locale ad hoc e tutte le risorse del bundle sono state verificate.
- La finestra dell’app ha caricato il file HTML dal bundle e ha mostrato il mare, l’orologio e il timer. La prima prova da `file:` ha rivelato che WebKit rende non leggibile la tela contenente i PNG delle palme. Nella build finale l’host passa le cinque immagini incorporate dal bundle, così il paesaggio e le palme usano lo stesso isolamento offline.
- La build finale è stata riaperta sul Mac. La sua finestra desktop ha mostrato le palme, il faro, i velieri, i pellicani, i widget e Leccamuffo accanto a un passeggiatore.
- Una seconda verifica in WKWebView ha usato direttamente le risorse della build finale. Grafica e palme si sono avviate da `file:`. Il test ha osservato la sospensione e la ripresa del rendering e ha ripristinato il timer in una nuova vista con `00:59` ancora disponibili.

## Leccamuffo

- L’atlante contiene i 16 fotogrammi originali di corsa, otto per direzione. La vista usa una cella di **12,4 × 14,26 pixel CSS** e mantiene l’aspetto dell’originale.
- Il test offline ha registrato **30 disegni effettivi** di Leccamuffo. Il test Node verifica entrambe le direzioni, la scala, l’appoggio sul terreno, gli ostacoli, la costa durante i cambiamenti, lo Tsunami, la modalità notte e la disattivazione.
- L’app usa lo stesso tema nel quale era già stato verificato l’effetto Tsunami. Il personaggio segue percorsi sulla sabbia asciutta e cerca un nuovo tratto idoneo se la costa si sposta.

## Scrivania macOS

- Sette controlli hanno verificato la copertura parziale e totale di schermi tramite rettangoli di più finestre. Il test di conversione delle coordinate copre monitor virtuali con origine negativa.
- Dopo il consenso di **Automazione**, la versione 0.2.0 ha letto le icone reali sul Mac. Il pannello ha confermato il collegamento al Finder e la scena ha mostrato una nuova isola centrale e la terra lungo il bordo destro. Le prove con icone separate, icone vicine e spostamento usano anche rettangoli sintetici ripetibili.

## Revisione di colori e pellicani

- Il confronto a tempo e terreno fissi ha prodotto **153.600 pixel diurni identici** allo shader di Spiaggia, a parità di seed, qualità e impostazioni. Al tramonto il confronto verifica che il turchese mantenga il rapporto verde/blu e che la sabbia resti avorio.
- I pellicani bianchi hanno collo raccolto, becco con tasca e remiganti scure. Le virate seguono il percorso e i battiti sono sfalsati fra gli individui. Verificati 2.850 fotogrammi simulati e sette pose in WKWebView. [Cornell Lab](https://www.allaboutbirds.org/guide/American_White_Pelican/id)
- La prova offline della scena aggiornata ha verificato l’avvio da file, Leccamuffo, la sospensione e il ripristino del timer.

## Fauna e palme nella versione 0.2.1

- I pellicani e i granchi sono rispettivamente al 53% e al 43% della scala lineare precedente. Il preset Relax prevede un granchio e Vivace tre.
- In una WKWebView con i file locali sono stati verificati tre conigli iniziali, un coniglio, cinque conigli e la disattivazione. I test delle traiettorie controllano distanza fra i conigli, ostacoli, terreno e allagamento.
- Le prove di WebKit verificano il battito e la deviazione degli uccelli, l’oscillazione delle fronde, i clic ripetuti e l’interruttore dei soli uccelli. L’azione ha priorità sull’increspatura e lascia invariati i clic riservati a icone, Dock e timer.
- La build 0.2.1 è stata avviata sul Mac. Il Finder è rimasto collegato e il pannello Impostazioni ha mostrato tre conigli e le reazioni degli uccelli attive.

## Timer e Mostra scrivania nella versione 0.2.2

- La prova WebKit verifica che **Durata…** invii una sola richiesta di apertura delle impostazioni, anche con gli effetti del puntatore spenti. Verifica le tre durate, la scadenza della fase in corso, l’azzeramento e il ripristino dopo aver riaperto la vista.
- La versione installata apre **Orologio e timer** dal widget. Digitando 37 minuti, il timer fermo ha mostrato `37:00`. Dopo la prova sono stati ripristinati e verificati i 25 minuti iniziali. Le posizioni delle icone del Finder sono ancora disponibili.
- L’app ricontrolla ogni 0,4 secondi i monitor coperti, così può riprendere appena la scrivania viene mostrata. I test di copertura e di geometria delle icone sono stati ripetuti. Nelle Impostazioni di Sistema è stata verificata la selezione **Solo in Stage Manager** con Stage Manager spento.

## Colonia, interazioni e importazione nella versione 0.3.0

- Simulato il ciclo della colonia da 2 a 15, il ritorno a 2 e la ripresa. I test coprono incontri, nascite, isole strette, clic, fuga dallo tsunami e ripopolamento.
- Verificati clic, fuga, immersione, ritirata dell’onda, ripopolamento ed effetto attenuato nei bacini chiusi. I test di copertura includono finestre che occupano l’area utile dello schermo e monitor con origine negativa.
- Il rilevamento della finestra sotto il puntatore raggiunge la Scrivania del Finder anche in presenza dei livelli trasparenti creati da Dock e WindowManager durante **Mostra scrivania**. Le finestre reali e le icone mantengono la priorità.
- Verificati importazione di PNG e GIF, generazione del primo fotogramma, configurazione dei temi, controllo dei percorsi nel manifest e rifiuto dei collegamenti simbolici nei pacchetti.
- Il PNG di prova è stato importato dal selettore dell’app installata. WebKit ha visualizzato l’immagine con l’orologio e il timer. Al termine è stato ripristinato AlexEmme Beach.
- In una prova WebKit bilanciata da 1.100 × 660 punti sono stati misurati circa 22 fotogrammi al secondo, 15 con risparmio energetico e 0 con il rendering sospeso. Il buffer è passato da 1.134.375 a 560.280 pixel.

## Profondità della scena e tsunami nella versione 0.3.1

- Verificato l’ordine di disegno di velieri, pellicani e gabbiani in WebKit. Il test confronta i colori dei pixel nelle zone in cui le sagome si incrociano e verifica che gli uccelli compaiano sopra le figure di terra e di mare.
- Provate tutte e cinque le varianti di palma con il framebuffer WebGL. I punti di entrambe le metà della chioma si spostano insieme durante un clic e la radice rimane fissa. Il clic segue la sagoma in movimento.
- Verificati l’inseguimento senza contatto, il rientro in acqua, l’immersione e il ricambio degli alligatori. Se lo tsunami inizia durante l’inseguimento, la fuga dall’onda ha la precedenza.
- I test del trasporto marino verificano l’intercettazione, il percorso continuo attorno agli ostacoli, l’approdo sulla sabbia, la dissolvenza e il ricambio in mare. Gli oggetti fuori dal fronte proseguono la loro rotta.

## Temi, coste e interazioni nella versione 0.4.0

- Provate l’importazione di due temi animati e la selezione indipendente dalla spiaggia predefinita. Il test copre la persistenza delle modifiche per tema, le durate condivise del timer e i formati immagine precedenti.
- Sul Mac, Calendario e Meteo sono stati identificati con i loro rettangoli reali al livello dei widget della Scrivania. Il test del campo costiero verifica che i loro bordi siano a terra e che il canale a mare rimanga aperto.
- In WebKit, il clic in due tempi mantiene il bersaglio per velieri, gabbiani, canoe e passeggiatori mentre si spostano. I widget nativi mantengono la priorità.
- Verificato il disegno delle ombre proiettate per gli uccelli e del movimento dell’ombra nelle cinque varianti di palma durante il clic. La radice resta ferma.
- Il confronto di pixel con e senza le rocce distingue quelle emerse sulla costa da quelle sui bassi fondali e conferma che il mare aperto conserva lo stesso aspetto.
- Ricostruita la geometria della Scrivania da 1.512 × 982 punti, con due widget in alto, l’icona centrale e la costa sul lato destro. Conigli e passeggiatori sono stati osservati sia sull’isola centrale sia nella parte bassa della costa. I due passeggiatori restano presenti con almeno dieci conigli in scena.
- Verificati la sopravvivenza nell’entroterra, la sommersione prolungata nella fascia costiera e il rientro dei mezzi in mare. Nelle simulazioni su due conformazioni della costa, i 139 soggetti intercettati dall’onda hanno raggiunto la sabbia e sono poi rientrati in mare.

## AlexEmme Maree 0.5.0

- Build universale per Apple Silicon e Intel. In WebKit da file locale sono stati verificati l’avvio con un fotogramma statico, la ripresa del rendering, il timer e le isole sotto i widget. Veliero, gabbiano, canoa e passeggiatore conservano il bersaglio del clic mentre si muovono.
- Il test dell’orologio dell’onda verifica la prima onda al secondo 300, la ripetizione al secondo 600, l’intervallo minimo di 42 secondi e l’arresto del conteggio durante la pausa.
- I test della scena verificano il faro in entrambi i sensi, il passaggio dell’onda tra più imbarcazioni e alligatori, i punti distinti di approdo e la ripresa in mare. Le prove della fauna marina controllano le emersioni degli squali, i salti dei pesci, i passaggi delle razze e le reazioni al clic.
- Il test WebKit delle palme controlla le fronde e le ombre in cinque varianti e verifica che i cocchi vengano disegnati al terzo clic. Il confronto del framebuffer distingue le rocce emerse e sommerse e conferma che il mare aperto conserva lo stesso aspetto.
- Nel test su 1.100 × 660 punti, il buffer scende da 1.134.375 a 560.280 pixel con il risparmio energetico. Il renderer in pausa produce zero fotogrammi. La prova si è svolta con il display del Mac in stop, quindi la frequenza della scena a Scrivania visibile resta da misurare.

## AlexEmme Maree 0.5.1

- Il rapporto di arresto della versione 0.4.0 mostra che una notifica sul risparmio energetico aveva fatto chiamare WebKit da un thread secondario. Il test invia la stessa notifica da quel tipo di thread e verifica che la nuova gestione la consegni al thread principale.

## AlexEmme Maree 0.5.2

- Verificati la prua orientata lungo la rotta, il moto in diagonale, la velocità di crociera, l’aggiramento degli ostacoli e l’orientamento durante lo tsunami.
- In WebKit, il clic in due tempi aggancia lo scafo o il pellicano anche quando il bersaglio si sposta prima del rilascio. Nello scenario di prova le rotte hanno cambiato direzione di circa 60° per il veliero, 58° per la canoa e 111° per il pellicano. Il test confronta le posizioni effettivamente disegnate con le traiettorie senza clic.
- Il test nativo della geometria verifica i clic in mare con dati Finder completi, parziali o assenti e l’esclusione di icone e trascinamenti.

## AlexEmme Maree 0.5.3

L’audit, le correzioni e i limiti ancora da provare sono descritti in [AUDIT.md](AUDIT.md).

## Maree Desktop 0.6.0

Il nuovo nome è applicato al bundle macOS, alla guida e al menu. La build include una nuova icona. La build locale conserva l’integrazione Finder. Sono passati i controlli Node, Swift e WebKit sul bundle locale, oltre alle prove di geometria e importazione nelle configurazioni Store. L’archivio tecnico è stato verificato per Apple Silicon e Intel, inclusi icona, privacy manifest e atlante pubblico. Le verifiche di firma e distribuzione sono descritte in [PREPARAZIONE-STORE.md](PREPARAZIONE-STORE.md).

## Maree Desktop 0.6.1

Il test di navigazione riproduce il passaggio in basso a sinistra su una Scrivania con icone, Dock e riquadro Concentrazione. Verifica anche il ritorno in acqua quando il rientro normale dopo lo tsunami è bloccato. Le prove WebKit misurano i pixel dell’ombra proiettata del veliero alla luce diurna e notturna, la rotazione diurna del faro e la sua inversione al clic.

Le risorse del tag pubblico sono verificate separatamente dalla copia locale. La release GitHub distribuisce il codice e gli asset pubblici con licenza GPLv3. [Distribuzione e licenza](DISTRIBUZIONE.md)

## Ripetere i controlli

Dalla radice del progetto, usa gli strumenti di sviluppo di Xcode, Node e Python 3. Il primo comando esegue le prove Node e Swift e verifica la coerenza del manifest. Il secondo esegue anche le prove WebKit con le risorse della build installata. Per misurare la cadenza a Scrivania visibile, esegui le prove WebKit con il display acceso e la sessione sbloccata.

```sh
./scripts/check.sh
./scripts/check.sh --webkit 'dist/Maree Desktop.app/Contents/Resources/theme'
```

Per ripetere il confronto storico della palette esegui il comando seguente. Scarica le revisioni fissate di Spiaggia e della versione pubblica 0.3.0, controlla i checksum e ripete il confronto in WebKit. Il controllo verifica la corrispondenza storica e le varianti di luce e non usa la scena più recente, che contiene cambiamenti intenzionali di colori e materiali.

```sh
./scripts/check-palette.sh
```
