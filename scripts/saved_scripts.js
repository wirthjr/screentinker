
// ==================== SCRIPT 1 ====================

    function toggleMobileMenu() {
      const drawer = document.getElementById('mobileDrawer');
      if (drawer) drawer.classList.toggle('open');
    }
    document.getElementById('mobileMenuBtn')?.addEventListener('click', toggleMobileMenu);

    // ==========================================
    // SIMULADOR DO PLAYER DE MÍDIA INDOOR (TV MOCKUP)
    // ==========================================
    (function () {
      // 1. Relógio & Data Oficial ao Vivo
      function updateClockAndDate() {
        const clockEl = document.getElementById('liveClock');
        const dateEl = document.getElementById('liveDate');
        const now = new Date();

        if (clockEl) {
          clockEl.textContent = now.toLocaleTimeString('pt-BR');
        }
        if (dateEl) {
          const options = { weekday: 'long', day: 'numeric', month: 'long' };
          const formattedDate = now.toLocaleDateString('pt-BR', options);
          dateEl.textContent = formattedDate.charAt(0).toUpperCase() + formattedDate.slice(1);
        }
      }
      setInterval(updateClockAndDate, 1000);
      updateClockAndDate();

      // 2. Rotação dos Spots Comerciais (Zona Principal)
      const slides = document.querySelectorAll('.tv-slide');
      const dots = document.querySelectorAll('.spot-dot');
      const counterEl = document.getElementById('tvSpotCounter');
      const progressBar = document.getElementById('tvSpotProgressBar');
      const SPOT_DURATION = 5500; // 5.5s para simulação fluida e cativante na landing page
      let currentSpot = 0;
      let spotTimer = null;
      let progressStart = Date.now();
      let animFrame = null;

      function updateProgressBar() {
        const elapsed = Date.now() - progressStart;
        const progress = Math.min(100, (elapsed / SPOT_DURATION) * 100);
        if (progressBar) {
          progressBar.style.width = progress + '%';
        }
        if (progress < 100) {
          animFrame = requestAnimationFrame(updateProgressBar);
        }
      }

      function showSpot(index) {
        if (!slides.length) return;
        currentSpot = (index + slides.length) % slides.length;

        slides.forEach((s, i) => {
          s.classList.toggle('active', i === currentSpot);
        });

        dots.forEach((d, i) => {
          d.classList.toggle('active', i === currentSpot);
        });

        if (counterEl) {
          counterEl.textContent = `${currentSpot + 1} / ${slides.length}`;
        }

        // Reinicia animação da barra de progresso
        progressStart = Date.now();
        if (animFrame) cancelAnimationFrame(animFrame);
        updateProgressBar();
      }

      function nextSpot() {
        showSpot(currentSpot + 1);
      }

      function startSpotLoop() {
        if (spotTimer) clearInterval(spotTimer);
        spotTimer = setInterval(nextSpot, SPOT_DURATION);
        showSpot(currentSpot);
      }

      dots.forEach((dot, idx) => {
        dot.addEventListener('click', () => {
          showSpot(idx);
          startSpotLoop(); // reinicia intervalo
        });
      });

      startSpotLoop();

      // 3. Rotação do Widget Lateral Dinâmico (Cotações, Destaque, Dica de Negócio)
      const dynamicTag = document.getElementById('tvDynamicTag');
      const dynamicCounter = document.getElementById('tvDynamicCounter');
      const dynamicContent = document.getElementById('tvDynamicContent');

      const dynamicCards = [
        {
          tag: '📈 COTAÇÕES',
          counter: '1/3',
          html: `
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 2px;">
              <span style="color: #94A3B8;">💵 Dólar:</span>
              <strong style="color: #10B981;">R$ 5,74 ▲</strong>
            </div>
            <div style="display: flex; justify-content: space-between; align-items: center;">
              <span style="color: #94A3B8;">💶 Euro:</span>
              <strong style="color: #EF4444;">R$ 6,08 ▼</strong>
            </div>
          `
        },
        {
          tag: '🔥 FLUXO LOCAL',
          counter: '2/3',
          html: `
            <div style="font-size: 11px; font-weight: 700; color: #FB923C; margin-bottom: 2px;">+1.200 Pessoas/Dia</div>
            <div style="font-size: 9.5px; color: #CBD5E1; line-height: 1.3;">Circulação contínua em frente a esta tela neste estabelecimento.</div>
          `
        },
        {
          tag: '💡 IMPACTO DOOH',
          counter: '3/3',
          html: `
            <div style="font-size: 11px; font-weight: 700; color: #38BDF8; margin-bottom: 2px;">+82% Recordação</div>
            <div style="font-size: 9.5px; color: #CBD5E1; line-height: 1.3;">Spots de 15s geram mais engajamento do que cartazes estáticos.</div>
          `
        }
      ];

      let currentDynamicIdx = 0;
      setInterval(() => {
        if (!dynamicContent) return;
        dynamicContent.style.opacity = '0';
        setTimeout(() => {
          currentDynamicIdx = (currentDynamicIdx + 1) % dynamicCards.length;
          const card = dynamicCards[currentDynamicIdx];
          if (dynamicTag) dynamicTag.textContent = card.tag;
          if (dynamicCounter) dynamicCounter.textContent = card.counter;
          dynamicContent.innerHTML = card.html;
          dynamicContent.style.opacity = '1';
        }, 250);
      }, 4500);

      // 4. Clima Dinâmico e Alternância de Métricas
      const weatherCity = document.getElementById('tvWeatherCity');
      const weatherTemp = document.getElementById('tvWeatherTemp');
      const weatherDesc = document.getElementById('tvWeatherDesc');
      const weatherIcon = document.getElementById('tvWeatherIcon');
      const weatherDetails = document.getElementById('tvWeatherDetails');

      const weatherVariations = [
        {
          city: 'Blumenau, SC',
          temp: '27°C',
          desc: 'Ensolarado',
          icon: '⛅',
          details: 'Máx 29°C • Mín 19°C • 💧 62%'
        },
        {
          city: 'Blumenau, SC',
          temp: '28°C',
          desc: 'Sensação 30°C',
          icon: '☀️',
          details: 'Vento 12 km/h • UV Alto (8)'
        },
        {
          city: 'Florianópolis, SC',
          temp: '26°C',
          desc: 'Parcialmente Nublado',
          icon: '🌤️',
          details: 'Máx 27°C • Mín 20°C • 💧 70%'
        }
      ];

      let weatherIdx = 0;
      setInterval(() => {
        if (!weatherCity || !weatherTemp) return;
        weatherIdx = (weatherIdx + 1) % weatherVariations.length;
        const w = weatherVariations[weatherIdx];
        weatherCity.textContent = w.city;
        weatherTemp.textContent = w.temp;
        weatherDesc.textContent = w.desc;
        if (weatherIcon) weatherIcon.textContent = w.icon;
        if (weatherDetails) weatherDetails.innerHTML = w.details;
      }, 8000);

    })();
  
