# Chrome Web Store / Edge Add-ons: textos e respostas

Tudo o que o painel de desenvolvedor pede, pronto para colar. As imagens estão em `store/assets/` (gere de novo com `npm run store:assets`) e o pacote em `dist/control-any-video.zip` (`npm run zip`).

## Pacote

- Arquivo: `dist/control-any-video.zip`
- Versão: a do `manifest.json` (cada envio novo precisa de uma versão maior)

## Aba "Store listing"

| Campo | Valor |
| --- | --- |
| Nome | Control Any Video (vem do manifest) |
| Resumo | vem do manifest (`_locales/*/messages.json` → `extDescription`), em inglês, português e espanhol |
| Categoria | Tools (alternativa: Entertainment) |
| Idioma padrão | English |
| Ícone da loja | `store/assets/store-icon-128.png` |
| Capturas de tela (1280×800) | `store/assets/en/screenshot-1…5.png` (inglês) e `store/assets/pt_BR/…` (português) |
| Bloco promocional pequeno (440×280) | `store/assets/en/promo-small-440x280.png` |
| Bloco marquee (1400×560) | `store/assets/en/promo-marquee-1400x560.png` |
| Site oficial | https://fabreco.studio/en/products/control-any-video |
| URL de suporte | https://github.com/fabrecostudio/control-any-video-extension/issues |
| Vídeo promocional (YouTube, opcional) | depois, com o `app-tutorial` do edit-labs-ai |

### Descrição: English

```
Control Any Video adds a progress bar to Instagram Reels on desktop so you can rewind a few seconds or jump to an exact timestamp. It also adds playback controls to embedded videos and other web video players.

WHAT IT DOES
• Controls beside every video: −10, −5, play/pause, +5 and +10. Always visible on Instagram, TikTok and Reels; on other sites they appear when you point at the video.
• A progress bar where there is none: Instagram and Reels get a thin seek bar. Point at it to see the time, click or drag to jump.
• Jump to the exact second: type the minutes and seconds (and hours, for long videos).
• Any speed in one click, from 0.25× to 4×.
• Works when the site fights back: if a player undoes your skip or forces normal speed, the extension keeps your choice.
• Frame-by-frame stepping, picture-in-picture and keyboard shortcuts: Alt+Shift+J / K / L to go back, pause and go forward, Alt+Shift+V for the full panel.
• Drag the control bar anywhere around the video: beside, above, below or over it.
• Turn it off on sites you choose: add a site by hand and the bars stay away from it and its subdomains.
• On feed sites, only the video you are watching shows the controls.
• Works with embedded players and videos inside other sites' frames.
• Available in English, Portuguese and Spanish.

PRIVACY
No analytics, no ads, no accounts, no tracking. Nothing you watch leaves your browser; the extension only saves your preferences. It is open source, so every line can be checked:
https://github.com/fabrecostudio/control-any-video-extension

WHY IT ASKS FOR ACCESS TO ALL SITES
Videos can be on any page, so the extension runs on the pages you open to find them and add the controls. Everything happens locally, in your browser.

GOOD TO KNOW
It controls the video that is already playing in your browser. It does not download videos or get around DRM. Some services, such as courses that require full viewing, forbid skipping in their terms; respecting them is up to you.

Made by Fabreco Studio: https://fabreco.studio/en/products/control-any-video
```

### Descrição: Português (Brasil)

```
O Control Any Video adiciona uma barra de progresso aos Reels do Instagram no computador para você voltar alguns segundos ou ir direto a um ponto exato. A extensão também adiciona controles de reprodução a vídeos incorporados e outros players na web.

O QUE ELE FAZ
• Controles ao lado de cada vídeo: −10, −5, play/pause, +5 e +10. Sempre visíveis no Instagram, TikTok e Reels; nos outros sites, aparecem quando você passa o mouse pelo vídeo.
• Barra de progresso onde não tem: Instagram e Reels ganham uma linha fina embaixo do vídeo. Passe o mouse para ver o tempo, clique ou arraste para pular.
• Ir para o segundo exato: digite os minutos e os segundos (e as horas, em vídeos longos).
• Qualquer velocidade num clique, de 0,25× a 4×.
• Funciona quando o site bloqueia: se o player desfaz o avanço ou força a velocidade normal, a extensão mantém a sua escolha.
• Avanço quadro a quadro, picture-in-picture e atalhos de teclado: Alt+Shift+J / K / L para voltar, pausar e avançar, Alt+Shift+V para o painel completo.
• Arraste a barra de controles para onde quiser: ao lado, acima, abaixo ou sobre o vídeo.
• Desative nos sites que você escolher: adicione um site manualmente e as barras não aparecem nele nem nos subdomínios.
• Em sites de feed, só o vídeo que você está assistindo mostra os controles.
• Funciona em players incorporados e em vídeos dentro de outros sites.
• Em português, inglês e espanhol.

PRIVACIDADE
Sem analytics, sem anúncios, sem conta, sem rastreamento. Nada do que você assiste sai do seu navegador; a extensão só salva as suas preferências. O código é aberto, dá para conferir cada linha:
https://github.com/fabrecostudio/control-any-video-extension

POR QUE ELA PEDE ACESSO A TODOS OS SITES
Vídeos podem estar em qualquer página, então a extensão roda nas páginas que você abre para encontrá-los e adicionar os controles. Tudo acontece localmente, no seu navegador.

BOM SABER
Ela controla o vídeo que já está tocando no seu navegador. Não baixa vídeos nem contorna DRM. Alguns serviços, como cursos que exigem assistir ao vídeo inteiro, proíbem pular partes nos termos de uso; respeitar esses termos é responsabilidade de quem usa.

Feito pela Fabreco Studio: https://fabreco.studio/pt-BR/products/control-any-video
```

