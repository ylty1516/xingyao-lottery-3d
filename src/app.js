/**
 * StarAura 3D Raffle / 星耀年会 3D - Main Interactive Controller (EN / 中文 Bilingual)
 * Connects 3D engine, Web Audio synth, persistent store, Excel/CSV codec, and Ed25519 license check.
 */
(function (global) {
  'use strict';

  const THEME_ORDER = ['red-gold', 'cyber-star', 'black-gold'];
  const LAYOUT_ORDER = ['sphere', 'helix', 'galaxy'];

  function $(id) {
    return document.getElementById(id);
  }

  function t(key, vars) {
    return global.XY_I18N ? global.XY_I18N.t(key, vars) : key;
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 800);
  }

  // Cap visible toasts to 2 (auto-evict oldest) so modals & tabs are never obscured
  function showToast(msg, isError) {
    const container = $('toast-container');
    if (!container) return;
    while (container.children.length >= 2) {
      container.removeChild(container.firstChild);
    }
    const el = document.createElement('div');
    el.className = 'toast-item' + (isError ? ' error' : '');
    el.textContent = msg;
    container.appendChild(el);
    setTimeout(function () {
      el.style.opacity = '0';
      el.style.transform = 'translateY(-8px)';
      el.style.transition = 'all 0.22s ease';
      setTimeout(function () {
        if (el.parentNode) el.parentNode.removeChild(el);
      }, 240);
    }, 2600);
  }

  async function initApp() {
    const license = global.XY_LICENSE;
    const audio = global.XY_AUDIO;
    const xlsx = global.XY_XLSX;
    const sample = global.XY_SAMPLE;
    const i18n = global.XY_I18N;

    if (license && typeof license.restoreSavedLicense === 'function') {
      await license.restoreSavedLicense();
    }

    const edition = license ? license.EDITION : 'pro';
    const isOssLite = edition === 'oss';

    const store = new global.XY_STORE_CLASS();
    const canvas = $('lottery-canvas');
    const fxCanvas = $('fx-canvas');
    const engine = new global.XY_ENGINE3D_CLASS(canvas, fxCanvas);

    let isSpinning = false;
    let lastDrawnRound = null;
    let confirmResetWinnersUntil = 0;
    let confirmResetAllUntil = 0;

    if (isOssLite) {
      store.state.theme = 'red-gold';
      store.state.layout = 'sphere';
    }
    audio.setMuted(store.state.soundMuted);
    audio.setVolume(store.state.soundVolume);

    function setText(id, val) {
      const el = $(id);
      if (el) el.textContent = val;
    }

    function applyLanguageStaticUI() {
      const lang = i18n ? i18n.getLang() : 'zh';
      document.documentElement.lang = lang === 'en' ? 'en' : 'zh-CN';
      document.title =
        edition === 'pro' ? t('appTitlePro') : (edition === 'oss' ? t('appTitleOss') : t('appTitleDemo'));

      setText('label-lang-switch', t('langSwitchLabel'));
      $('btn-toggle-lang').title = t('langSwitchTitle');
      $('btn-brand-quick').title = t('brandQuickTitle');
      $('btn-toggle-sound').title = t('btnSoundTitle');
      $('btn-fullscreen').title = t('btnFullscreenTitle');
      setText('label-btn-winners', t('btnWinners'));
      setText('label-btn-settings', t('btnSettings'));
      $('btn-prev-prize').title = t('btnPrevPrize');
      $('btn-next-prize').title = t('btnNextPrize');
      setText('label-batch-draw', t('batchLabel'));
      setText('btn-quick-bonus', t('btnQuickBonus'));
      setText('label-pool-prefix', t('poolLabel'));
      setText('label-pool-unit', t('poolUnit'));
      setText('watermark-text', t('watermarkText'));
      setText('watermark-action', t('watermarkAction'));
      updateDrawButtonUI();

      // Winner overlay buttons
      setText('btn-winner-continue', t('btnWinnerContinue'));
      setText('btn-winner-redraw', t('btnWinnerRedraw'));
      setText('btn-winner-export-xlsx', t('btnWinnerExportXlsx'));
      setText('btn-winner-close', t('btnWinnerClose'));

      // Settings modal header & tabs
      setText('settings-modal-title', t('settingsTitle'));
      setText('tab-btn-roster', t('tabRoster'));
      setText('tab-btn-prizes', t('tabPrizes'));
      setText('tab-btn-winners', t('tabWinners'));
      setText('tab-btn-brand', t('tabBrand'));
      setText('tab-btn-license', t('tabLicense'));

      // Roster tab
      setText('drop-roster-title', t('dropRosterTitle'));
      setText('drop-roster-sub', isOssLite ? t('dropRosterSubOss') : t('dropRosterSub'));
      setText('label-roster-paste', t('pasteLabel'));
      $('roster-paste-input').placeholder = t('pastePlaceholder');
      setText('btn-import-paste', t('btnImportPaste'));
      setText('btn-load-sample-100', t('btnLoadSample'));
      setText('btn-download-template', t('btnDownloadTpl'));
      $('roster-search').placeholder = t('searchPlaceholder');
      setText('th-roster-idx', t('thIndex'));
      setText('th-roster-name', t('thName'));
      setText('th-roster-dept', t('thDept'));
      setText('th-roster-emp', t('thEmpNo'));
      setText('th-roster-status', t('thStatus'));

      // Prizes tab
      setText('btn-add-prize', t('btnAddPrize'));
      setText('btn-reset-prizes', t('btnResetPrizes'));
      setText('prizes-hint-text', t('prizesHint'));
      setText('th-prize-name', t('thPrizeName'));
      setText('th-prize-gift', t('thGift'));
      setText('th-prize-quota', t('thQuota'));
      setText('th-prize-batch', t('thBatch'));
      setText('th-prize-progress', t('thProgress'));
      setText('th-prize-actions', t('thActions'));

      // Winners tab
      setText('btn-export-xlsx', t('btnExportXlsx'));
      setText('btn-export-csv', t('btnExportCsv'));
      setText('btn-copy-winners', t('btnCopyWinners'));
      setText('btn-reset-winners', t('btnResetWinners'));
      setText('th-win-round', t('thRound'));
      setText('th-win-prize', t('thPrize'));
      setText('th-win-name', t('thName'));
      setText('th-win-dept', t('thDept'));
      setText('th-win-emp', t('thEmpNo'));
      setText('th-win-at', t('thWonAt'));
      setText('th-win-status', t('thStatusRedraw'));

      // Brand tab
      setText('label-company-name', t('labelCompany'));
      setText('label-event-subtitle', t('labelSubtitle'));
      setText('label-event-title', t('labelTitle'));
      setText('drop-logo-title', t('dropLogoTitle'));
      setText('btn-clear-logo', t('btnClearLogo'));
      setText('label-theme-section', t('labelThemeSection'));
      setText('label-layout-section', t('labelLayoutSection'));
      setText('label-sound-volume', t('labelSoundVolume'));
      setText('btn-test-fanfare', t('btnTestFanfare'));
      setText('btn-export-backup', t('btnExportBackup'));
      setText('btn-import-backup', t('btnImportBackup'));
      setText('btn-reset-all', t('btnResetAll'));

      const thNames = t('themeNames');
      const thDescs = t('themeDescs');
      document.querySelectorAll('[data-theme-name]').forEach(function (el) {
        const k = el.getAttribute('data-theme-name');
        if (thNames[k]) el.textContent = thNames[k];
      });
      document.querySelectorAll('[data-theme-desc]').forEach(function (el) {
        const k = el.getAttribute('data-theme-desc');
        if (thDescs[k]) el.textContent = thDescs[k];
      });
      const layNames = t('layoutNames');
      document.querySelectorAll('[data-layout-pick]').forEach(function (el) {
        const k = el.getAttribute('data-layout-pick');
        if (layNames[k]) el.textContent = layNames[k];
      });

      // License tab static lists
      setText('plan-free-title', t('planFreeTitle'));
      setText('plan-pro-title', t('planProTitle'));
      $('plan-free-list').innerHTML = t('planFreeItems').map(function (s) { return '<li>' + s + '</li>'; }).join('');
      $('plan-pro-list').innerHTML = t('planProItems').map(function (s) { return '<li>' + s + '</li>'; }).join('');
      setText('label-license-key', t('labelLicenseInput'));
      $('input-license-key').placeholder = t('placeholderLicense');
      setText('btn-activate-key', t('btnActivateKey'));
      setText('link-buy-pro', t('btnBuyPro'));

      // Bonus modal
      setText('bonus-modal-title', t('bonusModalTitle'));
      setText('label-bonus-name', t('bonusLabelName'));
      setText('label-bonus-gift', t('bonusLabelGift'));
      setText('label-bonus-count', t('bonusLabelCount'));
      setText('label-bonus-batch', t('bonusLabelBatch'));
      setText('btn-cancel-bonus', t('btnCancel'));
      setText('btn-confirm-bonus', t('btnConfirmBonus'));
      if ($('bonus-modal').classList.contains('hidden')) {
        $('bonus-name').value = t('bonusDefaultName');
        $('bonus-gift').value = t('bonusDefaultGift');
      }
    }

    function applyEditionUI() {
      const info = license ? license.getEditionInfo() : { edition: 'pro', unlocked: true, hasWatermark: false };
      const upgradeBtn = $('btn-open-upgrade');
      const upgradeLabel = $('label-btn-upgrade');
      const watermark = $('demo-watermark');
      const editionTag = $('display-edition-tag');

      if (info.edition === 'pro') {
        upgradeBtn.classList.add('hidden');
        watermark.classList.add('hidden');
        editionTag.textContent = t('editionPro');
      } else if (info.edition === 'oss') {
        upgradeBtn.classList.remove('hidden');
        if (upgradeLabel) upgradeLabel.textContent = t('btnUpgradeOss');
        watermark.classList.add('hidden');
        editionTag.textContent = t('editionOss');
      } else if (info.unlocked) {
        upgradeBtn.classList.add('hidden');
        watermark.classList.add('hidden');
        editionTag.textContent = info.tier === 'PRO_BUNDLE' ? t('editionBundle') : t('editionActivated');
      } else {
        upgradeBtn.classList.remove('hidden');
        if (upgradeLabel) upgradeLabel.textContent = t('btnUpgrade');
        watermark.classList.remove('hidden');
        editionTag.textContent = t('editionDemo');
      }

      if (isOssLite) {
        $('btn-cycle-theme').classList.add('hidden');
        $('btn-cycle-layout').classList.add('hidden');
        $('btn-export-xlsx').classList.add('hidden');
        $('btn-winner-export-xlsx').classList.add('hidden');
        $('btn-download-template').classList.add('hidden');
        const rosterFileInput = $('roster-file-input');
        if (rosterFileInput) rosterFileInput.setAttribute('accept', '.csv,.txt');
      }

      const statusBanner = $('license-status-banner');
      const activateBox = $('license-activate-box');
      if (info.edition === 'pro') {
        statusBanner.innerHTML = t('licProBanner');
        activateBox.classList.add('hidden');
      } else if (info.unlocked) {
        statusBanner.innerHTML = t('licUnlockedBanner', {
          name: escapeHtml(info.productName || 'StarAura 3D Pro'),
          keyId: info.keyId ? ' · ID ' + escapeHtml(info.keyId) : ''
        });
        activateBox.classList.add('hidden');
      } else if (info.edition === 'oss') {
        statusBanner.innerHTML = t('licOssBanner');
        activateBox.classList.remove('hidden');
        const keyField = activateBox.querySelector('.form-field');
        if (keyField) keyField.classList.add('hidden');
      } else {
        statusBanner.innerHTML = t('licDemoBanner', { limit: info.demoLimit });
        activateBox.classList.remove('hidden');
        const keyField = activateBox.querySelector('.form-field');
        if (keyField) keyField.classList.remove('hidden');
      }

      const buyLink = $('link-buy-pro');
      if (buyLink && license) {
        buyLink.setAttribute('href', license.getStoreUrl());
      }
    }

    function renderBrandAndTheme() {
      const st = store.state;
      const themeId = isOssLite ? 'red-gold' : (sample.THEMES[st.theme] ? st.theme : 'red-gold');
      const layoutNames = t('layoutNames');
      const themeNames = t('themeNames');
      const layoutId = isOssLite ? 'sphere' : (layoutNames[st.layout] ? st.layout : 'sphere');

      document.body.setAttribute('data-theme', themeId);
      engine.setTheme(themeId);
      engine.setLayout(layoutId);

      $('display-company').textContent = st.brand.companyName || 'QingZhou Studio';
      $('display-title').textContent = st.brand.title || 'StarAura 3D Raffle';
      $('display-subtitle').textContent = st.brand.subtitle || '';
      $('label-theme-name').textContent = themeNames[themeId] || sample.THEMES[themeId].name;
      $('label-layout-name').textContent = layoutNames[layoutId] || '3D Sphere';

      const logoBox = $('brand-logo-box');
      if (st.brand.logoDataUrl) {
        logoBox.innerHTML = '<img src="' + st.brand.logoDataUrl + '" alt="Logo" />';
        $('logo-status-text').textContent = t('logoStatusCustom');
      } else {
        logoBox.innerHTML =
          '<svg class="brand-logo-svg" viewBox="0 0 24 24" aria-hidden="true">' +
          '<path d="M12 2L14.8 8.6L22 9.3L16.5 14L18.2 21L12 17.3L5.8 21L7.5 14L2 9.3L9.2 8.6L12 2Z" /></svg>';
        $('logo-status-text').textContent = t('logoStatusDefault');
      }

      if (document.activeElement !== $('input-company-name')) $('input-company-name').value = st.brand.companyName || '';
      if (document.activeElement !== $('input-event-title')) $('input-event-title').value = st.brand.title || '';
      if (document.activeElement !== $('input-event-subtitle')) $('input-event-subtitle').value = st.brand.subtitle || '';

      document.querySelectorAll('[data-theme-pick]').forEach(function (el) {
        el.classList.toggle('active', el.getAttribute('data-theme-pick') === themeId);
      });
      document.querySelectorAll('[data-layout-pick]').forEach(function (el) {
        el.classList.toggle('btn-primary', el.getAttribute('data-layout-pick') === layoutId);
      });

      $('icon-sound').textContent = st.soundMuted ? '🔇' : '🔊';
      $('btn-toggle-sound').classList.toggle('active', !st.soundMuted);
      $('input-sound-volume').value = String(Math.round((st.soundVolume || 0.72) * 100));
    }

    function renderStageControls() {
      const st = store.state;
      const effectiveRoster = store.getEffectiveRoster();
      const eligible = store.getEligiblePool();
      const currentPrize = store.getCurrentPrize();
      const activeWinners = store.getActiveWinners();

      engine.setRoster(eligible.length > 0 ? eligible : effectiveRoster);

      $('badge-winner-count').textContent = String(activeWinners.length);
      $('display-pool-count').textContent = String(eligible.length);
      $('display-total-count').textContent = String(effectiveRoster.length);

      const capAlert = $('pool-cap-alert');
      if (store.isRosterCapped()) {
        $('pool-cap-alert-text').innerHTML =
          escapeHtml(t('capAlertPrefix')) + '<span id="display-raw-count">' + st.roster.length + '</span>' + escapeHtml(t('capAlertSuffix'));
        capAlert.classList.remove('hidden');
      } else {
        capAlert.classList.add('hidden');
      }

      const select = $('select-current-prize');
      select.innerHTML = '';
      st.prizes.forEach(function (p) {
        const prog = store.getPrizeProgress(p.id);
        const opt = document.createElement('option');
        opt.value = p.id;
        opt.textContent = p.name + ' (' + t('prizeOptLeft') + ' ' + prog.remaining + '/' + prog.total + ')';
        if (currentPrize && p.id === currentPrize.id) opt.selected = true;
        select.appendChild(opt);
      });

      if (currentPrize) {
        const prog = store.getPrizeProgress(currentPrize.id);
        $('live-prize-name').textContent = currentPrize.name;
        $('live-prize-gift').textContent = currentPrize.gift || t('winnerDefaultGift');
        $('live-prize-quota').textContent = t('quotaPrefix') + ' ' + prog.remaining + ' / ' + prog.total;

        document.querySelectorAll('.batch-pill').forEach(function (btn) {
          const val = parseInt(btn.getAttribute('data-batch'), 10);
          btn.classList.toggle('active', val === currentPrize.batchSize);
        });
      } else {
        $('live-prize-name').textContent = t('noPrizeName');
        $('live-prize-gift').textContent = t('noPrizeGift');
        $('live-prize-quota').textContent = '0 / 0';
      }
    }

    function renderRosterTab() {
      const st = store.state;
      const effective = store.getEffectiveRoster();
      const excluded = store.getExcludedIds();
      const keyword = ($('roster-search').value || '').trim().toLowerCase();
      const capped = store.isRosterCapped();

      $('roster-summary-banner').innerHTML = capped
        ? t('rosterSummaryCapped', { total: st.roster.length, active: effective.length, eligible: store.getEligiblePool().length })
        : t('rosterSummary', { total: st.roster.length, eligible: store.getEligiblePool().length });

      const inlineLink = $('inline-unlock-link');
      if (inlineLink) {
        inlineLink.addEventListener('click', function () {
          switchSettingsTab('license');
        });
      }

      const tbody = $('roster-table-body');
      const filtered = st.roster.filter(function (p) {
        if (!keyword) return true;
        return (
          p.name.toLowerCase().indexOf(keyword) >= 0 ||
          p.dept.toLowerCase().indexOf(keyword) >= 0 ||
          p.empNo.toLowerCase().indexOf(keyword) >= 0
        );
      });

      const limit = store.getParticipantLimit();
      const preview = filtered.slice(0, 200);
      let html = '';
      for (let i = 0; i < preview.length; i++) {
        const p = preview[i];
        const origIdx = st.roster.indexOf(p);
        let statusText = t('statusWaiting');
        let statusColor = 'var(--text-sub)';
        if (origIdx >= limit) {
          statusText = t('statusOverCap');
          statusColor = '#ff9f68';
        } else if (excluded.has(p.id)) {
          statusText = t('statusWon');
          statusColor = '#6ee7b7';
        }
        html +=
          '<tr>' +
          '<td>' + (origIdx + 1) + '</td>' +
          '<td><strong>' + escapeHtml(p.name) + '</strong></td>' +
          '<td>' + escapeHtml(p.dept) + '</td>' +
          '<td style="font-family:Consolas,monospace;">' + escapeHtml(p.empNo) + '</td>' +
          '<td style="color:' + statusColor + ';font-weight:600;">' + escapeHtml(statusText) + '</td>' +
          '</tr>';
      }
      if (filtered.length > 200) {
        html += '<tr><td colspan="5" style="text-align:center;color:var(--text-muted);">' + escapeHtml(t('rosterPreviewLimit', { total: filtered.length })) + '</td></tr>';
      }
      if (!filtered.length) {
        html = '<tr><td colspan="5" style="text-align:center;color:var(--text-muted);padding:24px;">' + escapeHtml(t('rosterEmpty')) + '</td></tr>';
      }
      tbody.innerHTML = html;
    }

    function renderPrizesTab() {
      const tbody = $('prizes-table-body');
      const prizes = store.state.prizes;
      let html = '';
      for (let i = 0; i < prizes.length; i++) {
        const p = prizes[i];
        const prog = store.getPrizeProgress(p.id);
        html +=
          '<tr data-prize-row="' + escapeHtml(p.id) + '">' +
          '<td><input class="table-input" data-field="name" value="' + escapeHtml(p.name) + '" /></td>' +
          '<td><input class="table-input" data-field="gift" value="' + escapeHtml(p.gift) + '" /></td>' +
          '<td><input class="table-input num" type="number" min="1" max="9999" data-field="count" value="' + p.count + '" /></td>' +
          '<td><input class="table-input num" type="number" min="1" max="100" data-field="batchSize" value="' + p.batchSize + '" /></td>' +
          '<td style="color:var(--accent);font-weight:700;">' + prog.drawn + ' / ' + prog.remaining + '</td>' +
          '<td>' +
          '<button type="button" class="btn btn-sm" data-prize-act="up">↑</button> ' +
          '<button type="button" class="btn btn-sm" data-prize-act="down">↓</button> ' +
          '<button type="button" class="btn btn-sm btn-danger" data-prize-act="del">' + escapeHtml(t('btnDel')) + '</button>' +
          '</td>' +
          '</tr>';
      }
      tbody.innerHTML = html;
    }

    function renderWinnersTab() {
      const filterSelect = $('filter-winner-prize');
      const prevFilter = filterSelect.value;
      filterSelect.innerHTML = '<option value="">' + escapeHtml(t('filterAllPrizes')) + '</option>';
      store.state.prizes.forEach(function (p) {
        const opt = document.createElement('option');
        opt.value = p.id;
        opt.textContent = p.name;
        if (p.id === prevFilter) opt.selected = true;
        filterSelect.appendChild(opt);
      });

      const activeCount = store.getActiveWinners().length;
      const voidCount = store.state.winners.length - activeCount;
      $('winners-summary-banner').innerHTML = t('winnersSummary', {
        active: activeCount,
        voidPart: voidCount > 0 ? t('winnersVoidPart', { count: voidCount }) : ''
      });

      const list = store.state.winners.filter(function (w) {
        return !filterSelect.value || w.prizeId === filterSelect.value;
      }).slice().reverse();

      const tbody = $('winners-table-body');
      if (!list.length) {
        tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;color:var(--text-muted);padding:26px;">' + escapeHtml(t('winnersEmpty')) + '</td></tr>';
        return;
      }

      let html = '';
      for (let i = 0; i < list.length; i++) {
        const w = list[i];
        html +=
          '<tr style="' + (w.voided ? 'opacity:0.55;' : '') + '">' +
          '<td>#' + w.roundNo + '</td>' +
          '<td style="color:var(--accent);font-weight:700;">' + escapeHtml(w.prizeName) + '</td>' +
          '<td><strong>' + escapeHtml(w.name) + '</strong></td>' +
          '<td>' + escapeHtml(w.dept) + '</td>' +
          '<td style="font-family:Consolas,monospace;">' + escapeHtml(w.empNo) + '</td>' +
          '<td style="font-size:12px;color:var(--text-muted);">' + escapeHtml(w.wonAt) + '</td>' +
          '<td>' +
          (w.voided
            ? '<span style="color:#ff9e9e;font-size:12px;">' + escapeHtml(t('tagVoided')) + '</span>'
            : '<button type="button" class="btn btn-sm btn-danger" data-void-record="' + escapeHtml(w.recordId) + '">' + escapeHtml(t('btnVoidRedraw')) + '</button>') +
          '</td>' +
          '</tr>';
      }
      tbody.innerHTML = html;
    }

    function renderAll() {
      applyLanguageStaticUI();
      applyEditionUI();
      renderBrandAndTheme();
      renderStageControls();
      if (!$('settings-modal').classList.contains('hidden')) {
        renderRosterTab();
        renderPrizesTab();
        renderWinnersTab();
      }
    }

    store.subscribe(function () {
      renderAll();
    });

    // ==================== Draw Workflow ====================
    function updateDrawButtonUI() {
      const btn = $('btn-draw-main');
      const label = $('draw-btn-label');
      if (isSpinning) {
        btn.classList.add('spinning');
        label.textContent = t('btnStopDraw');
      } else {
        btn.classList.remove('spinning');
        label.textContent = t('btnStartDraw');
      }
    }

    function startDrawSpin() {
      if (isSpinning) return;
      const prize = store.getCurrentPrize();
      if (!prize) {
        showToast(t('toastNoPrize'), true);
        return;
      }
      const prog = store.getPrizeProgress(prize.id);
      if (prog.remaining <= 0) {
        showToast(t('toastPrizeDone', { name: prize.name }), true);
        return;
      }
      if (store.getEligiblePool().length === 0) {
        showToast(t('toastPoolEmpty'), true);
        return;
      }

      closeWinnerOverlay();
      isSpinning = true;
      updateDrawButtonUI();
      engine.startSpin();
      audio.startSpinLoop();
    }

    function stopDrawAndReveal(overrideCount) {
      if (!isSpinning) return;
      isSpinning = false;
      updateDrawButtonUI();

      const prize = store.getCurrentPrize();
      const result = store.drawWinners(prize ? prize.id : '', overrideCount);
      if (!result.ok) {
        engine.stopSpin();
        audio.stopSpinLoop();
        showToast(result.error, true);
        return null;
      }

      lastDrawnRound = result;
      engine.triggerWinBurst();
      audio.playWinFanfare();
      showWinnerOverlay(result);
      return result;
    }

    function toggleDraw() {
      if (isSpinning) stopDrawAndReveal();
      else startDrawSpin();
    }

    function showWinnerOverlay(roundResult) {
      const overlay = $('winner-overlay');
      const grid = $('winner-cards-grid');
      const winners = roundResult.winners;

      $('winner-stage-crest').textContent = t('winnerCrest', { round: roundResult.roundNo });
      $('winner-stage-title').textContent = t('winnerHeadline', { prize: roundResult.prize.name });
      $('winner-stage-gift').textContent = roundResult.prize.gift || t('winnerDefaultGift');

      grid.className = 'winner-cards-grid';
      if (winners.length === 1) grid.classList.add('count-1');
      else if (winners.length <= 5) grid.classList.add('count-few');
      else if (winners.length <= 10) grid.classList.add('count-medium');
      else grid.classList.add('count-many');

      let html = '';
      for (let i = 0; i < winners.length; i++) {
        const w = winners[i];
        const liveRec = store.state.winners.find(function (r) { return r.recordId === w.recordId; }) || w;
        html +=
          '<div class="winner-card' + (liveRec.voided ? ' voided' : '') + '" style="animation-delay:' + (i * 0.055) + 's;">' +
          (liveRec.voided
            ? '<span class="winner-void-btn" style="pointer-events:none;">' + escapeHtml(t('tagVoided')) + '</span>'
            : '<button type="button" class="winner-void-btn" data-overlay-void="' + escapeHtml(liveRec.recordId) + '" title="' + escapeHtml(t('btnVoidTitle')) + '">' + escapeHtml(t('btnVoid')) + '</button>') +
          '<div class="winner-card-name">' + escapeHtml(liveRec.name) + '</div>' +
          '<div class="winner-card-dept">' + escapeHtml(liveRec.dept) + '</div>' +
          '<div class="winner-card-emp">' + escapeHtml(liveRec.empNo) + '</div>' +
          '</div>';
      }
      grid.innerHTML = html;
      overlay.classList.remove('hidden');
    }

    function closeWinnerOverlay() {
      $('winner-overlay').classList.add('hidden');
      engine.endCelebration();
    }

    // ==================== Settings Modal ====================
    function switchSettingsTab(tabName) {
      document.querySelectorAll('.tab-btn').forEach(function (btn) {
        btn.classList.toggle('active', btn.getAttribute('data-tab') === tabName);
      });
      document.querySelectorAll('.tab-pane').forEach(function (pane) {
        pane.classList.toggle('active', pane.getAttribute('data-pane') === tabName);
      });
      if (tabName === 'roster') renderRosterTab();
      if (tabName === 'prizes') renderPrizesTab();
      if (tabName === 'winners') renderWinnersTab();
      if (tabName === 'brand') renderBrandAndTheme();
      if (tabName === 'license') applyEditionUI();
    }

    function openSettings(tabName) {
      if (isSpinning) return;
      audio.playClick();
      $('settings-modal').classList.remove('hidden');
      switchSettingsTab(tabName || 'roster');
    }

    function closeSettings() {
      $('settings-modal').classList.add('hidden');
    }

    // ==================== File Import & Export ====================
    async function handleRosterFile(file) {
      if (!file) return;
      const lower = file.name.toLowerCase();
      try {
        let rows = [];
        if (lower.endsWith('.xlsx')) {
          if (isOssLite) {
            showToast(t('dropRosterSubOss'), true);
            return;
          }
          const buf = await file.arrayBuffer();
          rows = xlsx.parseXlsxRows(buf);
        } else {
          const buf = await file.arrayBuffer();
          const text = xlsx.decodeBytesSmart(buf);
          rows = xlsx.parseTextToRows(text);
        }

        const people = xlsx.rowsToParticipants(rows, { dedupe: true });
        if (!people.length) {
          showToast(t('toastImportEmpty'), true);
          return;
        }

        const res = store.setRoster(people, { resetWinners: true, isBuiltinSample: false });
        if (res.capped) {
          showToast(t('toastImportCapped', { total: res.totalImported, active: res.activeCount }));
        } else {
          showToast(t('toastImportOk', { total: res.totalImported }));
        }
      } catch (err) {
        showToast('Import failed: ' + (err && err.message ? err.message : 'invalid file'), true);
      }
    }

    function exportWinnersXlsx() {
      if (isOssLite) {
        showToast(t('dropRosterSubOss'), true);
        return;
      }
      const data = store.exportWinnersTableData(true);
      if (!data.rows.length) {
        showToast(t('toastNoWinnersExport'), true);
        return;
      }
      const bytes = xlsx.buildXlsxBytes(t('exportSheetWinners'), data.headers, data.rows);
      const blob = new Blob([bytes], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      });
      const dateStr = new Date().toISOString().slice(0, 10);
      downloadBlob(blob, t('exportFilePrefix') + dateStr + '.xlsx');
      showToast(t('toastExportXlsx'));
    }

    function exportWinnersCsv() {
      const data = store.exportWinnersTableData(true);
      if (!data.rows.length) {
        showToast(t('toastNoWinnersExport'), true);
        return;
      }
      const csv = xlsx.buildCsvString(data.headers, data.rows);
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
      const dateStr = new Date().toISOString().slice(0, 10);
      downloadBlob(blob, t('exportFilePrefix') + dateStr + '.csv');
      showToast(t('toastExportCsv'));
    }

    function downloadExcelTemplate() {
      const lang = i18n ? i18n.getLang() : 'zh';
      const samplePeople = sample.createSampleRoster(15, lang);
      const rows = samplePeople.map(function (p) { return [p.name, p.dept, p.empNo]; });
      const bytes = xlsx.buildXlsxBytes(t('exportTplSheet'), t('exportTplHeaders'), rows);
      const blob = new Blob([bytes], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      });
      downloadBlob(blob, t('exportTplFile'));
      showToast(t('toastTplDownloaded'));
    }

    function handleLogoFile(file) {
      if (!file) return;
      const reader = new FileReader();
      reader.onload = function () {
        const img = new Image();
        img.onload = function () {
          const maxSide = 220;
          const ratio = Math.min(1, maxSide / Math.max(img.width, img.height));
          const c = document.createElement('canvas');
          c.width = Math.max(1, Math.round(img.width * ratio));
          c.height = Math.max(1, Math.round(img.height * ratio));
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          const dataUrl = c.toDataURL('image/png');
          store.setBrand({ logoDataUrl: dataUrl });
          showToast(t('toastLogoUpdated'));
        };
        img.onerror = function () {
          showToast('Image decode failed', true);
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    }

    // ==================== Event Listeners ====================
    $('btn-toggle-lang').addEventListener('click', function () {
      if (!i18n) return;
      audio.playClick();
      const next = i18n.getLang() === 'en' ? 'zh' : 'en';
      i18n.setLang(next);
      store.syncBuiltinsToLanguage(next);
      renderAll();
      showToast(t('toastLangSwitched'));
    });

    $('btn-draw-main').addEventListener('click', toggleDraw);

    $('select-current-prize').addEventListener('change', function (e) {
      audio.playClick();
      store.setCurrentPrize(e.target.value);
    });

    $('btn-prev-prize').addEventListener('click', function () {
      const prizes = store.state.prizes;
      if (!prizes.length) return;
      audio.playClick();
      const idx = prizes.findIndex(function (p) { return p.id === store.state.currentPrizeId; });
      const nextIdx = (idx - 1 + prizes.length) % prizes.length;
      store.setCurrentPrize(prizes[nextIdx].id);
    });

    $('btn-next-prize').addEventListener('click', function () {
      const prizes = store.state.prizes;
      if (!prizes.length) return;
      audio.playClick();
      const idx = prizes.findIndex(function (p) { return p.id === store.state.currentPrizeId; });
      const nextIdx = (idx + 1) % prizes.length;
      store.setCurrentPrize(prizes[nextIdx].id);
    });

    $('batch-pills').addEventListener('click', function (e) {
      const btn = e.target.closest('.batch-pill');
      if (!btn) return;
      const prize = store.getCurrentPrize();
      if (!prize) return;
      audio.playClick();
      prize.batchSize = parseInt(btn.getAttribute('data-batch'), 10);
      store.emit('prizes');
    });

    $('btn-cycle-theme').addEventListener('click', function () {
      audio.playClick();
      const curIdx = THEME_ORDER.indexOf(store.state.theme);
      const next = THEME_ORDER[(curIdx + 1) % THEME_ORDER.length];
      store.setTheme(next);
      showToast(t('toastTheme', { name: t('themeNames')[next] || next }));
    });

    $('btn-cycle-layout').addEventListener('click', function () {
      audio.playClick();
      const curIdx = LAYOUT_ORDER.indexOf(store.state.layout);
      const next = LAYOUT_ORDER[(curIdx + 1) % LAYOUT_ORDER.length];
      store.setLayout(next);
      showToast(t('toastLayout', { name: t('layoutNames')[next] || next }));
    });

    $('btn-toggle-sound').addEventListener('click', function () {
      const nextMuted = !store.state.soundMuted;
      audio.setMuted(nextMuted);
      store.setSound(nextMuted);
      if (!nextMuted) audio.playClick();
      showToast(nextMuted ? t('toastMuted') : t('toastUnmuted'));
    });

    function toggleFullscreen() {
      audio.playClick();
      if (!document.fullscreenElement) {
        if (document.documentElement.requestFullscreen) {
          document.documentElement.requestFullscreen().catch(function () {
            showToast(t('toastFullscreenHint'));
          });
        }
      } else if (document.exitFullscreen) {
        document.exitFullscreen().catch(function () {});
      }
    }
    $('btn-fullscreen').addEventListener('click', toggleFullscreen);

    $('btn-brand-quick').addEventListener('click', function () { openSettings('brand'); });
    $('btn-open-winners').addEventListener('click', function () { openSettings('winners'); });
    $('btn-open-settings').addEventListener('click', function () { openSettings('roster'); });
    $('btn-open-upgrade').addEventListener('click', function () { openSettings('license'); });
    $('demo-watermark').addEventListener('click', function () { openSettings('license'); });
    $('pool-cap-alert').addEventListener('click', function () { openSettings('license'); });
    $('btn-close-settings').addEventListener('click', closeSettings);

    $('settings-modal').addEventListener('click', function (e) {
      if (e.target === $('settings-modal')) closeSettings();
    });

    document.querySelectorAll('.tab-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        audio.playClick();
        switchSettingsTab(btn.getAttribute('data-tab'));
      });
    });

    // Winner overlay controls
    $('btn-winner-close').addEventListener('click', closeWinnerOverlay);
    $('btn-winner-continue').addEventListener('click', function () {
      closeWinnerOverlay();
      startDrawSpin();
    });
    $('btn-winner-export-xlsx').addEventListener('click', exportWinnersXlsx);
    $('btn-winner-redraw').addEventListener('click', function () {
      const prize = store.getCurrentPrize();
      if (!prize) return;
      const prog = store.getPrizeProgress(prize.id);
      if (prog.remaining <= 0) {
        prize.count += 1;
        store.emit('prizes');
      }
      closeWinnerOverlay();
      isSpinning = true;
      updateDrawButtonUI();
      engine.startSpin();
      audio.startSpinLoop();
      setTimeout(function () {
        if (isSpinning) stopDrawAndReveal(1);
      }, 1150);
    });

    $('winner-cards-grid').addEventListener('click', function (e) {
      const btn = e.target.closest('[data-overlay-void]');
      if (!btn) return;
      const recId = btn.getAttribute('data-overlay-void');
      const rec = store.voidWinner(recId, i18n && i18n.getLang() === 'en' ? 'Absent / Re-draw' : '未到场/弃奖补抽');
      if (rec) {
        showToast(t('toastVoided', { name: rec.name }));
        if (lastDrawnRound) showWinnerOverlay(lastDrawnRound);
      }
    });

    // Bonus prize modal
    $('btn-quick-bonus').addEventListener('click', function () {
      audio.playClick();
      $('bonus-name').value = t('bonusDefaultName');
      $('bonus-gift').value = t('bonusDefaultGift');
      $('bonus-modal').classList.remove('hidden');
    });
    $('btn-close-bonus').addEventListener('click', function () { $('bonus-modal').classList.add('hidden'); });
    $('btn-cancel-bonus').addEventListener('click', function () { $('bonus-modal').classList.add('hidden'); });
    $('btn-confirm-bonus').addEventListener('click', function () {
      const name = $('bonus-name').value.trim() || t('bonusDefaultName');
      const gift = $('bonus-gift').value.trim() || t('bonusDefaultGift');
      const count = parseInt($('bonus-count').value, 10) || 1;
      const batch = parseInt($('bonus-batch').value, 10) || 1;
      store.addBonusPrize(name, gift, count, batch);
      $('bonus-modal').classList.add('hidden');
      showToast(t('toastBonusAdded', { name: name, count: count }));
    });

    // Roster drag & drop / paste / sample
    const rosterDrop = $('roster-dropzone');
    const rosterFileInput = $('roster-file-input');
    rosterDrop.addEventListener('click', function () { rosterFileInput.click(); });
    rosterFileInput.addEventListener('change', function (e) {
      if (e.target.files && e.target.files[0]) {
        handleRosterFile(e.target.files[0]);
        e.target.value = '';
      }
    });
    rosterDrop.addEventListener('dragover', function (e) { e.preventDefault(); rosterDrop.classList.add('dragover'); });
    rosterDrop.addEventListener('dragleave', function () { rosterDrop.classList.remove('dragover'); });
    rosterDrop.addEventListener('drop', function (e) {
      e.preventDefault();
      rosterDrop.classList.remove('dragover');
      if (e.dataTransfer.files && e.dataTransfer.files[0]) handleRosterFile(e.dataTransfer.files[0]);
    });

    $('btn-import-paste').addEventListener('click', function () {
      const text = $('roster-paste-input').value.trim();
      if (!text) {
        showToast(t('toastPasteEmpty'), true);
        return;
      }
      const rows = xlsx.parseTextToRows(text);
      const people = xlsx.rowsToParticipants(rows, { dedupe: true });
      if (!people.length) {
        showToast(t('toastImportEmpty'), true);
        return;
      }
      const res = store.setRoster(people, { resetWinners: true, isBuiltinSample: false });
      $('roster-paste-input').value = '';
      showToast(res.capped
        ? t('toastImportCapped', { total: res.totalImported, active: res.activeCount })
        : t('toastImportOk', { total: res.totalImported }));
    });

    $('btn-load-sample-100').addEventListener('click', function () {
      audio.playClick();
      const lang = i18n ? i18n.getLang() : 'zh';
      const list = sample.createSampleRoster(100, lang);
      const res = store.setRoster(list, { resetWinners: true, isBuiltinSample: true });
      showToast(res.capped ? t('toastSampleCapped') : t('toastSampleLoaded'));
    });

    $('btn-download-template').addEventListener('click', downloadExcelTemplate);
    $('roster-search').addEventListener('input', renderRosterTab);

    // Prize editing
    $('prizes-table-body').addEventListener('change', function (e) {
      const tr = e.target.closest('tr[data-prize-row]');
      if (!tr) return;
      const id = tr.getAttribute('data-prize-row');
      const field = e.target.getAttribute('data-field');
      const prize = store.getPrizeById(id);
      if (!prize || !field) return;
      store.state.prizesIsBuiltinDefault = false;
      if (field === 'count') prize.count = Math.max(1, parseInt(e.target.value, 10) || 1);
      else if (field === 'batchSize') prize.batchSize = Math.max(1, parseInt(e.target.value, 10) || 1);
      else prize[field] = e.target.value.trim();
      store.emit('prizes');
    });

    $('prizes-table-body').addEventListener('click', function (e) {
      const btn = e.target.closest('[data-prize-act]');
      if (!btn) return;
      const tr = btn.closest('tr[data-prize-row]');
      const id = tr.getAttribute('data-prize-row');
      const act = btn.getAttribute('data-prize-act');
      const arr = store.state.prizes;
      const idx = arr.findIndex(function (p) { return p.id === id; });
      if (idx < 0) return;

      if (act === 'up' && idx > 0) {
        const tmp = arr[idx - 1]; arr[idx - 1] = arr[idx]; arr[idx] = tmp;
        store.setPrizes(arr, { isBuiltinDefault: false });
      } else if (act === 'down' && idx < arr.length - 1) {
        const tmp = arr[idx + 1]; arr[idx + 1] = arr[idx]; arr[idx] = tmp;
        store.setPrizes(arr, { isBuiltinDefault: false });
      } else if (act === 'del') {
        if (arr.length <= 1) {
          showToast(t('toastKeepOnePrize'), true);
          return;
        }
        arr.splice(idx, 1);
        store.setPrizes(arr, { isBuiltinDefault: false });
      }
    });

    $('btn-add-prize').addEventListener('click', function () {
      audio.playClick();
      const lang = i18n ? i18n.getLang() : 'zh';
      const next = store.state.prizes.concat([{
        id: 'prize_' + Date.now(),
        name: (lang === 'en' ? 'Prize Tier ' : '新增奖项 ') + (store.state.prizes.length + 1),
        gift: lang === 'en' ? 'Custom Event Gift' : '自定义年终好礼',
        count: 5,
        batchSize: 5
      }]);
      store.setPrizes(next, { isBuiltinDefault: false });
    });

    $('btn-reset-prizes').addEventListener('click', function () {
      audio.playClick();
      const lang = i18n ? i18n.getLang() : 'zh';
      store.setPrizes(sample.createDefaultPrizes(lang), { isBuiltinDefault: true });
      showToast(t('toastPrizesReset'));
    });

    // Winners tab actions
    $('filter-winner-prize').addEventListener('change', renderWinnersTab);
    $('btn-export-xlsx').addEventListener('click', exportWinnersXlsx);
    $('btn-export-csv').addEventListener('click', exportWinnersCsv);

    $('btn-copy-winners').addEventListener('click', function () {
      const active = store.getActiveWinners();
      if (!active.length) {
        showToast(t('toastNoWinnersExport'), true);
        return;
      }
      const lines = ['🎉 ' + store.state.brand.title + ' 🎉'];
      const grouped = new Map();
      active.forEach(function (w) {
        if (!grouped.has(w.prizeName)) grouped.set(w.prizeName, []);
        grouped.get(w.prizeName).push(w.name + ' (' + w.dept + ')');
      });
      grouped.forEach(function (names, prizeName) {
        lines.push('[' + prizeName + '] ' + names.join(', '));
      });
      const text = lines.join('\n');
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () {
          showToast(t('toastCopied'));
        }).catch(function () {
          showToast(t('toastCopyFail'), true);
        });
      }
    });

    $('winners-table-body').addEventListener('click', function (e) {
      const btn = e.target.closest('[data-void-record]');
      if (!btn) return;
      const recId = btn.getAttribute('data-void-record');
      const rec = store.voidWinner(recId, i18n && i18n.getLang() === 'en' ? 'Absent / Re-draw' : '未到场/弃奖补抽');
      if (rec) showToast(t('toastVoided', { name: rec.name }));
    });

    $('btn-reset-winners').addEventListener('click', function () {
      const now = Date.now();
      if (now > confirmResetWinnersUntil) {
        confirmResetWinnersUntil = now + 4000;
        showToast(t('toastConfirmResetWinners'));
        return;
      }
      confirmResetWinnersUntil = 0;
      store.resetWinners();
      showToast(t('toastWinnersReset'));
    });

    // Brand & Audio settings
    $('input-company-name').addEventListener('input', function (e) { store.setBrand({ companyName: e.target.value }); });
    $('input-event-title').addEventListener('input', function (e) { store.setBrand({ title: e.target.value }); });
    $('input-event-subtitle').addEventListener('input', function (e) { store.setBrand({ subtitle: e.target.value }); });

    const logoDrop = $('logo-dropzone');
    const logoInput = $('logo-file-input');
    logoDrop.addEventListener('click', function () { logoInput.click(); });
    logoInput.addEventListener('change', function (e) {
      if (e.target.files && e.target.files[0]) {
        handleLogoFile(e.target.files[0]);
        e.target.value = '';
      }
    });
    logoDrop.addEventListener('dragover', function (e) { e.preventDefault(); logoDrop.classList.add('dragover'); });
    logoDrop.addEventListener('dragleave', function () { logoDrop.classList.remove('dragover'); });
    logoDrop.addEventListener('drop', function (e) {
      e.preventDefault();
      logoDrop.classList.remove('dragover');
      if (e.dataTransfer.files && e.dataTransfer.files[0]) handleLogoFile(e.dataTransfer.files[0]);
    });
    $('btn-clear-logo').addEventListener('click', function () {
      store.setBrand({ logoDataUrl: '' });
      showToast(t('toastLogoReset'));
    });

    document.querySelectorAll('[data-theme-pick]').forEach(function (card) {
      card.addEventListener('click', function () {
        if (isOssLite && card.getAttribute('data-theme-pick') !== 'red-gold') {
          showToast(t('licOssBanner').replace(/<[^>]+>/g, ''), true);
          return;
        }
        audio.playClick();
        store.setTheme(card.getAttribute('data-theme-pick'));
      });
    });

    document.querySelectorAll('[data-layout-pick]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (isOssLite && btn.getAttribute('data-layout-pick') !== 'sphere') {
          showToast(t('licOssBanner').replace(/<[^>]+>/g, ''), true);
          return;
        }
        audio.playClick();
        store.setLayout(btn.getAttribute('data-layout-pick'));
      });
    });

    $('input-sound-volume').addEventListener('input', function (e) {
      const vol = Number(e.target.value) / 100;
      audio.setVolume(vol);
      store.setSound(store.state.soundMuted, vol);
    });

    $('btn-test-fanfare').addEventListener('click', function () {
      if (store.state.soundMuted) {
        audio.setMuted(false);
        store.setSound(false);
      }
      audio.playWinFanfare();
      showToast(t('toastTestSound'));
    });

    $('btn-export-backup').addEventListener('click', function () {
      const json = store.exportBackupJson();
      const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
      downloadBlob(blob, t('exportBackupPrefix') + new Date().toISOString().slice(0, 10) + '.json');
      showToast(t('toastBackupExported'));
    });

    $('btn-import-backup').addEventListener('click', function () { $('backup-file-input').click(); });
    $('backup-file-input').addEventListener('change', async function (e) {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      try {
        const text = await f.text();
        store.importBackupJson(text);
        showToast(t('toastBackupRestored'));
      } catch (err) {
        showToast('Invalid backup JSON: ' + (err.message || ''), true);
      }
      e.target.value = '';
    });

    $('btn-reset-all').addEventListener('click', function () {
      const now = Date.now();
      if (now > confirmResetAllUntil) {
        confirmResetAllUntil = now + 4000;
        showToast(t('toastConfirmResetAll'));
        return;
      }
      confirmResetAllUntil = 0;
      store.resetAll();
      showToast(t('toastAllReset'));
    });

    // Offline Ed25519 License Activation
    $('btn-activate-key').addEventListener('click', async function () {
      const keyStr = $('input-license-key').value.trim();
      const fb = $('license-feedback');
      fb.style.color = 'var(--text-sub)';
      fb.textContent = t('toastVerifying');
      const res = await license.activateKey(keyStr);
      if (res.valid) {
        fb.style.color = '#6ee7b7';
        fb.textContent = '✓ ' + res.message;
        showToast('👑 ' + res.message);
        renderAll();
      } else {
        fb.style.color = '#ff8a8a';
        fb.textContent = '✗ ' + res.message;
        showToast(res.message, true);
      }
    });

    // Global Stage Shortcuts
    window.addEventListener('keydown', function (e) {
      const tag = document.activeElement && document.activeElement.tagName;
      const inInput = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
      const settingsOpen = !$('settings-modal').classList.contains('hidden');
      const bonusOpen = !$('bonus-modal').classList.contains('hidden');
      const winnerOpen = !$('winner-overlay').classList.contains('hidden');

      if (e.key === 'Escape') {
        if (bonusOpen) $('bonus-modal').classList.add('hidden');
        else if (settingsOpen) closeSettings();
        else if (winnerOpen) closeWinnerOverlay();
        return;
      }

      if (inInput || settingsOpen || bonusOpen) return;

      if (e.code === 'Space' || e.key === ' ') {
        e.preventDefault();
        if (winnerOpen) {
          closeWinnerOverlay();
          startDrawSpin();
        } else {
          toggleDraw();
        }
      } else if (e.key === 'f' || e.key === 'F') {
        toggleFullscreen();
      } else if (e.key === 'm' || e.key === 'M') {
        $('btn-toggle-sound').click();
      }
    });

    renderAll();
    engine.start();

    global.XY_APP = {
      store: store,
      engine: engine,
      audio: audio,
      license: license,
      i18n: i18n,
      openSettings: openSettings,
      closeSettings: closeSettings,
      switchSettingsTab: switchSettingsTab,
      startDrawSpin: startDrawSpin,
      stopDrawAndReveal: stopDrawAndReveal,
      closeWinnerOverlay: closeWinnerOverlay,
      renderAll: renderAll
    };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initApp);
  } else {
    initApp();
  }
})(typeof window !== 'undefined' ? window : globalThis);
