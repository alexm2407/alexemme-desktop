# Audit di AlexEmme Maree

Revisione dell’11 dicembre 2026, dalla versione 0.5.2 alla 0.5.3. Esaminati i sorgenti Swift e JavaScript, le risorse del bundle, le prove automatiche e i vincoli di distribuzione.

## Correzioni

| Priorità | Riscontro | Intervento |
| --- | --- | --- |
| Alta | WebKit poteva fermarsi prima di dichiararsi pronto. I callback arrivati dopo una ricarica potevano interferire con la vista successiva. | Il controllo copre anche il caricamento iniziale, associa i callback alla navigazione corrente e limita il recupero a due tentativi. |
| Alta | La copertura delle finestre poteva risultare ancora valida subito dopo **Mostra scrivania**, anche quando macOS aveva già rilevato un clic sulla Scrivania. | Un clic confermato può riattivare brevemente il monitor interessato. Le pause manuali e di sistema e le esclusioni per icone e widget hanno precedenza. Corretto anche il calcolo dell’area utile quando AppKit e Quartz usano scale diverse. |
| Media | Dopo un errore della lettura in blocco, Finder poteva ripetere una richiesta lenta per molte icone. | La lettura di ripiego limita il numero di richieste, conserva i risultati parziali e si ferma al primo timeout o alla perdita del consenso. |
| Alta | Importare immagini o leggere lo sfondo per WebKit poteva occupare il thread dell’interfaccia. La validazione e la copia potevano usare letture diverse. | Lettura e importazione avvengono in background. I byte validati sono quelli salvati. L’app valida gli elementi prima di renderli visibili nel catalogo, rispetta i limiti anche alla riapertura e riduce i fotogrammi statici dei GIF. |
| Media | Gli sfondi statici potevano modificare le preferenze della scena animata e mostrare controlli che non si applicavano allo sfondo selezionato. | Preferenze separate per immagine e tema. Il timer rimane condiviso anche dopo il ripristino dell’aspetto. I controlli mostrati dipendono dal tipo di sfondo. |
| Media | Un ritardo di WebKit superiore a un secondo allungava la cadenza dello tsunami. Cambiare la frequenza delle onde poteva spostare di colpo le creste. | L’orologio dell’onda segue il tempo attivo, mentre lo spostamento dei soggetti resta limitato per fotogramma. La fase dell’onda è continua durante la regolazione. |
| Media | Trascinare un controllo della costa poteva ricostruire ripetutamente il terreno. A contesto WebGL perso potevano rimanere richieste di rendering pendenti. | Le modifiche ravvicinate confluiscono in un solo ricalcolo, con esclusioni aggiornate subito. La perdita del contesto annulla il lavoro pendente e lo sfondo statico evita risorse inutilizzate della scena. Un errore di apertura dell’immagine produce un messaggio visibile. |
| Media | Il compilatore segnalava che una firma del delegato WebKit non corrispondeva esattamente all’SDK. | La firma ora dichiara lo stesso isolamento dell’SDK per mantenere l’intercettazione delle navigazioni. |
| Bassa | Il confronto storico della palette dipendeva dal progetto separato del prototipo Deskland. | Il controllo scarica due revisioni fisse, verifica i checksum e utilizza un’esecuzione WebKit inclusa nel progetto mantenuto. |

Codice principale [host WebKit](AlexEmmeDesktop/WallpaperHost.swift), [Scrivania e Finder](AlexEmmeDesktop/DesktopInput.swift), [libreria sfondi](AlexEmmeDesktop/WallpaperLibrary.swift), [impostazioni](AlexEmmeDesktop/Settings.swift) e [renderer](theme/wallpaper.js).

## Verifica e limiti

Le prove Node, Swift e WebKit coprono geometria e clic, fasi delle onde, cambi di rotta, sospensione e ripresa, importazione, ripristino del timer e riapertura del renderer. Sono passate 12 suite Node, 3 eseguibili Swift e 9 prove WebKit. Nella finestra WebKit di prova, con la sessione sbloccata, la qualità Bilanciata ha prodotto 20 fotogrammi al secondo, il risparmio energetico 15 e la pausa zero. Il confronto storico ha riprodotto i 153.600 pixel diurni identici delle due revisioni di riferimento. [Comandi di verifica](VERIFICHE.md)

La prova del gesto del trackpad, la transizione fra monitor fisici con scale diverse e una misura prolungata di CPU, GPU e fluidità richiedono una sessione sbloccata. La build è universale. L’esecuzione su Intel e su macOS 14 resta da verificare sui relativi sistemi.

## Mac App Store

- **Distribuzione da GitHub.** La firma ad hoc è integra, ma la verifica di Gatekeeper della build ha restituito «rejected». Per distribuire il download con la convalida ordinaria di Gatekeeper servono una firma Developer ID e la notarizzazione. [Distribuzione su macOS](https://developer.apple.com/macos/distribution/)
- **Sandbox e Finder.** L’edizione attuale è firmata ad hoc e usa l’automazione Finder. Per il Mac App Store servono App Sandbox e la firma di distribuzione. Il dizionario Finder sul Mac verificato non espone un gruppo di scripting per l’accesso alle posizioni delle icone. L’edizione Store può partire con la costa dimostrativa e verificare separatamente un’eventuale eccezione Apple Events. Occorre provare anche i clic, i widget, gli sfondi importati e i permessi sulle cartelle nella build effettivamente sandboxed. [App Review, 2.4.5](https://developer.apple.com/app-store/review/guidelines/) · [Eccezioni Apple Events](https://developer.apple.com/library/archive/documentation/Miscellaneous/Reference/EntitlementKeyReference/Chapters/AppSandboxTemporaryExceptionEntitlements.html)
- **Dati e metadati.** La build Store richiede una verifica delle API soggette a dichiarazione, compresi orologio di sistema e preferenze. La lettura dei domini di Finder e WindowManager è un caso distinto dalle preferenze proprie e va valutata o rimossa per lo Store. Restano da preparare l’informativa, l’icona e i metadati del prodotto. [Dichiarazioni delle API](https://developer.apple.com/documentation/BundleResources/describing-use-of-required-reason-api) · [Scheda App Store](https://developer.apple.com/app-store/product-page/)
- **Licenze.** Il renderer deriva da Deskland Preview e usa codice GPLv3. Prima della distribuzione tramite Apple vanno verificati gli obblighi sul sorgente corrispondente e l’assenza di restrizioni aggiuntive, considerando i termini effettivi dello Store e i diritti sugli asset inclusi. L’edizione pubblica usa il coniglio sostitutivo. [GNU GPLv3](https://www.gnu.org/licenses/gpl-3.0.en.html) · [Termini Apple](https://www.apple.com/legal/internet-services/itunes/dev/stdeula/) · [Attribuzioni del tema](theme/NOTICE.txt)

## Nome proposto

**Maree Desktop** mantiene la continuità con il nome attuale e indica un’app per la Scrivania. Sottotitolo italiano **Isole animate sulla Scrivania**. Alternativa **Isole Vive**.

La ricerca preliminare nei cataloghi Mac italiano e statunitense non ha restituito corrispondenze esatte per i due nomi. La disponibilità va confermata in App Store Connect. Il nome **Dynamic Islands** è molto vicino a **Dynamic Island®**, il nome di una funzione Apple. [Marchi Apple](https://www.apple.com/legal/intellectual-property/trademark/appletmlist.html) · [Riferimento per nome e sottotitolo](https://developer.apple.com/help/app-store-connect/reference/app-information/app-and-compliance-information/)
