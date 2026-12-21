/**
 * Sub-Store 节点操作 → 脚本操作。默认保留全部节点，只改名称。
 * name 为前缀，sep 为编号分隔符（默认 -），blkey 用 + 或 | 分隔标签。
 * flag=true 添加旗帜，bl=true 按地区和倍率分别编号（香港 4.5x-01）。
 * 1x 与未标倍率的节点共用编号。one=true 隐藏只有一个节点的组的序号。
 * out=zh 中文（默认），out=en 地区代码，out=quan 英文全称，out=flag 仅用旗帜表示地区。
 * dropTips=true 仅过滤四条客户端升级提示，默认关闭。请放在其他改名操作之前。
 * 远程参数示例  #name=ABC&blkey=%E7%A7%BB%E5%8A%A8%E4%BC%98%E5%8C%96%2BAI&dropTips=true
 */
async function operator(proxies) {
  const args = (typeof $arguments !== 'undefined' && $arguments) || {};
  const enabled = v => /^(true|1|on|yes)$/i.test(String(v).trim());
  const name = String(args.name || '').trim().replace(/[\s|｜]+$/g, '');
  const prefix = name ? `${name} | ` : '';
  const sep = args.sep === undefined ? '-' : String(args.sep);
  const useFlag = enabled(args.flag);
  const keepBl = enabled(args.bl);
  const hideSingle = enabled(args.one);
  const dropTips = enabled(args.dropTips);
  const out = String(args.out || 'zh').trim().toLowerCase();

  // 保持参数中的标签顺序。只把独立的 AI 视为标签，忽略 Taiwan、Dubai 等词中的 ai。
  const keys = new Map();
  for (const value of String(args.blkey || '').split(/[+|｜]/)) {
    const label = value.trim();
    const key = label.toLowerCase();
    if (key && !keys.has(key)) keys.set(key, label);
  }
  // 倍率可紧贴中文，例如 3x高倍家宽。排除英文单词、分辨率和小数片段。
  const multiplier = /(?:^|[^a-z\d.])(?:[x×]\s*(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*[x×倍])(?![a-z\d.])/i;
  // 仅在识别公告时忽略倍率后的“流量”，仍检查同一名称中的其他提示。
  const billedTraffic = new RegExp('(' + multiplier.source + ')\\s*流量', 'gi');

  function rateOf(raw) {
    const match = raw.match(multiplier);
    if (!match) return '';
    // 将 4.50X、x4.5 和 4.5倍 归入同一组，1x 与未标倍率的节点一起编号。
    const value = Number(match[1] || match[2]);
    return Number.isFinite(value) && value !== 1 ? `${value}x` : '';
  }

  function labelsOf(raw, rate) {
    const labels = [];
    const lower = raw.toLowerCase();
    for (const [key, label] of keys) {
      if (key === rate) continue;
      const found = key === 'ai' ? /(?:^|[^a-z])ai(?![a-z])/.test(lower) : lower.includes(key);
      if (found) labels.push(label);
    }
    return labels;
  }

  // 只对未被改名的四条完整提示生效。其余信息、未知线路及测试线路均保留。
  const tip = /^❗\uFE0F?\s*(?:如果只显示此节点|是客户端太旧导致|请到网站使用教程|更新一下客户端)\s*\|\s*0\.1x$/i;
  const info = /剩余|流量|到期|过期|官网|网址|套餐|重置|订阅|通知|客服|群组|频道|更新|Expire|Traffic|Reset|Website/i;
  const regions = getRegions();
  const codeByFlag = new Map();
  const flagByCode = new Map();
  const words = new Map();
  const normalize = text => text.toLowerCase().replace(/[\s_-]+/g, ' ');
  for (const [code, aliases] of Object.entries(regions)) {
    // 字母 A 对应区域指示符 U+1F1E6。
    const flag = String.fromCodePoint(...Array.from(code, ch => 0x1F1E6 + ch.charCodeAt(0) - 65));
    codeByFlag.set(flag, code);
    flagByCode.set(code, flag);
    if (code === 'CN') continue;
    for (const alias of aliases) {
      const word = normalize(alias);
      words.set(word, code);
      if (word.includes(' ')) words.set(word.replace(/ /g, ''), code);
    }
  }
  // 一次构建地名匹配规则。同一位置先试长地名，避免“印度”截断“印度尼西亚”。
  const escaped = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const terms = Array.from(words.keys()).sort((a, b) => b.length - a.length);
  const isChinese = word => /[\u4e00-\u9fff]/.test(word);
  const chinese = new RegExp(terms.filter(isChinese).map(escaped).join('|'));
  const latin = terms.filter(word => !isChinese(word)).map(escaped).join('|');
  const english = new RegExp('(?:^|[^a-z])(' + latin + ')(?![a-z])');
  const china = new RegExp(regions.CN.map(normalize).map(escaped).join('|'));
  const reserved = new Set('AI SS CF NF CM CU DO LB TV TG BT GG AS NO IS TO'.split(' '));
  function identify(raw) {
    // 部分订阅用 🇨🇳 标注台湾、香港、澳门等线路，先识别更具体的地名和代码。
    const markers = raw.match(/[\u{1F1E6}-\u{1F1FF}]{2}/gu) || [];
    for (const marker of markers) {
      const code = codeByFlag.get(marker);
      if (code && code !== 'CN') return code;
    }
    const text = normalize(raw);
    const zh = chinese.exec(text);
    if (zh) return words.get(zh[0]);
    const en = english.exec(text);
    if (en) return words.get(en[1]);

    // 只在完整字母段上找代码，避开 AI、协议、运营商标签及 100GB 一类流量单位。
    const tokens = raw.replace(/\d\s*GB(?![a-z])/gi, ' ')
      .replace(/\b(?:my|in|it|me|at|by|be|am|so|us)\s+(?=[a-z])/g, ' ')
      .match(/[a-z]+/gi) || [];
    let cn = markers.includes('🇨🇳') || china.test(text);
    for (const token of tokens) {
      let code = token.toUpperCase();
      if (code === 'UK') code = 'GB';
      if (code === 'USA') code = 'US';
      if (code === 'CN') cn = true;
      else if (code.length === 2 && regions[code] && !reserved.has(code)) return code;
    }
    return cn ? 'CN' : null;
  }

  // 按地区和显示的倍率分别编号。其他标签不参与分组，保留原订阅顺序。
  const counts = new Map();
  const rows = [];
  for (const proxy of proxies) {
    const raw = String(proxy.name || '').trim();
    if (dropTips && tip.test(raw)) continue;
    const code = info.test(raw.replace(billedTraffic, '$1')) ? null : identify(raw);
    const rate = code && keepBl ? rateOf(raw) : '';
    const group = `${code}:${rate}`;
    const index = code ? (counts.get(group) || 0) + 1 : 0;
    if (code) counts.set(group, index);
    rows.push({ proxy, raw, code, rate, group, index });
  }

  return rows.map(({ proxy, raw, code, rate, group, index }) => {
    if (!code) {
      proxy.name = `${prefix}${raw}`.trim();
      return proxy;
    }
    const [zh, en] = regions[code];
    const flag = flagByCode.get(code);
    let title = zh;
    if (out === 'en' || out === 'us') title = code;
    if (out === 'quan') title = en;
    if (out === 'flag' || out === 'gq') title = flag;
    if (useFlag && title !== flag) title = `${flag} ${title}`;
    if (rate) title += ` ${rate}`;
    const number = hideSingle && counts.get(group) === 1 ? '' : sep + String(index).padStart(2, '0');
    proxy.name = [prefix + title + number, ...labelsOf(raw, rate)].join(' ').replace(/\s+/g, ' ').trim();
    return proxy;
  });

  // ISO 3166-1 两字母代码，按中文显示名、英文全称、繁体及别名排列。
  // 地区名称取自本地 Intl.DisplayNames，保留原有简称和城市。运行时不依赖 Intl。
  function getRegions() {
    return {
      AD: ['安道尔', 'Andorra', '安道爾'],
      AE: ['阿联酋', 'United Arab Emirates', '阿拉伯联合酋长国', '阿拉伯聯合大公國', '阿聯酋', '迪拜', '杜拜', 'Dubai', 'Abu Dhabi',
        '阿布扎比'],
      AF: ['阿富汗', 'Afghanistan'],
      AG: ['安提瓜和巴布达', 'Antigua & Barbuda', '安地卡及巴布達'],
      AI: ['安圭拉', 'Anguilla', '安奎拉'],
      AL: ['阿尔巴尼亚', 'Albania', '阿爾巴尼亞'],
      AM: ['亚美尼亚', 'Armenia', '亞美尼亞'],
      AO: ['安哥拉', 'Angola'],
      AQ: ['南极洲', 'Antarctica', '南極洲'],
      AR: ['阿根廷', 'Argentina', '布宜诺斯艾利斯', 'Buenos Aires'],
      AS: ['美属萨摩亚', 'American Samoa', '美屬薩摩亞'],
      AT: ['奥地利', 'Austria', '奧地利', '维也纳', 'Vienna'],
      AU: ['澳大利亚', 'Australia', '澳洲', '澳大利亞', '悉尼', '墨尔本', 'Sydney', 'Melbourne'],
      AW: ['阿鲁巴', 'Aruba', '荷屬阿魯巴'],
      AX: ['奥兰群岛', 'Åland Islands', '奧蘭群島'],
      AZ: ['阿塞拜疆', 'Azerbaijan', '亞塞拜然'],
      BA: ['波斯尼亚和黑塞哥维那', 'Bosnia & Herzegovina', '波士尼亞與赫塞哥維納', '波黑'],
      BB: ['巴巴多斯', 'Barbados', '巴貝多'],
      BD: ['孟加拉国', 'Bangladesh', '孟加拉', '达卡', '達卡', 'Dhaka'],
      BE: ['比利时', 'Belgium', '比利時', '布鲁塞尔', 'Brussels'],
      BF: ['布基纳法索', 'Burkina Faso', '布吉納法索'],
      BG: ['保加利亚', 'Bulgaria', '保加利亞'],
      BH: ['巴林', 'Bahrain'],
      BI: ['布隆迪', 'Burundi', '蒲隆地'],
      BJ: ['贝宁', 'Benin', '貝南'],
      BL: ['圣巴泰勒米', 'St. Barthélemy', '聖巴瑟米'],
      BM: ['百慕大', 'Bermuda', '百慕達'],
      BN: ['文莱', 'Brunei', '汶萊'],
      BO: ['玻利维亚', 'Bolivia', '玻利維亞'],
      BQ: ['荷属加勒比区', 'Caribbean Netherlands', '荷蘭加勒比區'],
      BR: ['巴西', 'Brazil', '圣保罗', 'Sao Paulo', 'São Paulo'],
      BS: ['巴哈马', 'Bahamas', '巴哈馬'],
      BT: ['不丹', 'Bhutan'],
      BV: ['布韦岛', 'Bouvet Island', '布威島'],
      BW: ['博茨瓦纳', 'Botswana', '波札那'],
      BY: ['白俄罗斯', 'Belarus', '白俄羅斯'],
      BZ: ['伯利兹', 'Belize', '貝里斯'],
      CA: ['加拿大', 'Canada', '多伦多', '多倫多', '温哥华', '溫哥華', '蒙特利尔', 'Toronto', 'Vancouver', 'Montreal'],
      CC: ['科科斯（基林）群岛', 'Cocos (Keeling) Islands', '科克斯（基靈）群島'],
      CD: ['刚果（金）', 'Congo - Kinshasa', '剛果（金夏沙）'],
      CF: ['中非共和国', 'Central African Republic', '中非共和國'],
      CG: ['刚果（布）', 'Congo - Brazzaville', '剛果（布拉薩）'],
      CH: ['瑞士', 'Switzerland', '苏黎世', '日内瓦', 'Zurich', 'Geneva'],
      CI: ['科特迪瓦', 'Côte d’Ivoire', '象牙海岸'],
      CK: ['库克群岛', 'Cook Islands', '庫克群島'],
      CL: ['智利', 'Chile', '圣地亚哥', 'Santiago'],
      CM: ['喀麦隆', 'Cameroon', '喀麥隆'],
      CN: ['中国', 'China', '中國', '回国', '回國', '国内', '國內', '大陆', '大陸', '北京', '上海', '广州', '深圳', '杭州'],
      CO: ['哥伦比亚', 'Colombia', '哥倫比亞'],
      CR: ['哥斯达黎加', 'Costa Rica', '哥斯大黎加'],
      CU: ['古巴', 'Cuba'],
      CV: ['佛得角', 'Cape Verde', '維德角'],
      CW: ['库拉索', 'Curaçao', '庫拉索'],
      CX: ['圣诞岛', 'Christmas Island', '聖誕島'],
      CY: ['塞浦路斯', 'Cyprus', '賽普勒斯'],
      CZ: ['捷克', 'Czechia', '布拉格', 'Czech', 'Prague'],
      DE: ['德国', 'Germany', '德國', '法兰克福', '法蘭克福', '柏林', '慕尼黑', 'Frankfurt', 'Berlin', 'Munich'],
      DJ: ['吉布提', 'Djibouti', '吉布地'],
      DK: ['丹麦', 'Denmark', '丹麥', '哥本哈根', 'Copenhagen'],
      DM: ['多米尼克', 'Dominica'],
      DO: ['多米尼加共和国', 'Dominican Republic', '多明尼加共和國'],
      DZ: ['阿尔及利亚', 'Algeria', '阿爾及利亞'],
      EC: ['厄瓜多尔', 'Ecuador', '厄瓜多'],
      EE: ['爱沙尼亚', 'Estonia', '愛沙尼亞'],
      EG: ['埃及', 'Egypt', '开罗', 'Cairo'],
      EH: ['西撒哈拉', 'Western Sahara'],
      ER: ['厄立特里亚', 'Eritrea', '厄利垂亞'],
      ES: ['西班牙', 'Spain', '马德里', '巴塞罗那', 'Madrid', 'Barcelona'],
      ET: ['埃塞俄比亚', 'Ethiopia', '衣索比亞'],
      FI: ['芬兰', 'Finland', '芬蘭', '赫尔辛基', 'Helsinki'],
      FJ: ['斐济', 'Fiji', '斐濟'],
      FK: ['福克兰群岛', 'Falkland Islands', '福克蘭群島'],
      FM: ['密克罗尼西亚', 'Micronesia', '密克羅尼西亞'],
      FO: ['法罗群岛', 'Faroe Islands', '法羅群島'],
      FR: ['法国', 'France', '法國', '巴黎', '马赛', 'Paris', 'Marseille'],
      GA: ['加蓬', 'Gabon', '加彭'],
      GB: ['英国', 'United Kingdom', '英國', '伦敦', '倫敦', '曼彻斯特', 'Britain', 'England', 'London', 'Manchester',
        'Great Britain'],
      GD: ['格林纳达', 'Grenada', '格瑞那達'],
      GE: ['格鲁吉亚', 'Georgia', '喬治亞'],
      GF: ['法属圭亚那', 'French Guiana', '法屬圭亞那'],
      GG: ['根西岛', 'Guernsey', '根息'],
      GH: ['加纳', 'Ghana', '迦納'],
      GI: ['直布罗陀', 'Gibraltar', '直布羅陀'],
      GL: ['格陵兰', 'Greenland', '格陵蘭'],
      GM: ['冈比亚', 'Gambia', '甘比亞'],
      GN: ['几内亚', 'Guinea', '幾內亞'],
      GP: ['瓜德罗普', 'Guadeloupe', '瓜地洛普'],
      GQ: ['赤道几内亚', 'Equatorial Guinea', '赤道幾內亞'],
      GR: ['希腊', 'Greece', '希臘', '雅典', 'Athens'],
      GS: ['南乔治亚和南桑威奇群岛', 'South Georgia & South Sandwich Islands', '南喬治亞與南三明治群島'],
      GT: ['危地马拉', 'Guatemala', '瓜地馬拉'],
      GU: ['关岛', 'Guam', '關島'],
      GW: ['几内亚比绍', 'Guinea-Bissau', '幾內亞比索'],
      GY: ['圭亚那', 'Guyana', '蓋亞那'],
      HK: ['香港', 'Hong Kong', '中国香港特别行政区', '中國香港特別行政區', '深港', '沪港', '京港', '广港', '粤港', '港车', 'HKT', 'HKBN',
        'HGC', '滬港', '廣港', '杭港', '呼港'],
      HM: ['赫德岛和麦克唐纳群岛', 'Heard Island & McDonald Islands', '赫德島及麥唐納群島'],
      HN: ['洪都拉斯', 'Honduras', '宏都拉斯'],
      HR: ['克罗地亚', 'Croatia', '克羅埃西亞'],
      HT: ['海地', 'Haiti'],
      HU: ['匈牙利', 'Hungary', '布达佩斯', 'Budapest'],
      ID: ['印度尼西亚', 'Indonesia', '印尼', '雅加达', 'Jakarta', '印度尼西亞', '雅加達'],
      IE: ['爱尔兰', 'Ireland', '愛爾蘭', '都柏林', 'Dublin'],
      IL: ['以色列', 'Israel', '特拉维夫', 'Tel Aviv'],
      IM: ['马恩岛', 'Isle of Man', '曼島'],
      IN: ['印度', 'India', '孟买', '新德里', '班加罗尔', 'Mumbai', 'Delhi', '孟買', 'Bangalore'],
      IO: ['英属印度洋领地', 'British Indian Ocean Territory', '英屬印度洋領地'],
      IQ: ['伊拉克', 'Iraq'],
      IR: ['伊朗', 'Iran'],
      IS: ['冰岛', 'Iceland', '冰島'],
      IT: ['意大利', 'Italy', '義大利', '米兰', '罗马', 'Milan', 'Rome'],
      JE: ['泽西岛', 'Jersey', '澤西島'],
      JM: ['牙买加', 'Jamaica', '牙買加'],
      JO: ['约旦', 'Jordan', '約旦'],
      JP: ['日本', 'Japan', '东京', '東京', '大阪', '埼玉', '名古屋', '福冈', '北海道', '沪日', '深日', '广日', '京日', '苏日', 'Tokyo',
        'Osaka', 'Saitama', '大阪府', '福岡', '杭日', '呼日', '大坂', 'Nagoya', 'Fukuoka'],
      KE: ['肯尼亚', 'Kenya', '肯亞'],
      KG: ['吉尔吉斯斯坦', 'Kyrgyzstan', '吉爾吉斯'],
      KH: ['柬埔寨', 'Cambodia', '金边', 'Phnom Penh'],
      KI: ['基里巴斯', 'Kiribati', '吉里巴斯'],
      KM: ['科摩罗', 'Comoros', '葛摩'],
      KN: ['圣基茨和尼维斯', 'St. Kitts & Nevis', '聖克里斯多福及尼維斯'],
      KP: ['朝鲜', 'North Korea', '北韓'],
      KR: ['韩国', 'South Korea', '南韓', '韓國', '首尔', '首爾', '春川', '釜山', 'Korea', 'Seoul', 'Chuncheon', 'Busan'],
      KW: ['科威特', 'Kuwait'],
      KY: ['开曼群岛', 'Cayman Islands', '開曼群島'],
      KZ: ['哈萨克斯坦', 'Kazakhstan', '哈薩克', '哈薩克斯坦', 'Almaty'],
      LA: ['老挝', 'Laos', '寮國'],
      LB: ['黎巴嫩', 'Lebanon'],
      LC: ['圣卢西亚', 'St. Lucia', '聖露西亞'],
      LI: ['列支敦士登', 'Liechtenstein', '列支敦斯登'],
      LK: ['斯里兰卡', 'Sri Lanka', '斯里蘭卡', '科伦坡', 'Colombo'],
      LR: ['利比里亚', 'Liberia', '賴比瑞亞'],
      LS: ['莱索托', 'Lesotho', '賴索托'],
      LT: ['立陶宛', 'Lithuania'],
      LU: ['卢森堡', 'Luxembourg', '盧森堡'],
      LV: ['拉脱维亚', 'Latvia', '拉脫維亞'],
      LY: ['利比亚', 'Libya', '利比亞'],
      MA: ['摩洛哥', 'Morocco'],
      MC: ['摩纳哥', 'Monaco', '摩納哥'],
      MD: ['摩尔多瓦', 'Moldova', '摩爾多瓦'],
      ME: ['黑山', 'Montenegro', '蒙特內哥羅'],
      MF: ['法属圣马丁', 'St. Martin', '法屬聖馬丁'],
      MG: ['马达加斯加', 'Madagascar', '馬達加斯加'],
      MH: ['马绍尔群岛', 'Marshall Islands', '馬紹爾群島'],
      MK: ['北马其顿', 'North Macedonia', '北馬其頓'],
      ML: ['马里', 'Mali', '馬利'],
      MM: ['缅甸', 'Myanmar (Burma)', '緬甸', '仰光', 'Yangon'],
      MN: ['蒙古', 'Mongolia', '乌兰巴托', 'Ulaanbaatar'],
      MO: ['澳门', 'Macao', '中国澳门特别行政区', '中國澳門特別行政區', '澳門', 'Macau'],
      MP: ['北马里亚纳群岛', 'Northern Mariana Islands', '北馬利安納群島'],
      MQ: ['马提尼克', 'Martinique', '馬丁尼克'],
      MR: ['毛里塔尼亚', 'Mauritania', '茅利塔尼亞'],
      MS: ['蒙特塞拉特', 'Montserrat', '蒙哲臘'],
      MT: ['马耳他', 'Malta', '馬爾他'],
      MU: ['毛里求斯', 'Mauritius', '模里西斯'],
      MV: ['马尔代夫', 'Maldives', '馬爾地夫'],
      MW: ['马拉维', 'Malawi', '馬拉威'],
      MX: ['墨西哥', 'Mexico', 'Mexico City'],
      MY: ['马来西亚', 'Malaysia', '馬來西亞', '马来', '馬來', '吉隆坡', 'Kuala Lumpur'],
      MZ: ['莫桑比克', 'Mozambique', '莫三比克'],
      NA: ['纳米比亚', 'Namibia', '納米比亞'],
      NC: ['新喀里多尼亚', 'New Caledonia', '新喀里多尼亞'],
      NE: ['尼日尔', 'Niger', '尼日'],
      NF: ['诺福克岛', 'Norfolk Island', '諾福克島'],
      NG: ['尼日利亚', 'Nigeria', '奈及利亞'],
      NI: ['尼加拉瓜', 'Nicaragua'],
      NL: ['荷兰', 'Netherlands', '荷蘭', '阿姆斯特丹', 'Holland', 'Amsterdam'],
      NO: ['挪威', 'Norway', '奥斯陆', 'Oslo'],
      NP: ['尼泊尔', 'Nepal', '尼泊爾', '加德满都', 'Kathmandu'],
      NR: ['瑙鲁', 'Nauru', '諾魯'],
      NU: ['纽埃', 'Niue', '紐埃島'],
      NZ: ['新西兰', 'New Zealand', '紐西蘭', '新西蘭', '纽西兰', '奥克兰', 'Auckland'],
      OM: ['阿曼', 'Oman'],
      PA: ['巴拿马', 'Panama', '巴拿馬'],
      PE: ['秘鲁', 'Peru', '秘魯', '利马', 'Lima'],
      PF: ['法属波利尼西亚', 'French Polynesia', '法屬玻里尼西亞'],
      PG: ['巴布亚新几内亚', 'Papua New Guinea', '巴布亞紐幾內亞'],
      PH: ['菲律宾', 'Philippines', '菲律賓', '马尼拉', 'Manila'],
      PK: ['巴基斯坦', 'Pakistan', '卡拉奇', 'Karachi'],
      PL: ['波兰', 'Poland', '波蘭', '华沙', 'Warsaw'],
      PM: ['圣皮埃尔和密克隆群岛', 'St. Pierre & Miquelon', '聖皮埃與密克隆群島'],
      PN: ['皮特凯恩群岛', 'Pitcairn Islands', '皮特肯群島'],
      PR: ['波多黎各', 'Puerto Rico', 'San Juan'],
      PS: ['巴勒斯坦领土', 'Palestinian Territories', '巴勒斯坦自治區'],
      PT: ['葡萄牙', 'Portugal', '里斯本', 'Lisbon'],
      PW: ['帕劳', 'Palau', '帛琉'],
      PY: ['巴拉圭', 'Paraguay'],
      QA: ['卡塔尔', 'Qatar', '卡達', '多哈', 'Doha'],
      RE: ['留尼汪', 'Réunion', '留尼旺'],
      RO: ['罗马尼亚', 'Romania', '羅馬尼亞'],
      RS: ['塞尔维亚', 'Serbia', '塞爾維亞'],
      RU: ['俄罗斯', 'Russia', '俄羅斯', '莫斯科', '伯力', '圣彼得堡', '新西伯利亚', 'Moscow'],
      RW: ['卢旺达', 'Rwanda', '盧安達'],
      SA: ['沙特', 'Saudi Arabia', '沙特阿拉伯', '沙烏地阿拉伯', 'Saudi'],
      SB: ['所罗门群岛', 'Solomon Islands', '索羅門群島'],
      SC: ['塞舌尔', 'Seychelles', '塞席爾'],
      SD: ['苏丹', 'Sudan', '蘇丹'],
      SE: ['瑞典', 'Sweden', '斯德哥尔摩', 'Stockholm'],
      SG: ['新加坡', 'Singapore', '狮城', '獅城', '坡县', '沪新', '深新', '广新', '京新', '杭新', '呼新'],
      SH: ['圣赫勒拿', 'St. Helena, Ascension & Tristan da Cunha', '聖赫勒拿島'],
      SI: ['斯洛文尼亚', 'Slovenia', '斯洛維尼亞'],
      SJ: ['斯瓦尔巴和扬马延', 'Svalbard & Jan Mayen', '挪威屬斯瓦巴及尖棉'],
      SK: ['斯洛伐克', 'Slovakia'],
      SL: ['塞拉利昂', 'Sierra Leone', '獅子山'],
      SM: ['圣马力诺', 'San Marino', '聖馬利諾'],
      SN: ['塞内加尔', 'Senegal', '塞內加爾'],
      SO: ['索马里', 'Somalia', '索馬利亞'],
      SR: ['苏里南', 'Suriname', '蘇利南'],
      SS: ['南苏丹', 'South Sudan', '南蘇丹'],
      ST: ['圣多美和普林西比', 'São Tomé & Príncipe', '聖多美普林西比'],
      SV: ['萨尔瓦多', 'El Salvador', '薩爾瓦多'],
      SX: ['荷属圣马丁', 'Sint Maarten', '荷屬聖馬丁'],
      SY: ['叙利亚', 'Syria', '敘利亞'],
      SZ: ['斯威士兰', 'Eswatini', '史瓦帝尼'],
      TC: ['特克斯和凯科斯群岛', 'Turks & Caicos Islands', '土克斯及開科斯群島'],
      TD: ['乍得', 'Chad', '查德'],
      TF: ['法属南部领地', 'French Southern and Antarctic Lands', '法屬南部屬地'],
      TG: ['多哥', 'Togo'],
      TH: ['泰国', 'Thailand', '泰國', '曼谷', 'Bangkok'],
      TJ: ['塔吉克斯坦', 'Tajikistan', '塔吉克'],
      TK: ['托克劳', 'Tokelau', '托克勞群島'],
      TL: ['东帝汶', 'Timor-Leste', '東帝汶'],
      TM: ['土库曼斯坦', 'Turkmenistan', '土庫曼'],
      TN: ['突尼斯', 'Tunisia', '突尼西亞'],
      TO: ['汤加', 'Tonga', '東加'],
      TR: ['土耳其', 'Türkiye', '伊斯坦布尔', 'Turkey', 'Istanbul', 'Turkiye'],
      TT: ['特立尼达和多巴哥', 'Trinidad & Tobago', '千里達及托巴哥'],
      TV: ['图瓦卢', 'Tuvalu', '吐瓦魯'],
      TW: ['台湾', 'Taiwan', '台灣', '台北', '新北', '台中', '高雄', '彰化', 'Taipei', '臺灣', '臺北', '臺中', '新竹', '臺南', '台南',
        '桃园', '桃園', 'Kaohsiung', 'Taichung'],
      TZ: ['坦桑尼亚', 'Tanzania', '坦尚尼亞'],
      UA: ['乌克兰', 'Ukraine', '烏克蘭', '基辅', 'Kyiv', 'Kiev'],
      UG: ['乌干达', 'Uganda', '烏干達'],
      UM: ['美国本土外小岛屿', 'U.S. Outlying Islands', '美國本土外小島嶼'],
      US: ['美国', 'United States', '美國', '美西', '美东', '美中', '洛杉矶', '圣何塞', '硅谷', '西雅图', '纽约', '芝加哥', '达拉斯',
        '凤凰城', '迈阿密', '华盛顿', '旧金山', '波特兰', '阿什本', 'America', 'Los Angeles', 'San Jose', 'Seattle', 'New York',
        'Silicon', 'Dallas', 'Chicago', 'Phoenix', 'Miami', 'San Francisco', 'Ashburn', '亚特兰大', '亞特蘭大', '鳳凰城',
        '洛杉磯', '聖何塞', '矽谷', '西雅圖', '紐約', '達拉斯', '華盛頓', '舊金山', '美東', '深美', '沪美', '广美', '京美', '杭美', '呼美', '俄勒冈',
        '哥伦布', '拉斯维加斯', '圣地亚戈', 'Atlanta', 'Portland', 'Oregon', 'Columbus', 'Las Vegas', 'San Diego',
        'Washington', 'Kansas City', 'Salt Lake City'],
      UY: ['乌拉圭', 'Uruguay', '烏拉圭'],
      UZ: ['乌兹别克斯坦', 'Uzbekistan', '烏茲別克', '塔什干', 'Tashkent'],
      VA: ['梵蒂冈', 'Vatican City', '梵蒂岡'],
      VC: ['圣文森特和格林纳丁斯', 'St. Vincent & Grenadines', '聖文森及格瑞那丁'],
      VE: ['委内瑞拉', 'Venezuela', '委內瑞拉'],
      VG: ['英属维尔京群岛', 'British Virgin Islands', '英屬維京群島'],
      VI: ['美属维尔京群岛', 'U.S. Virgin Islands', '美屬維京群島'],
      VN: ['越南', 'Vietnam', '胡志明', '河内', 'Ho Chi Minh', 'Hanoi'],
      VU: ['瓦努阿图', 'Vanuatu', '萬那杜'],
      WF: ['瓦利斯和富图纳', 'Wallis & Futuna', '瓦利斯群島和富圖那群島'],
      WS: ['萨摩亚', 'Samoa', '薩摩亞'],
      YE: ['也门', 'Yemen', '葉門'],
      YT: ['马约特', 'Mayotte', '馬約特島'],
      ZA: ['南非', 'South Africa', '约翰内斯堡', 'Johannesburg', 'Cape Town', '开普敦'],
      ZM: ['赞比亚', 'Zambia', '尚比亞'],
      ZW: ['津巴布韦', 'Zimbabwe', '辛巴威'],
    };
  }
}