### Descrição: Español

```
Control Any Video añade una barra de progreso a los Reels de Instagram en el ordenador para que puedas retroceder unos segundos o saltar a un punto exacto. La extensión también añade controles de reproducción a videos insertados y otros reproductores web.

QUÉ HACE
• Controles junto a cada video: −10, −5, reproducir/pausar, +5 y +10. Siempre visibles en Instagram, TikTok y Reels; en otros sitios aparecen al pasar el mouse por el video.
• Una barra de progreso donde no la hay: Instagram y Reels tienen una línea fina debajo del video. Pasa el mouse para ver el tiempo, haz clic o arrastra para saltar.
• Ir al segundo exacto: escribe los minutos y los segundos (y las horas, en videos largos).
• Cualquier velocidad en un clic, de 0,25× a 4×.
• Funciona cuando el sitio lo bloquea: si el reproductor deshace tu avance o fuerza la velocidad normal, la extensión mantiene tu elección.
• Avance fotograma a fotograma, imagen en imagen y atajos de teclado: Alt+Shift+J / K / L para retroceder, pausar y avanzar, Alt+Shift+V para el panel completo.
• Arrastra la barra de controles adonde quieras: al lado, arriba, abajo o sobre el video.
• Desactívala en los sitios que elijas: añade un sitio a mano y las barras no aparecen en él ni en sus subdominios.
• En sitios de feed, solo el video que estás viendo muestra los controles.
• Funciona con reproductores insertados y videos dentro de otros sitios.
• En español, inglés y portugués.

PRIVACIDAD
Sin analíticas, sin anuncios, sin cuentas, sin rastreo. Nada de lo que ves sale de tu navegador; la extensión solo guarda tus preferencias. Es de código abierto, puedes revisar cada línea:
https://github.com/fabrecostudio/control-any-video-extension

POR QUÉ PIDE ACCESO A TODOS LOS SITIOS
Los videos pueden estar en cualquier página, así que la extensión se ejecuta en las páginas que abres para encontrarlos y añadir los controles. Todo ocurre localmente, en tu navegador.

BUENO SABER
Controla el video que ya se está reproduciendo en tu navegador. No descarga videos ni evita el DRM. Algunos servicios, como cursos que exigen ver el video completo, prohíben saltar partes en sus términos; respetarlos es responsabilidad de quien la usa.

Hecho por Fabreco Studio: https://fabreco.studio/en/products/control-any-video
```

## Aba "Privacy practices"

**Single purpose (finalidade única)**

```
Give the user playback controls (skip forward, go back, jump to an exact time, change speed) for the videos on the pages they visit, including players that hide their controls or block seeking.
```

**Justificativas de permissões**

| Permissão | Justificativa |
| --- | --- |
| `scripting` | `Runs the playback commands chosen in the toolbar popup or with a keyboard shortcut (skip, seek, speed) in the frame that contains the video, and adds the extension to tabs that were already open when it is installed.` |
| `storage` | `Saves the user's preferences: language, whether the control bar and the progress bar are on, and the list of sites where the user turned the bar off or added it by hand, and where the user placed the control bar on each site.` |
| Host permission `<all_urls>` | `Videos can appear on any website, including inside embedded frames. The content script has to run on the pages the user opens to find video elements and draw the controls next to them. Page content is only read locally to locate videos; nothing is collected or transmitted.` |

**Código remoto:** `No, I am not using remote code.` Todo o código está no pacote.

**Uso de dados:** não marcar nenhum tipo de dado (a extensão não coleta nada). Marcar as três declarações:

- I do not sell or transfer user data to third parties, outside of the approved use cases.
- I do not use or transfer user data for purposes that are unrelated to my item's single purpose.
- I do not use or transfer user data to determine creditworthiness or for lending purposes.

**URL da política de privacidade**

```
https://fabreco.studio/en/privacy-policy#control-any-video
```

## Aba "Distribution"

- Pagamento: gratuito
- Visibilidade: pública
- Regiões: todas

## Microsoft Edge Add-ons (Partner Center)

Mesmo pacote e mesmos textos. Campos diferentes:

- Categoria: Productivity
- Search terms (até 7): `video controls`, `skip video`, `instagram`, `reels`, `seek bar`, `playback speed`, `rewind`
- Notas para a certificação: `No account or setup is needed. Open any page with a video (for example an Instagram post) and use the bar beside it, or press Alt+Shift+V for the full panel.`