// ==================== SCRIPT 2 ====================

    (function () {
      const grid = document.getElementById('pricingGrid');
      const tail = document.getElementById('pricingTail');
      const btnMonthly = document.getElementById('cycleMonthly');
      const btnAnnual = document.getElementById('cycleAnnual');
      if (!grid) return;

      // Planos cadastrados no banco de dados (renderização instantânea e fallback)
      let currentPlans = [
        {
          id: 'starter',
          name: 'starter',
          display_name: '1 Tela (Ponto Individual)',
          price_monthly: 100.0,
          price_yearly: 1000.0,
          max_devices: 1,
          max_storage_mb: 2048,
          remote_control: 1,
          remote_url: 1,
          priority_support: 0,
          active: 1
        },
        {
          id: 'pro',
          name: 'pro',
          display_name: 'Até 3 Telas (Rede Local)',
          price_monthly: 300.0,
          price_yearly: 3000.0,
          max_devices: 3,
          max_storage_mb: 6144,
          remote_control: 1,
          remote_url: 1,
          priority_support: 1,
          active: 1
        },
        {
          id: 'enterprise',
          name: 'enterprise',
          display_name: 'Redes & Franquias (Multi-Telas)',
          price_monthly: 0,
          price_yearly: 0,
          max_devices: -1,
          max_storage_mb: -1,
          remote_control: 1,
          remote_url: 1,
          priority_support: 1,
          active: 1
        }
      ];

      const numFormat = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      let cycle = 'monthly';

      function renderPlans() {
        const publicPlans = currentPlans.filter(p => p.active && p.id !== 'free' && (p.name || '').toLowerCase() !== 'free');

        grid.innerHTML = publicPlans.map(p => {
          const isAnnual = cycle === 'annual';
          const hasYearly = p.price_yearly > 0;
          const rawPrice = isAnnual && hasYearly ? (p.price_yearly / 12) : p.price_monthly;
          const isQuote = !(rawPrice > 0);
          const formattedPrice = isQuote ? 'Sob Consulta' : 'R$ ' + numFormat.format(rawPrice);
          const isFeatured = p.name === 'pro' || p.id === 'pro';

          // Itens gerados dinamicamente com base nas colunas do banco de dados
          const screensText = p.max_devices === -1
            ? '<strong>Telas Ilimitadas</strong>'
            : (p.max_devices === 1 ? '<strong>1 Tela</strong> (Ponto de exibição)' : '<strong>Até ' + p.max_devices + ' Telas</strong>');

          const storageText = p.max_storage_mb === -1
            ? 'Armazenamento em nuvem ilimitado'
            : (p.max_storage_mb >= 1024
              ? Math.round(p.max_storage_mb / 1024) + ' GB de armazenamento em nuvem'
              : p.max_storage_mb + ' MB de armazenamento em nuvem');

          const remoteCtrlText = p.remote_control
            ? 'Controle remoto e status em tempo real'
            : 'Operação e atualizações locais';

          const remoteUrlText = p.remote_url
            ? 'Multi-zonas, clima, notícias e widgets web'
            : 'Multi-zonas com vídeos e imagens';

          const supportText = p.priority_support
            ? '<strong>Suporte prioritário via WhatsApp</strong>'
            : 'Suporte técnico padrão';

          let yearlyInfo = '';
          if (isAnnual && hasYearly) {
            yearlyInfo = '<div style="font-size: 12px; color: var(--primary); margin-top: -8px; margin-bottom: 12px; font-weight: 600;">R$ ' + numFormat.format(p.price_yearly) + ' faturado anualmente</div>';
          } else if (!isQuote && hasYearly) {
            yearlyInfo = '<div style="font-size: 12px; color: var(--text-muted); margin-top: -8px; margin-bottom: 12px;">Economize no plano anual</div>';
          }

          let ctaBtn = '';
          if (!isQuote) {
            ctaBtn = '<a href="/app#/register?plan=' + encodeURIComponent(p.id || p.name) + '" class="btn ' + (isFeatured ? 'btn-primary' : 'btn-outline') + '" style="width: 100%; margin-top: 16px;">Assinar Agora</a>';
          } else {
            ctaBtn = '<a href="https://wa.me/5547997026699?text=Ol%C3%A1!%20Gostaria%20de%20um%20or%C3%A7amento%20para%20o%20plano%20' + encodeURIComponent(p.display_name || p.name) + '" target="_blank" class="btn btn-whatsapp" style="width: 100%; margin-top: 16px;">Falar com Consultor</a>';
          }

          const priceSuffix = !isQuote ? ' <span>/mês</span>' : '';
          const planTitle = p.display_name || p.name;
          const cardClass = isFeatured ? 'pricing-card featured' : 'pricing-card';

          return '<div class="' + cardClass + '">'
            + '<div>'
            + '<h3>' + planTitle + '</h3>'
            + '<div class="price">' + formattedPrice + priceSuffix + '</div>'
            + yearlyInfo
            + '<ul>'
            + '<li>' + screensText + '</li>'
            + '<li>' + storageText + '</li>'
            + '<li>' + remoteCtrlText + '</li>'
            + '<li>' + remoteUrlText + '</li>'
            + '<li>' + supportText + '</li>'
            + '<li>Operação 100% offline (cache local)</li>'
            + '</ul>'
            + '</div>'
            + ctaBtn
            + '</div>';
        }).join('');

        if (tail) {
          tail.innerHTML = '<div class="pricing-card" style="border: 1px dashed var(--border-light); background: rgba(255, 255, 255, 0.02); text-align: center; padding: 36px 20px; margin-top: 24px;">'
            + '<h3 style="font-size: 22px;">Projeto Especial ou Grande Rede Corporativa?</h3>'
            + '<p style="color: var(--text-muted); max-width: 550px; margin: 10px auto 20px; font-size: 14px; line-height: 1.5;">'
            + 'Possui dezenas ou centenas de telas para franquias, supermercados ou projetos corporativos? Fale com a equipe Arco Tech para condições e SLA sob medida.'
            + '</p>'
            + '<a href="https://wa.me/5547997026699?text=Ol%C3%A1!%20Gostaria%20de%20um%20or%C3%A7amento%20para%20grande%20rede%20de%20telas" target="_blank" class="btn btn-whatsapp" style="margin: 0 auto;">'
            + 'Solicitar Cotação Personalizada'
            + '</a>'
            + '</div>';
        }
      }

      // Renderização inicial imediata
      renderPlans();

      btnMonthly?.addEventListener('click', () => {
        cycle = 'monthly';
        btnMonthly.classList.add('active');
        btnAnnual?.classList.remove('active');
        renderPlans();
      });

      btnAnnual?.addEventListener('click', () => {
        cycle = 'annual';
        btnAnnual.classList.add('active');
        btnMonthly?.classList.remove('active');
        renderPlans();
      });

      // Atualiza com dados frescos da API do banco de dados
      fetch('/api/subscription/plans')
        .then(r => {
          if (!r.ok) throw new Error('Status ' + r.status);
          return r.json();
        })
        .then(plans => {
          if (Array.isArray(plans) && plans.length > 0) {
            currentPlans = plans;
            renderPlans();
          }
        })
        .catch(err => {
          console.warn('[pricing] Usando dados locais dos planos:', err);
        });
    })();
  