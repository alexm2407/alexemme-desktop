# Maree Desktop per il Mac App Store

Versione 0.6.1, build 13. Nome proposto per la scheda **Maree Desktop** e sottotitolo italiano **Isole animate sulla Scrivania**. La descrizione della scheda deve rispecchiare le funzioni presenti nel binario che verrà effettivamente inviato.

## Configurazioni Xcode

| Schema | Uso | Isole |
| --- | --- | --- |
| `AlexEmmeDesktop` | App locale firmata ad hoc. Conserva l’identificativo `it.alexemme.desktop` e la posizione delle preferenze e della libreria già presenti. | Finder con consenso, widget e isole dimostrative. |
| `Maree Desktop Store` | Variante App Sandbox, con lettura dei file che l’utente sceglie in `NSOpenPanel`. Include l’icona, il manifest di privacy e l’atlante sostitutivo. | Zone attorno ai widget rilevati e costa dimostrativa. |
| `Maree Desktop Store Finder` | Variante sperimentale, con App Sandbox e un’eccezione Apple Events limitata a `com.apple.finder`. L’archiviazione è disabilitata nello schema sperimentale. | Tenta l’accesso Finder solo su richiesta esplicita. In assenza di accesso passa alla costa dimostrativa. |

Per importare un pacchetto con un manifest che fa riferimento a un’immagine, nell’edizione sandbox si seleziona la cartella che contiene entrambi. Immagini e file di impostazioni senza immagine si possono selezionare singolarmente. La libreria conserva una copia locale dei contenuti importati. [Accesso ai file da App Sandbox](https://developer.apple.com/documentation/security/accessing-files-from-the-macos-app-sandbox)

## Come mantenere le isole delle icone

Maree Desktop usa le posizioni restituite da Finder via Apple Events. Se Finder concede l’accesso, l’app legge la geometria in sola lettura. Il dizionario Finder del Mac verificato espone i gruppi `com.apple.private.siri` e `com.apple.finder.trash`. Le proprietà `desktop position` e `bounds` delle icone non sono comprese in quei gruppi. L’eccezione documentata per questo caso è `com.apple.security.temporary-exception.apple-events`, qui limitata a Finder. La variante candidata evita le preferenze di Finder e WindowManager e usa i dati del dizionario Finder. [Entitlement Apple Events](https://developer.apple.com/library/archive/documentation/Miscellaneous/Reference/EntitlementKeyReference/Chapters/AppSandboxTemporaryExceptionEntitlements.html)

Il consenso macOS dell’utente e l’accettazione dell’entitlement da Apple sono verifiche distinte. Per proporre l’eccezione, la motivazione tecnica è che la costa segue soltanto le coordinate degli elementi della Scrivania. Apple richiede di spiegare l’uso in App Store Connect. Non risulta un’API pubblica equivalente per la posizione delle singole icone. Il consenso alla lettura di una cartella fornisce i file, mentre permessi e posizione delle icone sono dati diversi. Si può distribuire la build con widget e isole dimostrative anche se il percorso per Finder resta in verifica. [Informazioni App Sandbox per App Store Connect](https://developer.apple.com/help/app-store-connect/reference/app-uploads/app-sandbox-information/)

## Firma e account Apple

L’archivio tecnico locale è una prova di compilazione universale. La firma per lo Store dipende dall’iscrizione valida all’Apple Developer Program, dal team che possiede il bundle ID e dalle autorizzazioni dell’account. Per firmare, Xcode può usare un certificato Apple Distribution nel Portachiavi oppure la firma gestita da Apple, se disponibile per il team e il ruolo. La creazione manuale di un certificato di distribuzione richiede il ruolo Account Holder o Admin. Per la revisione serve Account Holder, Admin o App Manager. [Certificati](https://developer.apple.com/help/account/certificates/certificates-overview/) · [Firma gestita da Apple](https://developer.apple.com/help/account/certificates/cloud-managed-certificates/) · [Ruoli App Store Connect](https://developer.apple.com/help/app-store-connect/reference/account-management/role-permissions/)

Il controllo locale del Portachiavi non ha trovato identità di firma valide. In Xcode la scheda **Apple Accounts** mostrava **Sign In…**, e il portale Apple Developer in Chrome richiedeva a sua volta l’accesso. La verifica del team, dell’iscrizione, del ruolo e della disponibilità di `it.alexemme.desktop` richiede una sessione autenticata. Il bundle ID presente nel progetto identifica anche la versione locale esistente. Prima della prima registrazione nello Store va confermato nel team prescelto.

## Licenza e materiali della scheda

Prima dell’invio rimane da risolvere la compatibilità della distribuzione con la GPLv3 delle parti derivate da Deskland. L’edizione Store incorpora l’atlante pubblico sostitutivo e l’icona creata per questa versione. Il manifest di privacy dichiara gli accessi a preferenze, tempo di attività e file per le funzioni effettive dell’app. L’informativa qui allegata è pronta per la revisione e andrà resa disponibile tramite un indirizzo pubblico prima della presentazione. [Analisi della licenza](LICENZA-STORE.md) · [Informativa](PRIVACY.md) · [Manifest di privacy Apple](https://developer.apple.com/documentation/bundleresources/privacy-manifest-files)

Per ottenere un archivio tecnico senza firmarlo o inviarlo, da una copia del progetto con Xcode selezionato:

```sh
xcodebuild -project AlexEmmeDesktop.xcodeproj \
  -scheme 'Maree Desktop Store' -destination 'generic/platform=macOS' \
  -archivePath 'dist/Maree Desktop Store.xcarchive' \
  CODE_SIGNING_ALLOWED=NO archive
```
