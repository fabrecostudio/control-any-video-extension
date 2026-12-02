# Control Any Video

Extensão para Chrome, Edge, Brave, Opera e qualquer navegador Chromium (Manifest V3, versão 114 ou mais nova). Ela deixa você avançar, voltar e pular para o ponto exato de qualquer `<video>` da página, inclusive no Instagram, em players sem controles e em sites que bloqueiam o avanço.

## Instalação (modo desenvolvedor)

1. Clone o repositório.
2. Abra `chrome://extensions` (no Edge: `edge://extensions`).
3. Ligue o **Modo do desenvolvedor**.
4. Clique em **Carregar sem compactação** e selecione a pasta do repositório.

As abas que já estavam abertas recebem a extensão na hora, sem precisar recarregar.

## Como usar

### Controles fixos ao lado do vídeo

Cada vídeo da página ganha uma barrinha com o tempo atual, `-10`, `-5`, play/pause, `+5`, `+10` e `⋯` (abre o painel completo). A posição depende do site:

| Site | Onde fica |
| --- | --- |
| Instagram (feed) | à direita do post, sempre visível |
| Instagram (Reels, Stories, post aberto) | à esquerda do vídeo, porque os botões do próprio Instagram ficam à direita |
| TikTok, Kwai, Facebook Reels, YouTube Shorts | à esquerda do vídeo |
| Facebook (feed) | à direita do post |
| YouTube (vídeo normal) | sem barra, porque o player já tem bons controles (painel e atalhos continuam funcionando) |
| Outros sites | dentro do vídeo, na borda esquerda, aparecendo quando o mouse passa por cima |

Antes de colocar a barra do lado de fora, a extensão confere se aquele espaço está vazio na tela. Se houver texto, botão ou imagem ali (janela estreita, por exemplo), ela tenta a próxima posição do template e, no fim, coloca a barra dentro do vídeo. A barra some quando o vídeo está coberto (comentários abertos, modal) ou fora da área visível de um carrossel.

Os templates ficam em `src/templates.js`. Para adicionar um site, inclua uma entrada com `host`, `path` (opcional) e a ordem de preferência em `place` (`left`, `right`, `below`, `inside`).

No popup dá para desligar a barra fixa por site.

### Atalhos e painel

| Ação | Como |
| --- | --- |
| Abrir o painel sobre o vídeo | `Alt+Shift+V` (no Mac: `Option+Shift+V`) |
| Voltar / avançar 10s | `Alt+Shift+J` / `Alt+Shift+L` |
| Play / pause | `Alt+Shift+K` |
| Mais controles | clique no ícone da extensão |

Com o painel aberto e focado:

- `←` / `→` voltam ou avançam 5s; com `Shift`, 1s
- `J` / `L` voltam ou avançam 10s, e `K` ou `Espaço` faz play/pause
- `,` / `.` andam um quadro para trás ou para frente
- `<` / `>` mudam a velocidade, e `M` liga/desliga o som
- `Esc` fecha o painel

O campo **Ir para** aceita `83`, `1:23`, `1:02:03`, `1h2m3s`, `90s`, `2min`, `50%`, `+30` e `-1:00`.

Se houver vários vídeos na página, use o botão **⇄** do painel ou a lista no popup para escolher. Para mudar os atalhos, vá em `chrome://extensions/shortcuts`. Também dá para definir atalhos para aumentar e diminuir a velocidade.

## Como passa pelos bloqueios

| Bloqueio do site | O que a extensão faz |
| --- | --- |
| Esconde os controles ou cobre o vídeo com uma camada | Coloca o próprio painel na *top layer* do navegador, acima de tudo, inclusive em tela cheia |
| Sobrescreve `currentTime` / `playbackRate` via JavaScript | Faz o seek a partir do *isolated world* da extensão, que usa os setters nativos e não passa pelas alterações da página |
| Desfaz o avanço (listeners de `seeking`/`timeupdate`) | Percebe que o tempo voltou, marca o vídeo como travado e repete o seek. A partir daí, o `guard.js` (que roda antes de qualquer script da página) ignora as tentativas da página de mudar o tempo ou a velocidade |
| Força a velocidade em 1x | O mesmo mecanismo, aplicado a `playbackRate` |
| Rouba as teclas digitadas | As teclas digitadas no painel não chegam aos listeners da página |
| Vídeo em shadow DOM fechado ou iframe de outro domínio | Procura em shadow roots fechados (`chrome.dom.openOrClosedShadowRoot`) e roda em todos os frames |
| Bloqueia picture-in-picture | Remove `disablePictureInPicture` (botão ⧉ do painel) |

O cadeado 🔒 no painel ou no popup mostra se o vídeo está travado e permite ligar ou desligar a trava manualmente. Com a trava ligada, os controles do próprio site também não conseguem mudar o tempo; desligue-a se quiser voltar a usá-los.

### Limitações

- Players que não usam `<video>` (canvas/WebGL) não são controláveis.
- Se o servidor não aceita *range requests* e o trecho ainda não foi baixado, não há como pular para ele.
- Em players com DRM (Netflix e similares), mudar o tempo por fora pode fazer o player mostrar erro.
- Se o site recarregar o vídeo (trocando o `src`) para impedir o avanço, a extensão avisa, mas não consegue impedir.
- Páginas internas do navegador (`chrome://`, loja de extensões) não aceitam extensões.

## Desenvolvimento

```
src/templates.js   # posição da barra fixa por site
src/guard.js       # MAIN world, document_start: trava as escritas da página quando o vídeo está marcado
src/content.js     # isolated world: encontra vídeos, seek/velocidade, barra fixa, painel e toasts
src/background.js  # atalhos globais: escolhe o frame com o vídeo mais relevante
src/popup.*        # popup da extensão
```

Para rodar os testes E2E (Chromium do Playwright com a extensão carregada, páginas que tentam impedir o avanço e páginas que imitam o layout do Instagram e do YouTube nos domínios reais):

```bash
npm install
npx playwright install chromium
npm run test:video   # gera tests/site/v.webm (precisa de ffmpeg)
npm test
```

Se preferir usar um Chrome que já está instalado, passe o caminho do executável: `CHROME_PATH=/caminho/do/chrome npm test`.

`npm run zip` gera `dist/control-any-video.zip` para distribuir ou publicar na Chrome Web Store / Edge Add-ons.
