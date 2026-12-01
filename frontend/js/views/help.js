import { t, getLanguage } from '../i18n.js';

// The public how-to for the three cards that link to it (frontend/guides/).
const WLT_GUIDE = '/guides/digital-signage-widgets-layouts-transitions.html';

const GUIDES_EN = [
  { icon: '&#128250;', title: 'Setting Up a Display', steps: ['Download the APK or open the Web Player', 'Enter your server URL', 'Note the 6-digit pairing code', 'Click "Add Display" in the dashboard and enter the code', 'Assign content to the display\'s playlist'] },
  { icon: '&#128228;', title: 'Uploading Content', steps: ['Go to Content Library', 'Drag and drop files or click the upload area', 'Supports MP4, WebM, JPEG, PNG, GIF, WebP', 'Videos auto-detect duration and generate thumbnails', 'Use Remote URL to stream from external sources'] },
  { icon: '&#9881;', title: 'Using Widgets', steps: ['Go to Widgets and click "New Widget"', 'Choose a type: Clock, Weather, News Ticker, Text/HTML, Webpage and more', 'Configure the widget settings and Save', 'Add it to a playlist (+ Add Content, Widgets tab) and set its Zone', 'Publish the playlist'], link: WLT_GUIDE },
  { icon: '&#10024;', title: 'AI Content Design', steps: ['Open Designer and click the gear on the "AI generate" panel', 'Add an OpenAI-compatible text endpoint + model (OpenAI cloud, or a local Ollama)', 'Optional: pick an image provider for AI backgrounds (OpenAI, or local Stable Diffusion / ComfyUI)', 'Type a prompt, click "Generate design", then tweak and Publish', 'Run it fully local + free — see docs/local-ai-setup.md'] },
  { icon: '&#128203;', title: 'Multi-Zone Layouts', steps: ['Go to Layouts and create a new layout or use a template', 'Drag zones to position them on the canvas', 'Resize using the corner handle', 'Pick the layout in a playlist\'s Layout row (or set it on the screen)', 'Set each playlist item\'s Zone: each zone plays its own items'], link: WLT_GUIDE },
  { icon: '&#127902;', title: 'Transitions', steps: ['Go to Widgets, click "New Widget" and choose Transition', 'Pick one or more effects and a duration', 'Add it to the playlist and set its Zone to the zone it should affect', 'It only changes the items in its own zone: use one per zone', 'Inside zones only the Raspberry Pi, Windows and Mac player draws the effect (Roku fades); other players cut'], link: WLT_GUIDE },
  { icon: '&#128197;', title: 'Content Scheduling', steps: ['Go to Schedule and select a device', 'Click "Add Schedule" to create a time slot', 'Set start/end times and recurrence rules', 'Higher priority schedules override lower ones', 'Content auto-switches based on the schedule'] },
  { icon: '&#128421;', title: 'Remote Control', steps: ['Go to a device\'s detail page', 'Click the "Remote Control" tab', 'Click "Start Remote" to begin streaming', 'Use the d-pad, volume, and power buttons', 'Click anywhere on the screen to simulate a tap'] },
  { icon: '&#128433;', title: 'Kiosk/Touchscreen', steps: ['Go to Kiosk and create a new page', 'Add buttons with labels, icons, and actions', 'Configure the idle screen timeout', 'Preview the page in the editor', 'Assign to a device as a widget'] },
  { icon: '&#127916;', title: 'Video Walls', steps: ['Go to Video Walls and create a new wall', 'Drag displays onto the canvas and arrange them to match the PHYSICAL wall', 'Panel hung sideways? Select it and set "How this panel is mounted" — no need to pre-rotate your video', 'Set bezel compensation if needed, then "Fit player to screens"', 'Assign a playlist to play across all displays', 'The Panels list below the canvas shows each screen\'s online state and links to its device page'] },
];

