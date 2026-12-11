# Control Any Video

[![CI](https://github.com/fabrecostudio/control-any-video-extension/actions/workflows/ci.yml/badge.svg)](https://github.com/fabrecostudio/control-any-video-extension/actions/workflows/ci.yml)
[![CodeQL](https://github.com/fabrecostudio/control-any-video-extension/actions/workflows/codeql.yml/badge.svg)](https://github.com/fabrecostudio/control-any-video-extension/actions/workflows/codeql.yml)
[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/fabrecostudio/control-any-video-extension/badge)](https://scorecard.dev/viewer/?uri=github.com/fabrecostudio/control-any-video-extension)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

[English](README.md) · **Português**

O Control Any Video adiciona uma barra de progresso aos Reels do Instagram no computador para você voltar alguns segundos ou ir direto a um ponto exato. A extensão também adiciona controles de reprodução a vídeos incorporados e outros players na web.

**[Instalar pela Chrome Web Store](https://chromewebstore.google.com/detail/control-any-video/dhpncdjeccpghcgncloebhiacjcobhkk)**

Funciona no Chrome, Edge, Brave, Opera e outros navegadores Chromium (versão 114 ou mais recente). Feito pela [Fabreco Studio](https://fabreco.studio/pt-BR/products/control-any-video), com código aberto sob a [licença MIT](LICENSE).

## Identidade visual

O logo é um triângulo de play que funciona como prisma: a metade de cima é a luz branca e a de baixo se abre no espectro. A interface é neutra (grafite e branco), e o espectro aparece só na marca, na barra de progresso e num traço fino da barra lateral. Para regenerar os ícones, rode `npm run icons`.

## Instalação pelo código-fonte (modo desenvolvedor)

1. Clone o repositório.
2. Abra `chrome://extensions` (no Edge: `edge://extensions`).
3. Ligue o **Modo do desenvolvedor**.
4. Clique em **Carregar sem compactação** e selecione a pasta do repositório.

As abas que já estavam abertas recebem a extensão na hora, sem precisar recarregar.

## Como usar

### Controles fixos ao lado do vídeo

Cada vídeo da página ganha uma barrinha com o tempo atual, `−10`, `−5`, play/pause, `+5`, `+10` e o botão de três pontos (abre o painel completo). A posição depende do site:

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

#### Mover a barra

Arraste a barra pela alça (⠿, ou de qualquer ponto dela) para onde quiser: à esquerda ou à direita do vídeo, em cima, embaixo, num canto ou sobre o vídeo. Um clique que se move menos de 5 px continua sendo clique normal.

- Do lado de fora à esquerda/direita ela fica vertical; em cima/embaixo, horizontal; sobre o vídeo mantém o formato. Clique duas vezes na alça para virá-la manualmente; a partir daí, arrastar mantém essa orientação (até você restaurar a posição).
- A posição é salva em relação ao vídeo (distância em pixels do lado de fora, ou fração do vídeo do lado de dentro), então acompanha o vídeo quando a página muda de tamanho. Fica salva por site e layout (feed e Reels do Instagram têm posições próprias) e sincroniza com o navegador.
- Sobre o vídeo, a barra só aparece com o mouse em cima dele, como no layout padrão de dentro. Em tela cheia, uma posição fora do vídeo volta para o template.
- Para restaurar: popup (este site) ou página de opções (qualquer site).

### Barra de progresso

Em sites cujo player não mostra a barra de progresso (Instagram, Facebook Reels, Kwai), a extensão desenha uma linha fina na parte de baixo do vídeo. Ela engrossa quando o mouse passa pelo vídeo e mostra o tempo do ponto sob o cursor; clique para pular ou arraste para procurar. Os sites com essa barra são marcados com `seekbar: true` em `src/templates.js`.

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
- `<` / `>` mudam a velocidade (ou clique no valor da velocidade para escolher direto na lista), e `M` liga/desliga o som
- `Esc` fecha o painel

Para ir a um ponto exato, use **Ir para**: digite os minutos e os segundos nas caixas `min` e `seg` e aperte Enter ou **Ir**. Em vídeos com mais de uma hora aparece também a caixa `h`. Ao digitar dois números, o cursor pula sozinho para a caixa seguinte.

Se houver vários vídeos na página, use o botão de trocar vídeo (setas) do painel ou a lista no popup para escolher. Para mudar os atalhos, vá em `chrome://extensions/shortcuts`. Também dá para definir atalhos para aumentar e diminuir a velocidade.

## Idiomas e configurações

A interface está em inglês, português e espanhol. Por padrão, o idioma segue o do navegador e, se não for nenhum desses três, a extensão usa inglês. Na página de configurações (ícone no canto do popup ou "Opções" em `chrome://extensions`) dá para:

- escolher o idioma manualmente;
- ligar ou desligar a barra de controles e a barra de progresso em todos os sites;
- religar os sites em que a barra foi desligada pelo popup;
- restaurar a posição automática da barra nos sites em que você a moveu;
- abrir a página de atalhos do navegador.

## Como passa pelos bloqueios

| Bloqueio do site | O que a extensão faz |
| --- | --- |
| Esconde os controles ou cobre o vídeo com uma camada | Coloca o próprio painel na *top layer* do navegador, acima de tudo, inclusive em tela cheia |
| Sobrescreve `currentTime` / `playbackRate` via JavaScript | Faz o seek a partir do *isolated world* da extensão, que usa os setters nativos e não passa pelas alterações da página |
| Desfaz o avanço (listeners de `seeking`/`timeupdate`) | Percebe que o tempo voltou, marca o vídeo como travado e repete o seek. A partir daí, o `guard.js` (que roda antes de qualquer script da página) ignora as tentativas da página de mudar o tempo ou a velocidade |
| Força a velocidade em 1x | O mesmo mecanismo, aplicado a `playbackRate` |
| Rouba as teclas digitadas | As teclas digitadas no painel não chegam aos listeners da página |
| Vídeo em shadow DOM fechado ou iframe de outro domínio | Procura em shadow roots fechados (`chrome.dom.openOrClosedShadowRoot`) e roda em todos os frames |
| Bloqueia picture-in-picture | Remove `disablePictureInPicture` (botão picture-in-picture do painel) |

O cadeado no painel (ou a opção "Impedir que o site desfaça os avanços" no popup) mostra se o vídeo está travado e permite ligar ou desligar a trava manualmente. Com a trava ligada, os controles do próprio site também não conseguem mudar o tempo; desligue-a se quiser voltar a usá-los.

### Limitações

- Players que não usam `<video>` (canvas/WebGL) não são controláveis.
- Se o servidor não aceita *range requests* e o trecho ainda não foi baixado, não há como pular para ele.
- Em players com DRM (Netflix e similares), mudar o tempo por fora pode fazer o player mostrar erro.
- Se o site recarregar o vídeo (trocando o `src`) para impedir o avanço, a extensão avisa, mas não consegue impedir.
- Páginas internas do navegador (`chrome://`, loja de extensões) não aceitam extensões.

## Desenvolvimento

```
src/i18n.js        # textos em inglês, português e espanhol
src/templates.js   # posição da barra fixa e barra de progresso por site
src/guard.js       # MAIN world, document_start: trava as escritas da página quando o vídeo está marcado
src/content.js     # isolated world: encontra vídeos, seek/velocidade, barra fixa, painel e toasts
src/background.js  # atalhos globais: escolhe o frame com o vídeo mais relevante
src/popup.*        # popup da extensão
src/options.*      # página de configurações
src/tips.js        # tooltips rápidos das páginas da extensão
src/util.js        # funções puras (tempo, velocidade, validação), cobertas por testes unitários
_locales/          # nome, descrição e atalhos traduzidos (manifest)
```

### Testes

```bash
npm install
npx playwright install chromium   # uma vez
npm run test:video                # gera os vídeos de teste (precisa de ffmpeg), uma vez
npm test                          # unitários + E2E
```

- `npm run test:unit` roda os testes unitários (`node --test`, sem navegador): formatação e interpretação de tempo, validação de min/seg, passos de velocidade, templates de sites, traduções completas nos três idiomas e integridade do `manifest.json`.
- `npm run test:e2e` roda as suítes E2E em Chromium **headless**, sem abrir janela, com a extensão carregada. Para rodar só algumas: `node tests/e2e/run-all.mjs panel popup`.

| Suíte | O que cobre |
| --- | --- |
| `blocking` | sites que desfazem o avanço, sobrescrevem `currentTime`, forçam 1×, escondem o vídeo em shadow DOM fechado ou iframe de outro domínio; avanço feito pelo próprio usuário logo depois de um nosso |
| `panel` | todos os botões do painel, "Ir para" (incluindo horas), menu de velocidade, cadeado, picture-in-picture, trocar vídeo, fechar, teclado e tooltips |
| `dock` | barra lateral em cada layout (feed e Reels do Instagram, YouTube, site genérico), todos os botões dela, barra de progresso (clique e arraste), vídeo coberto por modal e janela estreita |
| `popup` | todos os controles do popup, escolha entre vários vídeos, liga/desliga por site, links, páginas sem vídeo e páginas restritas, idiomas |
| `options` | idioma (e efeito nas páginas abertas), chaves globais, lista de sites desligados, link de atalhos |
| `shortcuts` | teclas declaradas e cada comando executado numa página, inclusive dentro de iframe |

Sobre os atalhos: o Chromium headless não passa teclas simuladas pelo sistema de atalhos do navegador, então `Alt+Shift+…` não pode ser "apertado" no teste. A suíte confere as teclas registradas e executa o mesmo handler que o `chrome.commands` chama.

Prints de cada etapa: `SHOTS_DIR=/alguma/pasta npm run test:e2e`. Para usar um Chrome já instalado no lugar do Chromium do Playwright: `CHROME_PATH=/caminho/do/chrome npm test`.

`npm run zip` gera `dist/control-any-video.zip` para distribuir ou publicar na Chrome Web Store / Edge Add-ons.

## Privacidade

A extensão não coleta, não envia e não vende dados. Ela lê a página só no seu navegador, para encontrar os vídeos, e guarda apenas as suas preferências (idioma, chaves de liga/desliga, os sites em que você desligou a barra e onde você a moveu) no armazenamento do navegador. Política completa: https://fabreco.studio/en/privacy-policy#control-any-video

## Segurança

- **Sem rede, sem código remoto.** A extensão não faz nenhuma requisição de rede, não carrega scripts de fora e nunca executa texto como código. Um teste (`tests/unit/security.test.mjs`) quebra o build se algo disso mudar ou se o manifest pedir uma permissão nova.
- **Permissões.** `storage` guarda as suas preferências; `scripting` e o acesso a todos os sites permitem que a barra chegue aos vídeos de qualquer página e das abas que já estavam abertas.
- **Verificações automáticas.** Cada push roda os testes unitários e E2E, a análise de código do [CodeQL](https://codeql.github.com/) e o [OpenSSF Scorecard](https://scorecard.dev/). O Dependabot mantém dependências e GitHub Actions atualizadas, e as Actions são fixadas pelo hash do commit.
- **Releases verificáveis.** Cada `.zip` da página de [Releases](https://github.com/fabrecostudio/control-any-video-extension/releases) é gerado pelo GitHub Actions a partir do commit da tag e tem uma [atestação de proveniência](https://docs.github.com/actions/security-for-github-actions/using-artifact-attestations) assinada. Para conferir:

  ```sh
  gh attestation verify control-any-video.zip -R fabrecostudio/control-any-video-extension
  ```

Achou uma vulnerabilidade? Veja o [SECURITY.md](SECURITY.md); por favor, não abra uma issue pública.

## Uso responsável

A extensão controla o vídeo que já está tocando no seu navegador; ela não baixa conteúdo nem contorna DRM. Alguns serviços (por exemplo, cursos que exigem assistir ao vídeo inteiro) proíbem pular partes nos seus termos de uso. Respeitar esses termos é responsabilidade de quem usa.

## Licença e marca

O código está sob a [licença MIT](LICENSE). O nome "Control Any Video" e o logo do prisma são marcas da Fabreco Studio e não fazem parte da licença: se publicar um fork, use outro nome e outro logo.

