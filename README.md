# Caderneta Financeira PWA (GitHub Pages)

Arquivos prontos para enviar ao repositório do **GitHub Pages** (`giliard31.github.io`):

- `index.html` — Estrutura da caderneta com 3 abas (Gastos, Reajuste, Depósitos), PIN e modais.
- `styles.css` — Tema claro, responsivo e otimizado para celular.
- `app.js` — Lógica de entradas (Dia 15 e Dia 30), gráficos em Canvas, reajuste salarial, margem segura, depósitos variáveis, PIN e backup JSON.
- `manifest.json` — Configuração PWA (`standalone`, ícones 192x192 e 512x512).
- `sw.js` — Service Worker para funcionamento offline.
- `icons/icon-192.png` e `icons/icon-512.png` — Ícones do aplicativo para a gaveta do Android.

## Como publicar no GitHub
1. Extraia o `.zip`.
2. Envie todos os arquivos (mantendo a pasta `icons/`) para o repositório do GitHub Pages.
3. Em **Settings → Pages**, garanta que o site está publicado na branch principal.
4. Abra o link no Chrome do Android e toque em **Instalar App** (ou no banner superior).