const GUIDES_PT = [
  { icon: '&#128250;', title: 'Configurando uma Tela', steps: ['Baixe o APK para Android ou abra o Web Player no navegador', 'Informe a URL do seu servidor ScreenTinker / Arco Indoor', 'Anote o código de pareamento de 6 dígitos exibido na TV', 'Clique em "Adicionar Tela" no painel e digite o código', 'Atribua conteúdo à playlist da tela para iniciar a reprodução'] },
  { icon: '&#128228;', title: 'Enviando Conteúdo', steps: ['Acesse a Biblioteca de Conteúdo no menu', 'Arraste e solte arquivos ou clique na área de upload', 'Formatos suportados: MP4, WebM, JPEG, PNG, GIF, WebP', 'Vídeos detectam automaticamente a duração e geram miniaturas', 'Utilize a opção URL Remota para transmitir de fontes externas'] },
  { icon: '&#9881;', title: 'Usando Widgets', steps: ['Vá em Widgets e clique em "Novo Widget"', 'Escolha um tipo: Relógio, Clima, Notícias, Texto/HTML, Senha, etc.', 'Configure as opções do widget e clique em Salvar', 'Adicione-o a uma playlist (+ Adicionar Conteúdo, aba Widgets) e defina sua Zona', 'Publique a playlist para atualizar as telas'], link: WLT_GUIDE },
  { icon: '&#10024;', title: 'Design com Inteligência Artificial', steps: ['Abra o Designer e clique na engrenagem no painel "Gerar com IA"', 'Cadastre um endpoint compatível com OpenAI (OpenAI Cloud ou Ollama local)', 'Opcional: defina um provedor de imagens (OpenAI, Stable Diffusion ou ComfyUI)', 'Digite um prompt, clique em "Gerar design", revise e Publique', 'Pode rodar 100% local e gratuito — consulte docs/local-ai-setup.md'] },
  { icon: '&#128203;', title: 'Layouts Multizona', steps: ['Acesse Layouts e crie um novo layout ou utilize um modelo existente', 'Arraste e posicione as zonas diretamente na tela de edição', 'Redimensione as caixas pelas alças nos cantos', 'Selecione o layout na playlist ou nas configurações da tela', 'Defina a Zona de cada item: cada área da tela roda seus conteúdos simultaneamente'], link: WLT_GUIDE },
  { icon: '&#127902;', title: 'Efeitos de Transição', steps: ['Vá em Widgets, clique em "Novo Widget" e selecione Transição', 'Escolha os efeitos visuais desejados e o tempo de duração', 'Adicione à playlist e defina a Zona onde o efeito deve ocorrer', 'O efeito atua apenas na sua respectiva zona: adicione uma por zona se desejar', 'Suportado nos players Raspberry Pi, Windows, Mac, Android e Web'], link: WLT_GUIDE },
  { icon: '&#128197;', title: 'Agendamento de Conteúdo', steps: ['Acesse Agendamentos e selecione a tela ou grupo de destino', 'Clique em "Adicionar Agendamento" para definir a programação', 'Configure data/hora de início e término, além das regras de repetição', 'Agendamentos com maior prioridade sobrepõem as programações normais', 'O conteúdo entra e sai do ar automaticamente conforme o horário'] },
  { icon: '&#128421;', title: 'Controle Remoto', steps: ['Abra a página de detalhes da tela desejada', 'Clique na aba "Controle Remoto"', 'Clique em "Iniciar Remoto" para abrir a transmissão ao vivo da tela', 'Use os direcionais virtuais, volume e botão de energia', 'Clique em qualquer ponto da visualização para simular um toque na tela'] },
  { icon: '&#128433;', title: 'Totem Interativo (Kiosk)', steps: ['Acesse Kiosk no menu e crie uma nova página interativa', 'Insira botões com ícones, textos e ações de navegação', 'Configure o tempo limite para retorno à tela inicial (inatividade)', 'Teste e pré-visualize o comportamento no próprio editor', 'Vincule a página a uma tela como um widget de tela cheia'] },
  { icon: '&#127916;', title: 'Painéis Video Wall', steps: ['Acesse Video Walls e clique em criar um novo painel', 'Arraste as telas para o espaço e organize-as conforme a montagem física real', 'Painel instalado na vertical? Selecione a tela e ajuste a montagem sem precisar girar o vídeo previamente', 'Configure a compensação de bordas (bezel) e clique em "Ajustar player às telas"', 'Atribua a playlist que será exibida sincronizada entre todos os displays', 'A listagem inferior mostra o status online de cada tela do conjunto'] },
];

