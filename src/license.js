/**
 * 星耀年会 3D - 离线加密授权校验适配层（轻舟效率工坊 Ed25519 公钥体系）
 * ------------------------------------------------------------------
 * 1. 优先调用 `window.QZ_VERIFY_KEY(rawKey, 'LOT')`（兼容外部注入或内置的 `qz-ed25519-verifier.js`）。
 * 2. 支持单品授权码 `QZ-LOT-...` 与全家桶授权码 `QZ-ALL-...`（全家桶全站共享激活状态）。
 * 3. 纯离线公钥验签，绝不含任何私钥；购买链接使用 `https://qingzhou-tools.moyushe.workers.dev/buy?sku=LOT` 占位符。
 */
(function (global) {
  'use strict';

  const EDITION = "oss"; // 'demo' | 'pro' | 'oss'
  const STORE_URL = 'https://qingzhou-tools.moyushe.workers.dev/buy?sku=LOT';
  const PRODUCT_CODE = 'LOT';
  const DEMO_LIMIT = 30;
  const STORAGE_KEY = 'qz_license_v1_LOT';
  const BUNDLE_STORAGE_KEY = 'qz_license_v1_ALL';

  const REASON_MESSAGES = {
    empty: '请输入授权码',
    invalid_format: '授权码格式不正确，应为 QZ-LOT-XXXXXXXX-... 或 QZ-ALL-XXXXXXXX-...',
    invalid_sku: '未识别的产品授权码类型，请核对是否复制完整',
    sku_mismatch: '该授权码不适用于「星耀年会 3D」，请使用 LOT 或 ALL 全家桶授权码',
    invalid_signature: '授权码签名校验未通过，请确认未遗漏字符',
    invalid_public_key: '内置验签公钥异常'
  };

  let unlockedState = {
    unlocked: EDITION === 'pro',
    tier: EDITION === 'pro' ? 'PRO_OFFLINE' : (EDITION === 'oss' ? 'OSS_LITE' : 'FREE_DEMO'),
    key: '',
    sku: EDITION === 'pro' ? 'LOT' : '',
    keyId: '',
    productName: EDITION === 'pro' ? '星耀年会 3D 专业离线版' : '',
    verifiedAt: EDITION === 'pro' ? 'OFFLINE_PRO_EDITION' : ''
  };

  function isAcceptedSku(sku) {
    if (!sku) return true;
    const s = String(sku).toUpperCase();
    return s === 'LOT' || s === 'ALL' || s === 'LOTTERY' || s === 'BUNDLE' || s === 'PRO';
  }

  function getReasonMsg(code, fallback) {
    if (global.XY_I18N && global.XY_I18N.t) {
      const reasons = global.XY_I18N.t('licReasons');
      if (reasons && reasons[code]) return reasons[code];
    }
    return REASON_MESSAGES[code] || fallback || '授权码校验未通过';
  }

  function formatFailMessage(res) {
    if (res && res.message) return res.message;
    if (res && res.reason) return getReasonMsg(res.reason);
    return getReasonMsg('invalid_signature');
  }

  async function verifyKey(rawKey) {
    const trimmed = String(rawKey || '').trim();
    if (!trimmed) {
      return { valid: false, reason: 'empty', message: getReasonMsg('empty') };
    }

    const verifierFn =
      typeof global.QZ_VERIFY_KEY === 'function'
        ? global.QZ_VERIFY_KEY
        : (global.QZLicense && typeof global.QZLicense.verify === 'function' ? global.QZLicense.verify : null);

    if (!verifierFn) {
      return {
        valid: false,
        reason: 'verifier_unavailable',
        message: '离线验签模块未加载，请刷新页面重试'
      };
    }

    try {
      const res = await verifierFn(trimmed, PRODUCT_CODE);
      if (typeof res === 'boolean') {
        return res
          ? {
              valid: true,
              sku: PRODUCT_CODE,
              isBundle: false,
              tier: 'PRO_KEY',
              productName: 'StarAura 3D / 星耀年会 3D Pro',
              normalizedKey: trimmed.toUpperCase(),
              message: getReasonMsg('okLot')
            }
          : { valid: false, reason: 'invalid_signature', message: getReasonMsg('invalid_signature') };
      }

      if (res && res.valid) {
        if (res.sku && !isAcceptedSku(res.sku)) {
          return { valid: false, reason: 'sku_mismatch', message: getReasonMsg('sku_mismatch') };
        }
        const isBundle = !!(res.isBundle || String(res.sku || '').toUpperCase() === 'ALL');
        return {
          valid: true,
          sku: res.sku || PRODUCT_CODE,
          keyId: res.keyId || '',
          isBundle: isBundle,
          tier: isBundle ? 'PRO_BUNDLE' : 'PRO_KEY',
          productName: res.productName || (isBundle ? 'QingZhou All-Access Pro' : 'StarAura 3D / 星耀年会 3D Pro'),
          normalizedKey: res.normalizedKey || trimmed,
          message: isBundle ? getReasonMsg('okAll') : getReasonMsg('okLot')
        };
      }

      return {
        valid: false,
        reason: (res && res.reason) || 'invalid_signature',
        message: formatFailMessage(res)
      };
    } catch (err) {
      return {
        valid: false,
        reason: 'exception',
        message: 'Verify error: ' + (err && err.message ? err.message : 'unknown')
      };
    }
  }

  async function activateKey(rawKey) {
    const result = await verifyKey(rawKey);
    if (result.valid) {
      const cleanKey = result.normalizedKey || String(rawKey || '').trim();
      unlockedState = {
        unlocked: true,
        tier: result.tier || 'PRO_KEY',
        key: cleanKey,
        sku: result.sku || PRODUCT_CODE,
        keyId: result.keyId || '',
        productName: result.productName || '星耀年会 3D 专业版',
        verifiedAt: new Date().toISOString()
      };
      try {
        if (typeof localStorage !== 'undefined') {
          const targetKey = result.isBundle ? BUNDLE_STORAGE_KEY : STORAGE_KEY;
          localStorage.setItem(targetKey, cleanKey);
        }
      } catch (e) {}
    }
    return result;
  }

  async function restoreSavedLicense() {
    if (EDITION === 'pro') {
      unlockedState.unlocked = true;
      unlockedState.tier = 'PRO_OFFLINE';
      return unlockedState;
    }
    try {
      if (typeof localStorage !== 'undefined') {
        const candidates = [
          localStorage.getItem(STORAGE_KEY),
          localStorage.getItem(BUNDLE_STORAGE_KEY)
        ].filter(Boolean);

        for (let i = 0; i < candidates.length; i++) {
          const res = await verifyKey(candidates[i]);
          if (res.valid) {
            unlockedState = {
              unlocked: true,
              tier: res.tier || 'PRO_KEY',
              key: res.normalizedKey || candidates[i],
              sku: res.sku || PRODUCT_CODE,
              keyId: res.keyId || '',
              productName: res.productName || '星耀年会 3D 专业版',
              verifiedAt: new Date().toISOString()
            };
            return unlockedState;
          }
        }
      }
    } catch (e) {}
    return unlockedState;
  }

  function clearLicense() {
    if (EDITION === 'pro') return;
    unlockedState = {
      unlocked: false,
      tier: EDITION === 'oss' ? 'OSS_LITE' : 'FREE_DEMO',
      key: '',
      sku: '',
      keyId: '',
      productName: '',
      verifiedAt: ''
    };
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(STORAGE_KEY);
        localStorage.removeItem(BUNDLE_STORAGE_KEY);
      }
    } catch (e) {}
  }

  function isProUnlocked() {
    return EDITION === 'pro' || !!unlockedState.unlocked;
  }

  function getParticipantLimit() {
    if (EDITION === 'pro' || unlockedState.unlocked) return Infinity;
    if (EDITION === 'oss') return Infinity;
    return DEMO_LIMIT;
  }

  function getStoreUrl() {
    return STORE_URL;
  }

  function getEditionInfo() {
    return {
      edition: EDITION,
      productCode: PRODUCT_CODE,
      demoLimit: DEMO_LIMIT,
      storeUrl: STORE_URL,
      unlocked: isProUnlocked(),
      tier: unlockedState.tier,
      sku: unlockedState.sku,
      keyId: unlockedState.keyId,
      productName: unlockedState.productName,
      hasWatermark: EDITION === 'demo' && !unlockedState.unlocked
    };
  }

  global.XY_LICENSE = {
    EDITION: EDITION,
    DEMO_LIMIT: DEMO_LIMIT,
    PRODUCT_CODE: PRODUCT_CODE,
    verifyKey: verifyKey,
    activateKey: activateKey,
    restoreSavedLicense: restoreSavedLicense,
    clearLicense: clearLicense,
    isProUnlocked: isProUnlocked,
    getParticipantLimit: getParticipantLimit,
    getStoreUrl: getStoreUrl,
    getEditionInfo: getEditionInfo
  };
})(typeof window !== 'undefined' ? window : globalThis);
