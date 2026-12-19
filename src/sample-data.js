/**
 * 星耀年会 3D - 内置企业级示例名单（100人）与默认奖项配置
 * 100% 原创虚构企业人员数据，供开箱即测
 */
(function (global) {
  'use strict';

  const DEPARTMENTS = [
    { name: '研发中心', prefix: 'RD', count: 22 },
    { name: 'AI创新实验室', prefix: 'AI', count: 10 },
    { name: '产品设计部', prefix: 'PD', count: 12 },
    { name: '市场增长部', prefix: 'MK', count: 12 },
    { name: '大客户销售部', prefix: 'SL', count: 14 },
    { name: '运营中心', prefix: 'OP', count: 12 },
    { name: '财务法务部', prefix: 'FN', count: 9 },
    { name: '人力行政部', prefix: 'HR', count: 9 }
  ];

  const SAMPLE_NAMES = [
    '林知行', '陈思远', '苏晚晴', '周明轩', '顾清欢', '沈逸尘', '许安然', '陆景深', '江逾白', '程星河',
    '叶知秋', '唐嘉禾', '宋辞安', '温言蹊', '贺云起', '梁锦书', '韩墨渊', '谢听澜', '秦舒窈', '杜若溪',
    '方清晏', '孟昭华', '姜南星', '傅寒声', '夏栀初', '纪衡远', '彭致远', '袁诗涵', '罗景行', '邓羽墨',
    '曾子墨', '曹书瑶', '魏青川', '潘星野', '肖景澄', '蔡锦年', '蒋云舒', '于砚辞', '董嘉言', '范知微',
    '吕慕白', '丁若初', '苏砚清', '姚思齐', '卢云帆', '郭明朗', '何书言', '马驰野', '朱清辞', '胡景淮',
    '高星澜', '林予安', '郑念初', '王景明', '张凌云', '李清扬', '刘砚舟', '杨疏影', '黄星辞', '赵云霆',
    '吴沐辰', '徐令仪', '孙知夏', '胡锦瑟', '朱明哲', '高云舟', '林初见', '何晏清', '郭星燃', '马知许',
    '罗清和', '梁砚池', '宋明川', '郑思源', '谢云起', '韩知行', '唐清晏', '冯景言', '于星沉', '董沐瑶',
    '萧云舒', '程知礼', '曹星移', '袁青禾', '邓明澈', '许云深', '傅星河', '沈清川', '曾景行', '彭砚初',
    '吕星辞', '苏明轩', '卢知夏', '蒋清晏', '蔡云舒', '贾明朗', '丁星澜', '魏清和', '薛景深', '叶云舟'
  ];

  const EN_DEPARTMENTS = [
    { name: 'Engineering', prefix: 'ENG', count: 22 },
    { name: 'AI Research', prefix: 'AI', count: 10 },
    { name: 'Product Design', prefix: 'DES', count: 12 },
    { name: 'Growth & Mktg', prefix: 'MKT', count: 12 },
    { name: 'Global Sales', prefix: 'SLS', count: 14 },
    { name: 'Operations', prefix: 'OPS', count: 12 },
    { name: 'Finance & Legal', prefix: 'FIN', count: 9 },
    { name: 'People Ops', prefix: 'HR', count: 9 }
  ];

  const EN_SAMPLE_NAMES = [
    'Olivia Chen', 'Liam Carter', 'Sophia Patel', 'Noah Kim', 'Emma Brooks', 'Lucas Meyer', 'Mia Garcia', 'Ethan Wright', 'Ava Nguyen', 'Mason Scott',
    'Chloe Adams', 'Logan Baker', 'Harper Ross', 'Elijah Reed', 'Amelia Cook', 'James Morgan', 'Evelyn Bell', 'Benjamin Ward', 'Abigail Cox', 'Henry Diaz',
    'Emily Price', 'Alexander Gray', 'Ella Torres', 'Daniel Park', 'Scarlett Lin', 'Matthew Cruz', 'Grace Foster', 'Jackson Long', 'Victoria Shaw', 'Sebastian Fox',
    'Aria Bennett', 'David Morales', 'Luna Ortiz', 'Joseph Reyes', 'Layla Stewart', 'Samuel Perry', 'Zoey Powell', 'Owen Jenkins', 'Nora Hayes', 'Wyatt Barnes',
    'Riley Fisher', 'Jack Hughes', 'Lily Coleman', 'Caleb Simmons', 'Hannah Bryant', 'Nathan Russell', 'Addison Griffin', 'Ryan West', 'Eleanor Cole', 'Dylan Jordan',
    'Stella Woods', 'Luke Reynolds', 'Hazel Ellis', 'Isaac Gibson', 'Aurora Ford', 'Gabriel Hunt', 'Savannah Webb', 'Julian Stone', 'Audrey Hart', 'Leo Walsh',
    'Brooklyn Lane', 'Mateo Grant', 'Bella Knight', 'Asher Wells', 'Claire Pierce', 'Levi Palmer', 'Skylar Dunn', 'Ezra Dean', 'Lucy Hudson', 'Hudson Mills',
    'Paisley Boyd', 'Charles Rose', 'Naomi Berry', 'Thomas Burns', 'Elena Mason', 'Maverick Shaw', 'Caroline Reid', 'Josiah Black', 'Maya Holmes', 'Adrian Rice',
    'Kinsley Tucker', 'Christian Porter', 'Autumn Hunter', 'Ezekiel Hicks', 'Ruby Crawford', 'Colton Henry', 'Eva Wagner', 'Landon Olson', 'Serenity Snyder', 'Nolan Boyd',
    'Kennedy Fox', 'Hunter Stevens', 'Madelyn Warren', 'Roman Meyer', 'Piper Murray', 'Easton Freeman', 'Rylee Chapman', 'Axel Arnold', 'Jade Willis', 'Atlas Chen'
  ];

  function createSampleRoster(limit, lang) {
    const isEn = lang === 'en';
    const depts = isEn ? EN_DEPARTMENTS : DEPARTMENTS;
    const names = isEn ? EN_SAMPLE_NAMES : SAMPLE_NAMES;
    const codePrefix = isEn ? 'SA-' : 'QZ-';
    const list = [];
    let idx = 0;
    for (let d = 0; d < depts.length; d++) {
      const dept = depts[d];
      for (let i = 1; i <= dept.count && idx < names.length; i++) {
        const seq = String(idx + 1).padStart(3, '0');
        list.push({
          id: 'p_' + seq,
          empNo: codePrefix + dept.prefix + '-' + String(i).padStart(2, '0'),
          name: names[idx],
          dept: dept.name
        });
        idx++;
      }
    }
    if (typeof limit === 'number' && limit > 0) {
      return list.slice(0, limit);
    }
    return list;
  }

  function createDefaultPrizes(lang) {
    if (lang === 'en') {
      return [
        { id: 'prize_grand', name: 'Grand Prize', gift: 'MacBook Pro 16" / $2,500 Travel Voucher', count: 1, batchSize: 1, order: 0 },
        { id: 'prize_1', name: '1st Prize', gift: 'iPad Pro M4 / $1,000 Gift Card', count: 3, batchSize: 3, order: 1 },
        { id: 'prize_2', name: '2nd Prize', gift: 'AirPods Max / Dyson Gift Set', count: 5, batchSize: 5, order: 2 },
        { id: 'prize_3', name: '3rd Prize', gift: 'Apple Watch / $250 Gift Card', count: 10, batchSize: 5, order: 3 },
        { id: 'prize_lucky', name: 'Lucky Prize', gift: 'Holiday Gourmet Box / $50 Gift Card', count: 20, batchSize: 10, order: 4 }
      ];
    }
    return [
      {
        id: 'prize_grand',
        name: '特等奖',
        gift: '华为 Mate XT 非凡大师 / 万元梦想基金',
        count: 1,
        batchSize: 1,
        order: 0
      },
      {
        id: 'prize_1',
        name: '一等奖',
        gift: 'MacBook Air M4 15英寸 / 现金 ¥5,000',
        count: 3,
        batchSize: 3,
        order: 1
      },
      {
        id: 'prize_2',
        name: '二等奖',
        gift: 'iPad Pro / 戴森礼盒套装',
        count: 5,
        batchSize: 5,
        order: 2
      },
      {
        id: 'prize_3',
        name: '三等奖',
        gift: 'AirPods Pro 2 / 京东购物卡 ¥1,000',
        count: 10,
        batchSize: 5,
        order: 3
      },
      {
        id: 'prize_lucky',
        name: '幸运奖',
        gift: '新春定制高定礼盒 / 现金红包 ¥288',
        count: 20,
        batchSize: 10,
        order: 4
      }
    ];
  }

  function getDefaultBrand(lang) {
    if (lang === 'en') {
      return {
        companyName: 'QingZhou Studio',
        title: '2026–2027 GRAND GALA · LIVE RAFFLE',
        subtitle: 'CELEBRATE TOGETHER · SHINE BRIGHT',
        logoDataUrl: ''
      };
    }
    return {
      companyName: '轻舟科技集团',
      title: '2026-2027 璀璨之夜 · 年度盛典',
      subtitle: '星耀同行 · 共赴新程',
      logoDataUrl: ''
    };
  }

  const THEMES = {
    'red-gold': {
      id: 'red-gold',
      name: '红金盛典',
      desc: '国潮盛世红金，喜庆大气',
      accent: '#f8d57e',
      bgTop: '#2b0509',
      bgMid: '#4f0a13',
      bgBot: '#120205',
      cardFill: 'rgba(92, 14, 24, 0.78)',
      cardStroke: 'rgba(248, 213, 126, 0.72)',
      cardGlow: '#ffbe4f',
      textMain: '#fff7e6',
      textSub: '#f2c879',
      particleColors: ['#ffd875', '#ff9d3b', '#ff5757', '#fff2c2', '#f5b041'],
      confettiColors: ['#ffd700', '#ff4d4f', '#ff9f1c', '#fff3b0', '#e63946', '#ffbe0b'],
      ringColor: 'rgba(255, 208, 102, 0.34)',
      beamColor: 'rgba(255, 198, 88, 0.20)'
    },
    'cyber-star': {
      id: 'cyber-star',
      name: '星河璀璨',
      desc: '深空蓝金星云，科技未来',
      accent: '#5ce1ff',
      bgTop: '#03081a',
      bgMid: '#0a1b3f',
      bgBot: '#02040d',
      cardFill: 'rgba(12, 31, 70, 0.76)',
      cardStroke: 'rgba(92, 225, 255, 0.72)',
      cardGlow: '#38bdf8',
      textMain: '#f0f9ff',
      textSub: '#7dd3fc',
      particleColors: ['#5ce1ff', '#ffd166', '#818cf8', '#e0f2fe', '#38bdf8'],
      confettiColors: ['#38bdf8', '#ffd166', '#818cf8', '#22d3ee', '#f472b6', '#ffffff'],
      ringColor: 'rgba(92, 225, 255, 0.32)',
      beamColor: 'rgba(56, 189, 248, 0.22)'
    },
    'black-gold': {
      id: 'black-gold',
      name: '黑金奢华',
      desc: '尊享曜黑香槟金，高端峰会',
      accent: '#e5c17b',
      bgTop: '#09090b',
      bgMid: '#181410',
      bgBot: '#050506',
      cardFill: 'rgba(24, 21, 18, 0.84)',
      cardStroke: 'rgba(229, 193, 123, 0.74)',
      cardGlow: '#d4a653',
      textMain: '#fdf8ee',
      textSub: '#d9b56c',
      particleColors: ['#f3d692', '#c89b44', '#ffffff', '#e8c47c', '#9e7630'],
      confettiColors: ['#e5c17b', '#fff0c8', '#b8860b', '#ffffff', '#d4af37', '#f5deb3'],
      ringColor: 'rgba(229, 193, 123, 0.30)',
      beamColor: 'rgba(229, 193, 123, 0.18)'
    }
  };

  global.XY_SAMPLE = {
    createSampleRoster: createSampleRoster,
    createDefaultPrizes: createDefaultPrizes,
    getDefaultBrand: getDefaultBrand,
    THEMES: THEMES
  };
})(typeof window !== 'undefined' ? window : globalThis);