const FAQ_EN = [
  { q: 'What devices are supported?', a: 'Android TV/tablets (APK), Raspberry Pi, Windows, ChromeOS, LG webOS, Samsung Tizen, Fire TV, and any device with a web browser.' },
  { q: 'How does the free trial work?', a: 'New accounts on the hosted service get a 14-day trial of the Pro plan with every feature unlocked and no card required. When it ends you move to the Free plan: nothing is deleted, and screens beyond the Free plan\'s limit pause until you choose a plan. Subscription shows the exact limits for each plan.' },
  { q: 'Can I use portrait mode displays?', a: 'Yes! Set the orientation to "Portrait" in the device\'s Info tab. The content will be rotated accordingly.' },
  { q: 'What happens when a device goes offline?', a: 'Devices cache content locally, so they continue playing their playlist even without internet. You\'ll receive an email alert after 5 minutes of being offline.' },
  { q: 'Can I self-host ScreenTinker?', a: 'Yes! Deploy the server on your own infrastructure. All data stays on your network. Set SELF_HOSTED=true in the environment.' },
  { q: 'How do I update the Android app?', a: 'The app checks for updates automatically every 30 minutes. You can also force an update from the device\'s Info tab in the dashboard.' },
  { q: 'What video formats are supported?', a: 'MP4 (H.264), WebM, AVI, MKV, MOV. For best compatibility, use MP4 with H.264 encoding.' },
  { q: 'Can I white-label the dashboard?', a: 'Yes! Go to Settings > White Label to customize the brand name, colors, logo, and domain.' },
  { q: 'How do I export proof-of-play reports?', a: 'Go to Reports, set your date range and filters, then click "Export CSV".' },
  { q: 'What is a video wall?', a: 'A video wall combines multiple displays into one large screen. For example, four TVs in a 2x2 grid showing one big image/video.' },
  { q: 'How do I build a wall from portrait (sideways-mounted) panels?', a: 'Arrange the tiles on the wall canvas exactly as the panels are hung — side by side stays side by side. Then select each tile and set "How this panel is mounted" to match how it was turned. The player rotates the content for you, so you do not need a pre-rotated copy of your video. While a display is in a wall, this setting replaces its own Orientation.' },
];

