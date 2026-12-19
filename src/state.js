/**
 * 星耀年会 3D - 状态管理与密码学安全抽奖引擎
 * 支持：localStorage 自动持久化、防重复中奖、弃奖作废与补抽、临时加奖、JSON 整库备份还原
 */
(function (global) {
  'use strict';

  const STATE_KEY = 'xingyao_lottery_3d_state_v1';

  function cryptoRandomInt(maxExclusive) {
    if (maxExclusive <= 1) return 0;
    const cryptoObj = global.crypto;
    if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
      const limit = Math.floor(0x100000000 / maxExclusive) * maxExclusive;
      const arr = new Uint32Array(1);
      let val;
      do {
        cryptoObj.getRandomValues(arr);
        val = arr[0];
      } while (val >= limit);
      return val % maxExclusive;
    }
    return Math.floor(Math.random() * maxExclusive);
  }

  function secureShuffle(items) {
    const copy = items.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = cryptoRandomInt(i + 1);
      const tmp = copy[i];
      copy[i] = copy[j];
      copy[j] = tmp;
    }
    return copy;
  }

  function formatTimestamp(date) {
    const d = date instanceof Date ? date : new Date(date);
    const pad = function (n) { return String(n).padStart(2, '0'); };
    return (
      d.getFullYear() + '-' +
      pad(d.getMonth() + 1) + '-' +
      pad(d.getDate()) + ' ' +
      pad(d.getHours()) + ':' +
      pad(d.getMinutes()) + ':' +
      pad(d.getSeconds())
    );
  }

  function createInitialState(langOverride) {
    const lang = langOverride || (global.XY_I18N ? global.XY_I18N.getLang() : 'zh');
    const sample = global.XY_SAMPLE;
    const isDemo = global.XY_LICENSE && global.XY_LICENSE.EDITION === 'demo' && !global.XY_LICENSE.isProUnlocked();
    const initialRoster = sample ? sample.createSampleRoster(isDemo ? 30 : 100, lang) : [];
    const defaultPrizes = sample ? sample.createDefaultPrizes(lang) : [];
    const defaultBrand = sample && sample.getDefaultBrand
      ? sample.getDefaultBrand(lang)
      : {
          companyName: '轻舟科技集团',
          title: '2026-2027 璀璨之夜 · 年度盛典',
          subtitle: '星耀同行 · 共赴新程',
          logoDataUrl: ''
        };
    return {
      version: 1,
      brand: defaultBrand,
      brandCustom: false,
      theme: 'red-gold',
      layout: 'sphere',
      soundMuted: false,
      soundVolume: 0.72,
      roster: initialRoster,
      rosterIsBuiltinSample: true,
      prizes: defaultPrizes,
      prizesIsBuiltinDefault: true,
      currentPrizeId: defaultPrizes.length ? defaultPrizes[defaultPrizes.length - 1].id : '',
      winners: [],
      roundCounter: 0
    };
  }

  class LotteryStore {
    constructor(storageAdapter) {
      this.storage = storageAdapter || (typeof localStorage !== 'undefined' ? localStorage : null);
      this.listeners = [];
      this.state = this.load();
    }

    subscribe(fn) {
      this.listeners.push(fn);
      return () => {
        this.listeners = this.listeners.filter(function (l) { return l !== fn; });
      };
    }

    emit(changeType) {
      this.save();
      for (let i = 0; i < this.listeners.length; i++) {
        try {
          this.listeners[i](this.state, changeType);
        } catch (e) {}
      }
    }

    load() {
      const fallback = createInitialState();
      if (!this.storage) return fallback;
      try {
        const raw = this.storage.getItem(STATE_KEY);
        if (!raw) return fallback;
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object') return fallback;
        const merged = {
          version: 1,
          brand: Object.assign({}, fallback.brand, parsed.brand || {}),
          brandCustom: !!parsed.brandCustom,
          theme: parsed.theme || fallback.theme,
          layout: parsed.layout || fallback.layout,
          soundMuted: !!parsed.soundMuted,
          soundVolume: typeof parsed.soundVolume === 'number' ? parsed.soundVolume : 0.72,
          roster: Array.isArray(parsed.roster) ? parsed.roster : fallback.roster,
          rosterIsBuiltinSample: parsed.rosterIsBuiltinSample === true,
          prizes: Array.isArray(parsed.prizes) && parsed.prizes.length ? parsed.prizes : fallback.prizes,
          prizesIsBuiltinDefault: parsed.prizesIsBuiltinDefault === true,
          currentPrizeId: parsed.currentPrizeId || '',
          winners: Array.isArray(parsed.winners) ? parsed.winners : [],
          roundCounter: Number(parsed.roundCounter) || 0
        };
        if (!merged.prizes.some(function (p) { return p.id === merged.currentPrizeId; })) {
          merged.currentPrizeId = merged.prizes[0] ? merged.prizes[0].id : '';
        }
        return merged;
      } catch (e) {
        return fallback;
      }
    }

    save() {
      if (!this.storage) return;
      try {
        this.storage.setItem(STATE_KEY, JSON.stringify(this.state));
      } catch (e) {
        // Ignore quota errors if very large logo uploaded
      }
    }

    getParticipantLimit() {
      return global.XY_LICENSE ? global.XY_LICENSE.getParticipantLimit() : Infinity;
    }

    getEffectiveRoster() {
      const limit = this.getParticipantLimit();
      if (!Number.isFinite(limit)) return this.state.roster;
      return this.state.roster.slice(0, limit);
    }

    isRosterCapped() {
      const limit = this.getParticipantLimit();
      return Number.isFinite(limit) && this.state.roster.length > limit;
    }

    getExcludedIds() {
      const set = new Set();
      for (let i = 0; i < this.state.winners.length; i++) {
        set.add(this.state.winners[i].participantId);
      }
      return set;
    }

    getEligiblePool() {
      const effective = this.getEffectiveRoster();
      const excluded = this.getExcludedIds();
      return effective.filter(function (p) { return !excluded.has(p.id); });
    }

    getPrizeById(prizeId) {
      return this.state.prizes.find(function (p) { return p.id === prizeId; }) || null;
    }

    getCurrentPrize() {
      return this.getPrizeById(this.state.currentPrizeId) || this.state.prizes[0] || null;
    }

    getPrizeProgress(prizeId) {
      const prize = this.getPrizeById(prizeId);
      if (!prize) return { total: 0, drawn: 0, remaining: 0, voided: 0 };
      let drawn = 0;
      let voided = 0;
      for (let i = 0; i < this.state.winners.length; i++) {
        const w = this.state.winners[i];
        if (w.prizeId === prizeId) {
          if (w.voided) voided++;
          else drawn++;
        }
      }
      return {
        total: prize.count,
        drawn: drawn,
        voided: voided,
        remaining: Math.max(0, prize.count - drawn)
      };
    }

    setTheme(themeId) {
      this.state.theme = themeId;
      this.emit('theme');
    }

    setLayout(layout) {
      this.state.layout = layout;
      this.emit('layout');
    }

    setBrand(patch) {
      this.state.brand = Object.assign({}, this.state.brand, patch);
      if (patch.companyName !== undefined || patch.title !== undefined || patch.subtitle !== undefined) {
        this.state.brandCustom = true;
      }
      this.emit('brand');
    }

    syncBuiltinsToLanguage(lang) {
      const sample = global.XY_SAMPLE;
      if (!sample) return;
      // Only localize built-in untouched defaults when no winners have been drawn yet
      if (!this.state.brandCustom && sample.getDefaultBrand) {
        const defBrand = sample.getDefaultBrand(lang);
        this.state.brand = Object.assign({}, defBrand, { logoDataUrl: this.state.brand.logoDataUrl || '' });
      }
      if (this.state.winners.length === 0) {
        if (this.state.rosterIsBuiltinSample) {
          this.state.roster = sample.createSampleRoster(this.state.roster.length || 100, lang);
        }
        if (this.state.prizesIsBuiltinDefault) {
          const prevId = this.state.currentPrizeId;
          this.state.prizes = sample.createDefaultPrizes(lang);
          if (!this.state.prizes.some((p) => p.id === prevId)) {
            this.state.currentPrizeId = this.state.prizes[this.state.prizes.length - 1].id;
          }
        }
      }
      this.emit('lang');
    }

    setSound(muted, volume) {
      if (typeof muted === 'boolean') this.state.soundMuted = muted;
      if (typeof volume === 'number') this.state.soundVolume = volume;
      this.emit('sound');
    }

    setCurrentPrize(prizeId) {
      if (this.getPrizeById(prizeId)) {
        this.state.currentPrizeId = prizeId;
        this.emit('prize');
      }
    }

    setRoster(participants, options) {
      const resetWinners = !options || options.resetWinners !== false;
      this.state.rosterIsBuiltinSample = !!(options && options.isBuiltinSample);
      this.state.roster = participants.map(function (p, idx) {
        return {
          id: p.id || ('p_' + (idx + 1)),
          name: String(p.name || '').trim(),
          dept: String(p.dept || '未分组').trim(),
          empNo: String(p.empNo || ('NO-' + String(idx + 1).padStart(3, '0'))).trim()
        };
      }).filter(function (p) { return p.name.length > 0; });

      if (resetWinners) {
        this.state.winners = [];
        this.state.roundCounter = 0;
      }
      this.emit('roster');
      return {
        totalImported: this.state.roster.length,
        activeCount: this.getEffectiveRoster().length,
        capped: this.isRosterCapped()
      };
    }

    setPrizes(prizes, options) {
      this.state.prizesIsBuiltinDefault = !!(options && options.isBuiltinDefault);
      this.state.prizes = prizes.map(function (p, i) {
        const count = Math.max(1, parseInt(p.count, 10) || 1);
        const batchSize = Math.max(1, Math.min(count, parseInt(p.batchSize, 10) || 1));
        return {
          id: p.id || ('prize_' + Date.now() + '_' + i),
          name: String(p.name || ('奖项' + (i + 1))).trim(),
          gift: String(p.gift || '').trim(),
          count: count,
          batchSize: batchSize,
          order: i
        };
      });
      if (!this.state.prizes.some((p) => p.id === this.state.currentPrizeId)) {
        this.state.currentPrizeId = this.state.prizes[0] ? this.state.prizes[0].id : '';
      }
      this.emit('prizes');
    }

    addBonusPrize(name, gift, count, batchSize) {
      const safeCount = Math.max(1, parseInt(count, 10) || 1);
      const safeBatch = Math.max(1, Math.min(safeCount, parseInt(batchSize, 10) || safeCount));
      const newPrize = {
        id: 'prize_bonus_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
        name: String(name || '临时加奖').trim(),
        gift: String(gift || '惊喜加码好礼').trim(),
        count: safeCount,
        batchSize: safeBatch,
        order: this.state.prizes.length
      };
      this.state.prizes.push(newPrize);
      this.state.currentPrizeId = newPrize.id;
      this.emit('prizes');
      return newPrize;
    }

    drawWinners(prizeId, overrideCount) {
      const prize = this.getPrizeById(prizeId || this.state.currentPrizeId);
      if (!prize) {
        return { ok: false, error: '请先选择有效奖项', winners: [] };
      }
      const progress = this.getPrizeProgress(prize.id);
      if (progress.remaining <= 0) {
        return { ok: false, error: '「' + prize.name + '」名额已全部抽完，可点击补抽或切换其他奖项', winners: [] };
      }
      const pool = this.getEligiblePool();
      if (pool.length === 0) {
        return { ok: false, error: '当前奖池已无未中奖人员！请导入更多人员或重置中奖记录', winners: [] };
      }

      const want = overrideCount != null ? Math.max(1, parseInt(overrideCount, 10) || 1) : prize.batchSize;
      const actualCount = Math.min(want, progress.remaining, pool.length);

      const shuffled = secureShuffle(pool);
      const picked = shuffled.slice(0, actualCount);

      this.state.roundCounter += 1;
      const roundNo = this.state.roundCounter;
      const wonAt = formatTimestamp(new Date());

      const newRecords = [];
      const existingSet = this.getExcludedIds();
      for (let i = 0; i < picked.length; i++) {
        const person = picked[i];
        if (existingSet.has(person.id)) continue; // 双重防重护栏
        existingSet.add(person.id);
        const rec = {
          recordId: 'win_' + Date.now() + '_' + roundNo + '_' + i,
          prizeId: prize.id,
          prizeName: prize.name,
          prizeGift: prize.gift,
          participantId: person.id,
          name: person.name,
          dept: person.dept,
          empNo: person.empNo,
          wonAt: wonAt,
          roundNo: roundNo,
          voided: false,
          voidReason: ''
        };
        this.state.winners.push(rec);
        newRecords.push(rec);
      }

      this.emit('draw');
      return {
        ok: true,
        prize: prize,
        roundNo: roundNo,
        winners: newRecords,
        remainingInPrize: this.getPrizeProgress(prize.id).remaining,
        remainingPool: this.getEligiblePool().length
      };
    }

    voidWinner(recordId, reason) {
      const rec = this.state.winners.find(function (w) { return w.recordId === recordId; });
      if (!rec || rec.voided) return null;
      rec.voided = true;
      rec.voidReason = reason || '未到场/作废补抽';
      this.emit('void');
      return rec;
    }

    resetWinners() {
      this.state.winners = [];
      this.state.roundCounter = 0;
      this.emit('reset-winners');
    }

    resetAll() {
      this.state = createInitialState();
      this.emit('reset-all');
    }

    getActiveWinners(prizeId) {
      return this.state.winners.filter(function (w) {
        if (w.voided) return false;
        if (prizeId && w.prizeId !== prizeId) return false;
        return true;
      });
    }

    exportWinnersTableData(includeVoided) {
      const i18n = global.XY_I18N;
      const headers = i18n
        ? i18n.t('exportHeaders')
        : ['序号', '奖项名称', '奖品内容', '中奖姓名', '所属部门', '工号/编号', '抽奖轮次', '中奖时间', '状态'];
      const list = includeVoided ? this.state.winners : this.getActiveWinners();
      const rows = list.map(function (w, idx) {
        const roundStr = i18n ? i18n.t('exportRoundFmt', { round: w.roundNo }) : ('第 ' + w.roundNo + ' 轮');
        const statusStr = w.voided
          ? (i18n ? i18n.t('exportStatusVoided', { reason: w.voidReason || 'Re-draw' }) : ('已作废（' + (w.voidReason || '补抽') + '）'))
          : (i18n ? i18n.t('exportStatusValid') : '有效中奖');
        return [
          idx + 1,
          w.prizeName,
          w.prizeGift || '',
          w.name,
          w.dept || '',
          w.empNo || '',
          roundStr,
          w.wonAt,
          statusStr
        ];
      });
      return { headers: headers, rows: rows };
    }

    exportBackupJson() {
      return JSON.stringify(this.state, null, 2);
    }

    importBackupJson(jsonText) {
      const parsed = JSON.parse(jsonText);
      if (!parsed || !Array.isArray(parsed.roster) || !Array.isArray(parsed.prizes)) {
        throw new Error('备份文件格式无效');
      }
      this.state = Object.assign(createInitialState(), parsed);
      this.emit('import-backup');
      return true;
    }
  }

  global.XY_STORE_CLASS = LotteryStore;
  global.XY_STATE_HELPERS = {
    secureShuffle: secureShuffle,
    formatTimestamp: formatTimestamp
  };
})(typeof window !== 'undefined' ? window : globalThis);
