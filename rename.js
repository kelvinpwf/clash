async function operator(proxies) {
  const args = typeof $arguments !== 'undefined' ? $arguments : {};

  // 参数配置（默认严格输出：前缀 | 地区-01）
  const rawName = args.name ? String(args.name).trim() : '';
  const cleanPrefix = rawName.replace(/[\s|｜]+$/g, '');
  const prefix = cleanPrefix ? `${cleanPrefix} | ` : '';
  const sep = args.sep !== undefined ? String(args.sep) : '-';
  const useFlag = String(args.flag).toLowerCase() === 'true';
  const keepBl = String(args.bl).toLowerCase() === 'true';
  const keepKeys = args.blkey
    ? String(args.blkey).split('+').map(k => k.trim()).filter(Boolean)
    : [];

  // 跳过流量/到期等信息节点，避免被误识别为地区
  const infoRegex = /剩余|流量|到期|过期|官网|网址|套餐|重置|订阅|通知|客服|群组|频道|更新|Expire|Traffic|Reset|Website/i;

  // 通用地区映射表（按优先级排序）
  const regions = [
    { name: '香港', flag: '🇭🇰', kw: /香港|深港|沪港|京港|广港|粤港|港车|Hong\s*Kong|HKT|HKBN|HGC|🇭🇰/i, codes: ['HK'] },
    { name: '台湾', flag: '🇹🇼', kw: /台湾|台灣|台北|新北|台中|高雄|彰化|Taiwan|Taipei|🇹🇼/i, codes: ['TW'] },
    { name: '澳门', flag: '🇲🇴', kw: /澳门|澳門|Macau|Macao|🇲🇴/i, codes: ['MO'] },
    { name: '日本', flag: '🇯🇵', kw: /日本|东京|東京|大阪|埼玉|名古屋|福冈|北海道|沪日|深日|广日|京日|苏日|Japan|Tokyo|Osaka|Saitama|🇯🇵/i, codes: ['JP'] },
    { name: '新加坡', flag: '🇸🇬', kw: /新加坡|狮城|獅城|坡县|沪新|深新|广新|Singapore|🇸🇬/i, codes: ['SG'] },
    { name: '美国', flag: '🇺🇸', kw: /美国|美國|美西|美东|美中|洛杉矶|圣何塞|硅谷|西雅图|纽约|芝加哥|达拉斯|凤凰城|迈阿密|华盛顿|旧金山|波特兰|阿什本|United\s*States|America|Los\s*Angeles|San\s*Jose|Seattle|New\s*York|Silicon|Dallas|Chicago|Phoenix|Miami|San\s*Francisco|Ashburn|🇺🇸/i, codes: ['US', 'USA'] },
    { name: '韩国', flag: '🇰🇷', kw: /韩国|韓國|首尔|首爾|春川|釜山|Korea|Seoul|Chuncheon|🇰🇷/i, codes: ['KR'] },
    { name: '英国', flag: '🇬🇧', kw: /英国|英國|伦敦|倫敦|曼彻斯特|United\s*Kingdom|Britain|England|London|🇬🇧/i, codes: ['UK', 'GB'] },
    { name: '德国', flag: '🇩🇪', kw: /德国|德國|法兰克福|法蘭克福|柏林|慕尼黑|Germany|Frankfurt|Berlin|🇩🇪/i, codes: ['DE'] },
    { name: '法国', flag: '🇫🇷', kw: /法国|法國|巴黎|马赛|France|Paris|Marseille|🇫🇷/i, codes: ['FR'] },
    { name: '加拿大', flag: '🇨🇦', kw: /加拿大|多伦多|多倫多|温哥华|溫哥華|蒙特利尔|Canada|Toronto|Vancouver|Montreal|🇨🇦/i, codes: ['CA'] },
    { name: '澳大利亚', flag: '🇦🇺', kw: /澳大利亚|澳大利亞|澳洲|悉尼|墨尔本|Australia|Sydney|Melbourne|🇦🇺/i, codes: ['AU'] },
    { name: '荷兰', flag: '🇳🇱', kw: /荷兰|荷蘭|阿姆斯特丹|Netherlands|Holland|Amsterdam|🇳🇱/i, codes: ['NL'] },
    { name: '俄罗斯', flag: '🇷🇺', kw: /俄罗斯|俄羅斯|莫斯科|伯力|圣彼得堡|新西伯利亚|Russia|Moscow|🇷🇺/i, codes: ['RU'] },
    { name: '印度', flag: '🇮🇳', kw: /印度|孟买|新德里|班加罗尔|India|Mumbai|Delhi|🇮🇳/i, codes: ['IN'] },
    { name: '马来西亚', flag: '🇲🇾', kw: /马来西亚|馬來西亞|马来|馬來|吉隆坡|Malaysia|Kuala\s*Lumpur|🇲🇾/i, codes: ['MY'] },
    { name: '泰国', flag: '🇹🇭', kw: /泰国|泰國|曼谷|Thailand|Bangkok|🇹🇭/i, codes: ['TH'] },
    { name: '越南', flag: '🇻🇳', kw: /越南|胡志明|河内|Vietnam|Ho\s*Chi\s*Minh|Hanoi|🇻🇳/i, codes: ['VN'] },
    { name: '菲律宾', flag: '🇵🇭', kw: /菲律宾|菲律賓|马尼拉|Philippines|Manila|🇵🇭/i, codes: ['PH'] },
    { name: '印度尼西亚', flag: '🇮🇩', kw: /印度尼西亚|印尼|雅加达|Indonesia|Jakarta|🇮🇩/i, codes: ['ID'] },
    { name: '土耳其', flag: '🇹🇷', kw: /土耳其|伊斯坦布尔|Turkey|Türkiye|Istanbul|🇹🇷/i, codes: ['TR'] },
    { name: '阿根廷', flag: '🇦🇷', kw: /阿根廷|布宜诺斯艾利斯|Argentina|🇦🇷/i, codes: ['AR'] },
    { name: '巴西', flag: '🇧🇷', kw: /巴西|圣保罗|Brazil|Sao\s*Paulo|🇧🇷/i, codes: ['BR'] },
    { name: '意大利', flag: '🇮🇹', kw: /意大利|義大利|米兰|罗马|Italy|Milan|Rome|🇮🇹/i, codes: ['IT'] },
    { name: '西班牙', flag: '🇪🇸', kw: /西班牙|马德里|巴塞罗那|Spain|Madrid|Barcelona|🇪🇸/i, codes: ['ES'] },
    { name: '瑞士', flag: '🇨🇭', kw: /瑞士|苏黎世|日内瓦|Switzerland|Zurich|Geneva|🇨🇭/i, codes: ['CH'] },
    { name: '瑞典', flag: '🇸🇪', kw: /瑞典|斯德哥尔摩|Sweden|Stockholm|🇸🇪/i, codes: ['SE'] },
    { name: '挪威', flag: '🇳🇴', kw: /挪威|奥斯陆|Norway|Oslo|🇳🇴/i, codes: [] },
    { name: '芬兰', flag: '🇫🇮', kw: /芬兰|芬蘭|赫尔辛基|Finland|Helsinki|🇫🇮/i, codes: ['FI'] },
    { name: '波兰', flag: '🇵🇱', kw: /波兰|波蘭|华沙|Poland|Warsaw|🇵🇱/i, codes: ['PL'] },
    { name: '爱尔兰', flag: '🇮🇪', kw: /爱尔兰|愛爾蘭|都柏林|Ireland|Dublin|🇮🇪/i, codes: ['IE'] },
    { name: '奥地利', flag: '🇦🇹', kw: /奥地利|奧地利|维也纳|Austria|Vienna|🇦🇹/i, codes: ['AT'] },
    { name: '比利时', flag: '🇧🇪', kw: /比利时|比利時|布鲁塞尔|Belgium|Brussels|🇧🇪/i, codes: ['BE'] },
    { name: '捷克', flag: '🇨🇿', kw: /捷克|布拉格|Czech|Prague|🇨🇿/i, codes: ['CZ'] },
    { name: '丹麦', flag: '🇩🇰', kw: /丹麦|丹麥|哥本哈根|Denmark|Copenhagen|🇩🇰/i, codes: ['DK'] },
    { name: '葡萄牙', flag: '🇵🇹', kw: /葡萄牙|里斯本|Portugal|Lisbon|🇵🇹/i, codes: ['PT'] },
    { name: '希腊', flag: '🇬🇷', kw: /希腊|希臘|雅典|Greece|Athens|🇬🇷/i, codes: ['GR'] },
    { name: '乌克兰', flag: '🇺🇦', kw: /乌克兰|烏克蘭|基辅|Ukraine|Kyiv|🇺🇦/i, codes: ['UA'] },
    { name: '阿联酋', flag: '🇦🇪', kw: /阿联酋|阿聯酋|迪拜|杜拜|United\s*Arab\s*Emirates|Dubai|🇦🇪/i, codes: ['AE'] },
    { name: '以色列', flag: '🇮🇱', kw: /以色列|特拉维夫|Israel|Tel\s*Aviv|🇮🇱/i, codes: ['IL'] },
    { name: '南非', flag: '🇿🇦', kw: /南非|约翰内斯堡|South\s*Africa|Johannesburg|🇿🇦/i, codes: ['ZA'] },
    { name: '墨西哥', flag: '🇲🇽', kw: /墨西哥|Mexico|🇲🇽/i, codes: ['MX'] },
    { name: '智利', flag: '🇨🇱', kw: /智利|圣地亚哥|Chile|Santiago|🇨🇱/i, codes: ['CL'] },
    { name: '哥伦比亚', flag: '🇨🇴', kw: /哥伦比亚|哥倫比亞|Colombia|🇨🇴/i, codes: ['CO'] },
    { name: '新西兰', flag: '🇳🇿', kw: /新西兰|新西蘭|纽西兰|奥克兰|New\s*Zealand|Auckland|🇳🇿/i, codes: ['NZ'] },
    { name: '匈牙利', flag: '🇭🇺', kw: /匈牙利|布达佩斯|Hungary|Budapest|🇭🇺/i, codes: ['HU'] },
    { name: '罗马尼亚', flag: '🇷🇴', kw: /罗马尼亚|羅馬尼亞|Romania|🇷🇴/i, codes: ['RO'] },
    { name: '卢森堡', flag: '🇱🇺', kw: /卢森堡|盧森堡|Luxembourg|🇱🇺/i, codes: ['LU'] },
    { name: '冰岛', flag: '🇮🇸', kw: /冰岛|冰島|Iceland|🇮🇸/i, codes: [] },
    { name: '柬埔寨', flag: '🇰🇭', kw: /柬埔寨|金边|Cambodia|🇰🇭/i, codes: ['KH'] },
    { name: '巴基斯坦', flag: '🇵🇰', kw: /巴基斯坦|Pakistan|🇵🇰/i, codes: ['PK'] },
    { name: '埃及', flag: '🇪🇬', kw: /埃及|开罗|Egypt|Cairo|🇪🇬/i, codes: ['EG'] },
    { name: '尼日利亚', flag: '🇳🇬', kw: /尼日利亚|奈及利亞|Nigeria|🇳🇬/i, codes: ['NG'] },
    { name: '哈萨克斯坦', flag: '🇰🇿', kw: /哈萨克斯坦|哈薩克斯坦|Kazakhstan|🇰🇿/i, codes: ['KZ'] },
    { name: '沙特', flag: '🇸🇦', kw: /沙特|Saudi|🇸🇦/i, codes: ['SA'] },
    { name: '中国', flag: '🇨🇳', kw: /中国|中國|回国|回國|国内|國內|大陆|大陸|北京|上海|广州|深圳|杭州|🇨🇳/i, codes: [] }
  ];

  const matchRegion = (text) => {
    for (const r of regions) {
      if (r.kw.test(text)) return r;
      if (r.codes.length > 0) {
        const codeRe = new RegExp(`(?:^|[^a-zA-Z])(?:${r.codes.join('|')})(?:[^a-zA-Z]|$)`, 'i');
        if (codeRe.test(text)) return r;
      }
    }
    return null;
  };

  const counter = {};

  return proxies.map(proxy => {
    const raw = (proxy.name || '').trim();

    // 信息节点保留原样（可选加前缀）
    if (infoRegex.test(raw)) {
      proxy.name = `${prefix}${raw}`.trim();
      return proxy;
    }

    const region = matchRegion(raw);
    if (!region) {
      // 未收录的冷门地区：去掉原有国旗后保留原名，防止丢信息
      const cleaned = raw.replace(/[\u{1F1E6}-\u{1F1FF}]{2}/gu, '').replace(/\s+/g, ' ').trim();
      proxy.name = `${prefix}${cleaned}`.trim();
      return proxy;
    }

    counter[region.name] = (counter[region.name] || 0) + 1;
    const num = String(counter[region.name]).padStart(2, '0');
    const flagPart = useFlag ? `${region.flag} ` : '';
    let newName = `${prefix}${flagPart}${region.name}${sep}${num}`;

    // 可选：保留特定关键词
    if (keepKeys.length > 0) {
      const matched = [];
      for (const key of keepKeys) {
        const textOnly = key.replace(/[^\w\u4e00-\u9fa5]/g, '');
        if (textOnly && new RegExp(textOnly, 'i').test(raw)) {
          matched.push(key);
        }
      }
      if (matched.length > 0) {
        newName += ` ${matched.join(' ')}`;
      }
    }

    // 可选：保留非 1x 倍率
    if (keepBl) {
      const m = raw.match(/(?:^|[\s[(【|_-])(?:[xX×]\s*(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*[xX×倍])(?:$|[\s\])】|_-])/);
      const val = m ? (m[1] || m[2]) : null;
      if (val && parseFloat(val) !== 1) {
        newName += ` ${val}x`;
      }
    }

    proxy.name = newName.replace(/\s+/g, ' ').trim();
    return proxy;
  });
}