const FAQ_PT = [
  { q: 'Quais dispositivos são suportados?', a: 'Android TV e tablets (APK oficial), Raspberry Pi, Windows, ChromeOS, LG webOS, Samsung Tizen, Fire TV e qualquer aparelho com navegador web moderno.' },
  { q: 'Como funciona o período de teste gratuito?', a: 'Novas contas ganham 14 dias de teste com todas as funcionalidades liberadas e sem necessidade de cartão de crédito. Ao final, a conta migra para o plano Gratuito: nada é apagado e você escolhe quando assinar.' },
  { q: 'Posso usar telas na posição vertical (retrato)?', a: 'Sim! Basta selecionar a orientação "Retrato" na aba Informações do dispositivo. O conteúdo é rotacionado automaticamente para preencher a tela.' },
  { q: 'O que acontece quando uma tela perde a internet?', a: 'Os players gravam as mídias em cache local. Se a conexão cair, a programação continua passando normalmente sem interrupções. Você também recebe alertas se a tela permanecer desconectada.' },
  { q: 'Posso rodar em servidor próprio (Self-Hosted)?', a: 'Sim! Faça o deploy em seu próprio servidor ou VPS. Todos os dados permanecem na sua rede com controle total.' },
  { q: 'Como atualizar o aplicativo nas TVs Android?', a: 'O aplicativo consulta atualizações automaticamente a cada 30 minutos. Você também pode disparar a atualização remota na aba Informações do dispositivo no painel.' },
  { q: 'Quais formatos de mídia são suportados?', a: 'Vídeos MP4 (H.264), WebM, imagens JPEG, PNG, GIF animado, WebP, além de páginas web e feeds dinâmicos.' },
  { q: 'Posso colocar minha própria marca (White-Label)?', a: 'Sim! Em Configurações > White Label você personaliza nome da marca, logotipo, cores institucionais e domínio.' },
  { q: 'Como exporto relatórios de exibição (Proof of Play)?', a: 'Acesse Relatórios, defina o intervalo de datas, aplique os filtros desejados e clique no botão "Exportar CSV".' },
  { q: 'O que é um Video Wall?', a: 'É a união de múltiplos monitores ou televisores formando uma única grande tela contínua (ex: matriz 2x2 exibindo um mesmo vídeo expandido).' },
  { q: 'Como montar um Video Wall com telas instaladas na vertical?', a: 'Posicione as telas no painel na mesma disposição física em que estão fixadas na parede. Depois, marque cada painel com o ajuste "Como este painel está montado". O player rotaciona o corte do vídeo automaticamente.' },
];

export function render(container) {
  const isPt = getLanguage() === 'pt';
  const guides = isPt ? GUIDES_PT : GUIDES_EN;
  const faqs = isPt ? FAQ_PT : FAQ_EN;
  const guideLinkText = isPt
    ? 'Leia o guia completo, com imagens explicativas &rarr;'
    : 'Read the full guide, with screenshots &rarr;';

  container.innerHTML = `
    <div class="page-header">
      <div><h1>${t('help.title')}</h1><div class="subtitle">${t('help.subtitle')}</div></div>
    </div>

    <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:16px;margin-bottom:32px">
      ${guides.map(guide => `
        <div class="settings-section" style="margin:0">
          <h3 style="font-size:15px">${guide.icon} ${guide.title}</h3>
          <ol style="padding-left:20px;list-style:decimal;margin-top:8px">
            ${guide.steps.map(s => `<li style="color:var(--text-secondary);font-size:13px;line-height:1.8">${s}</li>`).join('')}
          </ol>
          ${guide.link ? `<a href="${guide.link}" target="_blank" rel="noopener" style="display:inline-block;margin-top:8px;font-size:13px">${guideLinkText}</a>` : ''}
        </div>
      `).join('')}
    </div>

    <div class="settings-section">
      <h3>${t('help.faq')}</h3>
      ${faqs.map(faq => `
        <div style="border-bottom:1px solid var(--border);padding:12px 0">
          <div style="font-weight:600;font-size:14px;margin-bottom:4px">${faq.q}</div>
          <div style="color:var(--text-secondary);font-size:13px">${faq.a}</div>
        </div>
      `).join('')}
    </div>

    <div class="settings-section">
      <h3>${t('help.shortcuts')}</h3>
      <div style="display:grid;grid-template-columns:auto 1fr;gap:8px 16px;font-size:13px">
        <kbd style="background:var(--bg-input);padding:2px 8px;border-radius:4px;font-family:monospace">Esc</kbd> <span style="color:var(--text-secondary)">${t('help.shortcut_esc')}</span>
        <kbd style="background:var(--bg-input);padding:2px 8px;border-radius:4px;font-family:monospace">F</kbd> <span style="color:var(--text-secondary)">${t('help.shortcut_f')}</span>
      </div>
    </div>
  `;
}

export function cleanup() { }
