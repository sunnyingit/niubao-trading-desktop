/* 明天计划一屏快览：读 nb-ops-review，只展示不写回。 */
(function () {
  var WEEK = '日一二三四五六';
  var SCRIPTS = [
    { id: '高开低走（一致转分歧/兑现）', shortTitle: '高开低走', rhythm: '早盘冲高先兑现利润，管住手不追高', tone: 'd' },
    { id: '低开高走（分歧转一致/修复）', shortTitle: '低开高走', rhythm: '水下承接有力时低吸核心，博弈日内反包', tone: 'u' },
    { id: '高开高走（主升加速）', shortTitle: '高开高走', rhythm: '竞价超预期直接去弱留强，锚定前排', tone: 'u' },
    { id: '低开低走（退潮冰点）', shortTitle: '低开低走', rhythm: '严控总仓位，仅保留防御底仓或空仓观望', tone: 'd' },
  ];
  var RULES = [
    '禁止盘中临时起意买入计划外的股票',
    '触及硬止损价无条件出局，严禁亏损补仓',
    '短线接力标的竞价高开超 6% 不盲目追高',
    '单笔交易最大账户回撤严格控制在 2% 以内',
  ];
  var CSS = [
    '#pgModal{position:fixed;inset:0;z-index:120;display:none;align-items:stretch;justify-content:stretch;padding:18px 22px;background:#14171f55}',
    '#pgModal.open{display:flex}',
    '#pgTapeLayer{position:fixed;inset:0;z-index:130;display:none;background:#14171f66}',
    '#pgTapeLayer.on{display:block}',
    '#pgTapeLayer iframe{display:block;width:100%;height:100%;border:0;background:transparent}',
    '#pgModal .pg-box{position:relative;width:100%;height:100%;display:flex;flex-direction:column;padding:20px 22px 16px;background:#111318;color:#f3f4f6;border-radius:18px;box-shadow:0 24px 64px #0008;box-sizing:border-box;overflow:hidden;font-family:Inter,"PingFang SC","Microsoft YaHei",sans-serif}',
    '#pgModal .up{color:#ff6b6b}#pgModal .dn{color:#3ecf8e}',
    '#pgModal .pg-top{flex:none;display:flex;align-items:center;gap:10px;margin:0 0 12px}',
    '#pgModal .pg-ico{width:30px;height:30px;border-radius:9px;background:#2a1f1f;border:1px solid #3a2a2a;color:#ff8a80;display:grid;place-items:center;flex:none}',
    '#pgModal .pg-ico svg{width:16px;height:16px}',
    '#pgModal .pg-ttl{min-width:0}',
    '#pgModal .pg-ttl h3{margin:0;font-size:17px;font-weight:700;color:#fff;line-height:1.2}',
    '#pgModal .pg-ttl span{display:block;margin-top:2px;font-size:12px;color:#9aa3ad}',
    '#pgModal .pg-tabs{display:flex;gap:8px;margin-left:8px}',
    '#pgModal .pg-tab{height:28px;padding:0 12px;border:1px solid #2e333c;border-radius:999px;background:#1c1f26;color:#c5cad1;font-size:12px;font-weight:600;cursor:pointer}',
    '#pgModal .pg-tab:hover{background:#252a33;border-color:#3a404a}',
    '#pgModal .pg-tab.on{color:#8bb4ff;background:#1a2740;border-color:#2d4a7a}',
    '#pgModal .pg-top a{margin-left:auto;height:28px;padding:0 12px;border:1px solid #2d4a7a;border-radius:999px;background:#1a2740;color:#8bb4ff;font-size:12px;font-weight:600;text-decoration:none;display:inline-flex;align-items:center}',
    '#pgModal .pg-x{width:30px;height:30px;margin:0;padding:0;border:0;border-radius:8px;background:transparent;color:#8a919b;display:grid;place-items:center;cursor:pointer}',
    '#pgModal .pg-x:hover{background:#252a33;color:#fff}',
    '#pgModal .pg-set{flex:none;margin:0 0 12px;padding:0;background:transparent;border:0;box-shadow:none}',
    '#pgModal .pg-strip{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));background:#1c1f26;border:1px solid #2e333c;border-radius:12px;overflow:hidden}',
    '#pgModal .pg-strip .cell{padding:10px 14px;min-width:0}',
    '#pgModal .pg-strip .cell+.cell{border-left:1px solid #2e333c}',
    '#pgModal .pg-strip .cl{display:block;font-size:11.5px;font-weight:500;color:#9aa3ad;margin-bottom:5px}',
    '#pgModal .pg-strip .cv{display:block;font-size:16px;font-weight:700;line-height:1.3;letter-spacing:-.02em;color:#fff}',
    '#pgModal .pg-strip .cv.mut{font-size:13px;font-weight:500;color:#c5cad1;line-height:1.45}',
    '#pgModal .pg-strip .cv.tone-u,#pgModal .pg-strip .cv.up{color:#ff6b6b}',
    '#pgModal .pg-strip .cv.tone-d,#pgModal .pg-strip .cv.dn{color:#3ecf8e}',
    '#pgModal .pg-chips{display:flex;flex-wrap:wrap;gap:6px}',
    '#pgModal .pg-chip{height:22px;padding:0 8px;border-radius:999px;background:#1a2740;color:#8bb4ff;font-size:12px;font-weight:650;display:inline-flex;align-items:center}',
    '#pgModal .pg-ops{flex:1 1 auto;min-width:0;min-height:0;overflow:auto;padding-right:2px}',
    '#pgModal .pg-ops h4{margin:0 0 10px;font-size:11px;font-weight:700;letter-spacing:.08em;color:#9aa3ad}',
    '#pgModal .pg-cards{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;align-items:stretch}',
    '#pgModal .pg-empty{margin:28px 0;font-size:13px;color:#6b7280;text-align:center}',
    '#pgModal .sc{display:flex;flex-direction:column;min-width:0;overflow:visible;padding:18px 18px 16px;background:#1c1f26;border:1px solid #2e333c;border-radius:18px;box-shadow:none;box-sizing:border-box}',
    '#pgModal .sc-hd{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:12px}',
    '#pgModal .sc-name{min-width:0;flex:1;display:flex;align-items:center;gap:8px;flex-wrap:wrap}',
    '#pgModal .sc-name b{font-size:20px;font-weight:700;color:#fff}',
    '#pgModal .sc-code{height:22px;padding:0 8px;border-radius:6px;background:#252a33;color:#9aa3ad;font-size:12px;font-weight:600;font-variant-numeric:tabular-nums;display:inline-flex;align-items:center}',
    '#pgModal .sc-st{height:22px;padding:0 8px;border-radius:999px;font-size:12px;font-weight:650;display:inline-flex;align-items:center}',
    '#pgModal .sc-st.hold{background:#3a2e12;color:#e8b84a}',
    '#pgModal .sc-st.watch{background:#252a33;color:#9aa3ad}',
    '#pgModal .sc-st.cut{background:#3a1f1f;color:#ff8a80}',
    '#pgModal .sc-go{height:22px;padding:0 8px;border:1px solid #2e333c;border-radius:999px;background:#1c1f26;color:#8bb4ff;font-size:12px;font-weight:650;cursor:pointer}',
    '#pgModal .sc-go:hover{background:#1a2740;border-color:#2d4a7a}',
    '#pgModal .sc-px{flex:none;text-align:right;font-size:12px;color:#9aa3ad;font-variant-numeric:tabular-nums}',
    '#pgModal .sc-px b{font-size:22px;font-weight:700;color:#fff;margin:0 6px}',
    '#pgModal .sc-px .chg{font-weight:700;font-size:13px}',
    '#pgModal .sc-px .chg.up{color:#1f8a4c}',
    '#pgModal .sc-px .chg.dn{color:#e24b3a}',
    '#pgModal .sc-met{display:flex;flex-wrap:wrap;align-items:center;gap:8px 22px;margin:0 0 14px;padding:10px 14px;border:1px solid #2e333c;border-radius:10px;background:transparent;font-size:12px;color:#9aa3ad}',
    '#pgModal .sc-met b{font-weight:700;color:#fff;margin-left:4px;font-variant-numeric:tabular-nums}',
    '#pgModal .sc-plans{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:12px;margin-bottom:12px;min-width:0;align-items:stretch}',
    '#pgModal .pg-pl{display:flex;flex-direction:column;align-items:stretch;gap:8px;height:auto;min-width:0;min-height:160px;padding:12px;border:1px solid #2e333c;border-radius:14px;background:transparent;white-space:normal;font-weight:400}',
    '#pgModal .pg-pl.buy{background:transparent}',
    '#pgModal .pg-pl.sell{background:transparent}',
    '#pgModal .pg-plh{display:flex;align-items:center;gap:8px;margin:0 0 4px;font-size:14px;font-weight:700}',
    '#pgModal .pg-pl.buy .pg-plh{color:#e24b3a}',
    '#pgModal .pg-pl.sell .pg-plh{color:#1f8a4c}',
    '#pgModal .pg-plh i{width:24px;height:24px;border-radius:8px;color:#fff;font-size:12px;font-style:normal;font-weight:700;display:grid;place-items:center;flex:none}',
    '#pgModal .pg-pl.buy .pg-plh i{background:#e24b3a}',
    '#pgModal .pg-pl.sell .pg-plh i{background:#1f8a4c}',
    '#pgModal .pg-pi{display:block;padding:12px;border:1px solid #2e333c;border-radius:12px;background:transparent;min-width:0}',
    '#pgModal .pg-tg{height:20px;padding:0 7px;border-radius:6px;font-size:11px;font-weight:700;display:inline-flex;align-items:center}',
    '#pgModal .pg-pl.buy .pg-tg{background:transparent;color:#e24b3a}',
    '#pgModal .pg-pl.sell .pg-tg{background:transparent;color:#1f8a4c}',
    '#pgModal .pg-pvrow{display:flex;align-items:baseline;justify-content:space-between;gap:8px;margin-top:6px}',
    '#pgModal .pg-ps{height:22px;padding:0 8px;border-radius:999px;background:#252a33;color:#9aa3ad;font-size:12px;font-weight:650;display:inline-flex;align-items:center;flex:none}',
    '#pgModal .pg-pv{font-size:22px;font-weight:700;line-height:1.15;font-variant-numeric:tabular-nums;letter-spacing:-.03em}',
    '#pgModal .pg-pl.buy .pg-pv{color:#e24b3a}',
    '#pgModal .pg-pl.sell .pg-pv{color:#1f8a4c}',
    '#pgModal .pg-pi p{display:block;margin:6px 0 0;font-size:12px;line-height:1.45;color:#9aa3ad;overflow-wrap:anywhere;word-break:break-word;white-space:normal}',
    '#pgModal .pg-none{margin:auto 0;font-size:12px;color:#6b7280;text-align:center}',
    '#pgModal .sc-bot{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;min-width:0}',
    '#pgModal .pg-mini{display:flex;flex-direction:column;align-items:stretch;height:auto;min-width:0;padding:12px 14px;border-radius:12px;border:1px solid #2e333c;background:transparent;color:inherit;white-space:normal;cursor:default;font:inherit}',
    '#pgModal .pg-mini.w{background:transparent}',
    '#pgModal .pg-mini.sl{background:transparent}',
    '#pgModal .pg-mini.tp{background:transparent}',
    '#pgModal .pg-mini h5{display:flex;align-items:center;gap:6px;margin:0 0 8px;font-size:13px;font-weight:700}',
    '#pgModal .pg-mini.w h5{color:#c48a16}',
    '#pgModal .pg-mini.sl h5{color:#e24b3a}',
    '#pgModal .pg-mini.tp h5{color:#1f8a4c}',
    '#pgModal .pg-mini h5 svg{width:14px;height:14px;flex:none}',
    '#pgModal .pg-kv{display:flex;justify-content:space-between;gap:8px;padding:0;border:0;font-size:12px;line-height:1.85;color:#9aa3ad;min-width:0}',
    '#pgModal .pg-kv span{min-width:0;flex:none;color:#9aa3ad}',
    '#pgModal .pg-kv b{font-weight:700;color:#fff;font-variant-numeric:tabular-nums;min-width:0;text-align:right;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '#pgModal .pg-mini.sl .pg-kv b.neg{color:#e24b3a}',
    '#pgModal .pg-mini.tp .pg-kv b.pos{color:#1f8a4c}',
    '#pgModal .pg-mini .pg-none{margin:8px 0 0}',
    '#pgModal .pg-pop{display:none;position:absolute;top:64px;right:22px;width:min(420px,calc(100% - 44px));max-height:calc(100% - 86px);overflow:auto;padding:16px 18px 14px;background:#1c1f26;border:1px solid #2e333c;border-radius:14px;box-shadow:0 18px 48px #0008;z-index:3;color:#f3f4f6}',
    '#pgModal .pg-pop.on{display:block}',
    '#pgModal .pg-pop .phd{display:flex;align-items:center;gap:8px;margin-bottom:12px}',
    '#pgModal .pg-pop h4{margin:0;font-size:14px;font-weight:700;color:#fff}',
    '#pgModal .pg-pop .n{margin-left:auto;font-size:12px;color:#9aa3ad}',
    '#pgModal .pg-ev{display:flex;gap:12px;padding:10px 0;border-top:1px solid #2e333c}',
    '#pgModal .pg-ev:first-child{border-top:0;padding-top:0}',
    '#pgModal .pg-ev .when{flex:none;width:44px;font-size:12px;font-weight:650;color:#9aa3ad;font-variant-numeric:tabular-nums;padding-top:2px}',
    '#pgModal .pg-ev b{display:block;font-size:13.5px;font-weight:650;line-height:1.4;color:#fff}',
    '#pgModal .pg-ev small{display:block;margin-top:3px;font-size:12px;color:#9aa3ad}',
    '#pgModal .pg-tag{display:inline-flex;align-items:center;height:18px;margin-top:6px;padding:0 7px;border-radius:999px;font-size:11px;font-weight:650;background:#1a2740;color:#8bb4ff}',
    '#pgModal .pg-tag.w{background:#3a2e12;color:#e8b84a}',
    '#pgModal .pg-rule{display:flex;gap:10px;align-items:flex-start;padding:10px 12px;margin-bottom:8px;border:1px solid #2e333c;border-radius:10px;font-size:13px;line-height:1.5;color:#9aa3ad;background:#16181d}',
    '#pgModal .pg-rule.on{color:#fff;background:#1a2740;border-color:#2d4a7a}',
    '#pgModal .pg-rule i{flex:none;width:18px;height:18px;margin-top:1px;border-radius:50%;border:1.5px solid #3a404a;background:#1c1f26;display:grid;place-items:center}',
    '#pgModal .pg-rule.on i{background:#3268c8;border-color:#3268c8;color:#fff}',
    '#pgModal .pg-rule i::after{content:"";width:8px;height:5px;border-left:1.6px solid currentColor;border-bottom:1.6px solid currentColor;transform:rotate(-45deg) translate(0,-1px);opacity:0}',
    '#pgModal .pg-rule.on i::after{opacity:1;color:#fff}',
    '@media(max-width:1100px){#pgModal .pg-strip{grid-template-columns:1fr 1fr}#pgModal .pg-cards{grid-template-columns:1fr}}',
    '@media(max-width:720px){#pgModal{padding:10px}#pgModal .pg-strip{grid-template-columns:1fr}#pgModal .sc-plans,#pgModal .sc-bot{grid-template-columns:1fr}}',
  ].join('');

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }
  function isoToday() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function loadAll() {
    var all = {};
    try { all = JSON.parse(localStorage.getItem('nb-ops-review') || '{}') || {}; } catch (e) { all = {}; }
    return all && typeof all === 'object' ? all : {};
  }
  function started(rec) {
    return !!(rec && typeof rec === 'object' && (rec.savedAt || rec.started || rec.mkt || rec.plan || rec.sec || rec.stk));
  }
  function pickDay(all) {
    var day = '';
    try { day = localStorage.getItem('nb-ops-review-day') || ''; } catch (e) {}
    if (day && started(all[day])) return day;
    var today = isoToday();
    if (started(all[today])) return today;
    var prior = Object.keys(all).filter(function (d) {
      return /^\d{4}-\d{2}-\d{2}$/.test(d) && d < today && started(all[d]);
    }).sort();
    if (prior.length) return prior[prior.length - 1];
    return day || today;
  }
  function dayLabel(iso) {
    if (!iso) return '';
    var d = new Date(iso + 'T12:00:00');
    var md = String(iso).slice(5);
    if (isNaN(d.getTime())) return md;
    return md + ' 周' + WEEK[d.getDay()];
  }
  function scriptOf(id) {
    var i;
    for (i = 0; i < SCRIPTS.length; i++) if (SCRIPTS[i].id === id) return SCRIPTS[i];
    return null;
  }
  function secLabel(item) {
    var sec = String((item && item.sectorName) || '').trim();
    if (sec) return sec;
    var stocks = String((item && item.relatedStocks) || '').split(/[、,，]/).map(function (s) { return s.trim(); }).filter(Boolean);
    return stocks[0] || '';
  }
  function watchList(sec) {
    var fromHold = ((sec && sec.holdingSectorFacts) || [])
      .filter(function (h) { return h && (h.pattern || h.signal || h.planNote); })
      .map(secLabel)
      .filter(Boolean);
    if (fromHold.length) return fromHold;
    return ((sec && sec.focusSectors) || []).filter(function (f) { return f && f.name; }).map(function (f) { return f.name; });
  }
  function num(v) {
    var n = parseFloat(String(v == null ? '' : v).replace(/[^\d.\-]/g, ''));
    return isNaN(n) ? null : n;
  }
  function firstNum(text) {
    var m = String(text || '').match(/(\d+(?:\.\d+)?)/);
    return m ? parseFloat(m[1]) : null;
  }
  function fmtPx(v) {
    if (v == null || v === '' || isNaN(Number(v))) return '';
    var n = Number(v);
    return n >= 100 ? n.toFixed(1) : n.toFixed(2);
  }
  function fmtPct(v, sign) {
    if (v == null || isNaN(v)) return '';
    return (sign && v > 0 ? '+' : '') + v.toFixed(1) + '%';
  }
  function posText(v) {
    if (v == null || v === '') return '';
    var s = String(v).trim();
    if (!s) return '';
    if (/清仓|维持|观望/.test(s)) return s;
    return s.indexOf('%') >= 0 ? s : s + '%';
  }
  function isBuyDir(d) { return /买入|打板|低吸|加仓/.test(d || ''); }
  function isSellDir(d) { return /止盈|清仓/.test(d || ''); }
  function usefulOrder(o) {
    if (!o) return false;
    return !!(String(o.condition || '').trim() || String(o.price || '').trim());
  }
  function buyTag(o) {
    var d = String((o && o.direction) || '') + String((o && o.condition) || '');
    if (/低吸/.test(d)) return '低吸';
    if (/加仓|补仓/.test(d)) return '补仓';
    if (/打板/.test(d)) return '打板';
    return '买入';
  }
  function sellTag(o) {
    var d = String((o && o.direction) || '');
    if (/清仓/.test(d)) return '清仓';
    if (/止盈/.test(d)) return '高抛';
    return d || '卖出';
  }
  function posLabel(dir, pos) {
    if (/清仓/.test(dir || '')) return '全部';
    var s = posText(pos);
    if (!s) return '';
    if (/清仓|全部|维持|观望|仓/.test(s)) return s;
    return s.indexOf('%') >= 0 ? s.replace('%', '') + '%仓' : s + '仓';
  }
  function toItem(o, tag, fallbackPos) {
    var px = num(o.price);
    return {
      tag: tag,
      price: px,
      pos: posLabel(o.direction, o.position || fallbackPos),
      note: String(o.condition || '').trim(),
    };
  }
  function buildCard(meta, orders) {
    orders = (orders || []).filter(usefulOrder);
    var buys = orders.filter(function (o) { return isBuyDir(o.direction); }).map(function (o) { return toItem(o, buyTag(o), meta.pos); });
    var sells = orders.filter(function (o) { return isSellDir(o.direction); }).map(function (o) { return toItem(o, sellTag(o), meta.pos); });
    var slOrder = orders.filter(function (o) { return /止损/.test(o.direction || ''); })[0];
    var tpOrder = orders.filter(function (o) { return /止盈/.test(o.direction || ''); })[0];
    var curr = meta.curr;
    var tp = meta.tp != null ? meta.tp : (tpOrder && num(tpOrder.price));
    var stop = meta.sl != null ? meta.sl : (slOrder && num(slOrder.price));
    var status = String(meta.status || '观察');
    if (status === '持仓') status = '持仓中';
    var kind = /观察/.test(status) ? 'watch' : (/减仓/.test(status) ? 'cut' : 'hold');
    return {
      name: meta.name || '未写标的',
      ts: meta.ts || '',
      code: meta.code || '',
      status: status,
      kind: kind,
      curr: curr,
      pnl: (kind === 'watch' ? null : meta.pnl),
      pos: posText(meta.pos),
      cost: meta.cost,
      days: meta.days,
      value: meta.value,
      watch: meta.watchRows || [],
      buys: buys,
      sells: sells,
      sl: {
        price: stop,
        pct: (stop && curr > 0) ? ((stop - curr) / curr) * 100 : null,
        strat: meta.slTxt || (slOrder && slOrder.condition) || '',
      },
      tp: {
        price: tp,
        pct: (tp && curr > 0) ? ((tp - curr) / curr) * 100 : null,
        strat: meta.tpTxt || (tpOrder && tpOrder.condition) || '',
      },
    };
  }
  function watchRows(stk) {
    var rows = [];
    rows.push({ k: '成交量', v: stk.turnoverText || stk.posture || '—' });
    rows.push({ k: '主力资金', v: stk.flowFact || stk.flowNote || '—' });
    rows.push({ k: '板块排名', v: stk.sectorFact || stk.sectorNote || '—' });
    return rows;
  }
  function holdRowOf(stk) {
    try {
      var rows = (window.S && S.summary && S.summary.rows) || [];
      var i, r;
      for (i = 0; i < rows.length; i++) {
        r = rows[i];
        if ((stk.ts && r.ts_code === stk.ts) || (stk.code && String(r.ts_code || '').split('.')[0] === String(stk.code)) || (stk.name && r.name === stk.name)) return r;
      }
    } catch (e) {}
    return null;
  }
  function cardFromStock(stk) {
    var orders = (stk.planOrders && stk.planOrders.length) ? stk.planOrders.slice() : [];
    if (!orders.length && (stk.planAction || stk.buyTrigger || stk.plannedPos)) {
      orders.push({ direction: stk.planAction || '买入', condition: stk.buyTrigger || '', price: '', position: stk.plannedPos });
    }
    var hold = holdRowOf(stk);
    var curr = num(stk.currentPrice);
    if (curr == null && hold) curr = num(hold.price);
    var cost = num(stk.costPrice);
    if (cost == null && hold) cost = num(hold.avg);
    var qty = hold && num(hold.qty);
    var days = hold && (hold.days != null ? hold.days : null);
    var value = (qty != null && curr != null) ? qty * curr : null;
    var pnl = (cost > 0 && curr > 0) ? ((curr - cost) / cost) * 100 : (hold && hold.pnl_pct != null ? Number(hold.pnl_pct) : null);
    var tpRaw = stk.firstTakeProfit || '';
    var tp = firstNum(tpRaw);
    var extra = String(tpRaw).replace(String(tp || ''), '').replace(/^[\s,，]+/, '');
    return buildCard({
      name: stk.name || stk.code || '未写标的',
      ts: stk.ts || (hold && hold.ts_code) || '',
      code: stk.code || String(stk.ts || (hold && hold.ts_code) || '').split('.')[0] || '',
      status: stk.status || '观察',
      curr: curr,
      cost: cost,
      days: days,
      value: value,
      pnl: pnl,
      pos: stk.plannedPos || (hold && hold.cap_weight != null ? (hold.cap_weight * 100).toFixed(0) : ''),
      tp: tp,
      sl: num(stk.stopLossPrice),
      tpTxt: extra,
      slTxt: stk.clearout || '',
      watchRows: watchRows(stk),
    }, orders);
  }
  function cardsFromActions(acts) {
    var groups = [];
    var map = {};
    acts.forEach(function (a) {
      if (!a || !(a.stock || a.condition || a.price || a.direction)) return;
      var key = String(a.stock || '').trim() || ('#' + (a.id || groups.length));
      if (!map[key]) { map[key] = { name: a.stock || '未写标的', orders: [] }; groups.push(map[key]); }
      map[key].orders.push(a);
    });
    return groups.map(function (g) {
      var first = g.orders[0] || {};
      return buildCard({
        name: g.name,
        ts: first.ts || first.ts_code || '',
        code: first.code || '',
        status: g.orders.some(function (o) { return isSellDir(o.direction) || /止损/.test(o.direction || ''); }) ? '持仓' : '观察',
        curr: num(first.price),
        pnl: null,
        pos: first.position,
        watchRows: [],
      }, g.orders);
    });
  }
  function collect() {
    var all = loadAll();
    var day = pickDay(all);
    var rec = all[day] && typeof all[day] === 'object' ? all[day] : {};
    var mkt = rec.mkt && typeof rec.mkt === 'object' ? rec.mkt : {};
    var plan = rec.plan && typeof rec.plan === 'object' ? rec.plan : {};
    var sec = rec.sec && typeof rec.sec === 'object' ? rec.sec : {};
    var stk = rec.stk && typeof rec.stk === 'object' ? rec.stk : {};
    var q = scriptOf(mkt.tomorrowTrend);
    var stocks = Array.isArray(stk.stocks) ? stk.stocks.filter(function (s) { return s && String(s.name || s.code || '').trim(); }) : [];
    var cards = stocks.map(cardFromStock);
    if (!cards.length) cards = cardsFromActions(Array.isArray(plan.planActions) ? plan.planActions : []);
    return {
      day: day,
      label: dayLabel(day),
      script: q,
      trend: mkt.tomorrowTrend || '',
      pos: mkt.positionLimit,
      watch: watchList(sec),
      events: Array.isArray(plan.futureEvents) ? plan.futureEvents : [],
      rulesOn: Array.isArray(plan.checkedRules) ? plan.checkedRules : [],
      auction: String(plan.planAuctionNote || rec.planAuction || '').trim(),
      afternoon: String(plan.planAfternoonNote || rec.planLate || '').trim(),
      cards: cards,
    };
  }
  function paneSet(d) {
    var has = !!(d.script || (d.pos != null && d.pos !== '') || d.watch.length);
    if (!has) return '<p class="pg-empty">还没写明日剧本</p>';
    var pos = d.pos == null || d.pos === '' ? '—' : d.pos + '%';
    var posCls = Number(d.pos) >= 60 ? ' up' : (Number(d.pos) <= 20 ? ' dn' : '');
    var tone = d.script && d.script.tone ? ' tone-' + d.script.tone : '';
    var watch = d.watch.length
      ? '<span class="pg-chips">' + d.watch.map(function (n) { return '<span class="pg-chip">' + esc(n) + '</span>'; }).join('') + '</span>'
      : '<span class="cv mut">未写</span>';
    return '<div class="pg-strip">' +
      '<div class="cell"><span class="cl">明日剧本</span><span class="cv' + tone + '">' + esc((d.script && d.script.shortTitle) || d.trend || '未写') + '</span></div>' +
      '<div class="cell"><span class="cl">开盘节奏</span><span class="cv mut">' + esc((d.script && d.script.rhythm) || '未写') + '</span></div>' +
      '<div class="cell"><span class="cl">总仓位上限</span><span class="cv' + posCls + '">' + esc(pos) + '</span></div>' +
      '<div class="cell"><span class="cl">重点盯盘</span>' + watch + '</div></div>';
  }
  function paneEvents(d) {
    if (!d.events.length) return '<p class="pg-empty">还没有事件节点</p>';
    return d.events.map(function (ev) {
      var cash = ev.attr && String(ev.attr).indexOf('落地兑现') === 0;
      var date = String(ev.date || '').slice(5);
      var tag = ev.attr ? '<span class="pg-tag' + (cash ? ' w' : '') + '">' + esc(cash ? '落地兑现' : '预期发酵') + '</span>' : '';
      return '<div class="pg-ev"><div class="when">' + esc(date || '—') + '</div><div><b>' + esc(ev.title || '未写内容') + '</b>' +
        (ev.target ? '<small>' + esc(ev.target) + '</small>' : '') + tag + '</div></div>';
    }).join('');
  }
  function paneRules(d) {
    var on = {};
    d.rulesOn.forEach(function (i) { on[Number(i)] = 1; });
    return RULES.map(function (rule, i) {
      return '<div class="pg-rule' + (on[i] ? ' on' : '') + '"><i></i><span>' + esc(rule) + '</span></div>';
    }).join('') + (d.rulesOn.length ? '' : '<p class="pg-empty">还没勾纪律</p>');
  }
  function planItem(it) {
    return '<div class="pg-pi"><span class="pg-tg">' + esc(it.tag) + '</span>' +
      '<div class="pg-pvrow"><span class="pg-pv">' + (it.price != null ? fmtPx(it.price) : '—') + '</span>' +
      (it.pos ? '<span class="pg-ps">' + esc(it.pos) + '</span>' : '') + '</div>' +
      (it.note ? '<p>' + esc(it.note) + '</p>' : '') + '</div>';
  }
  function planCol(kind, title, badge, items) {
    var body = items.length ? items.map(planItem).join('') : '<p class="pg-none">暂无' + title + '</p>';
    return '<div class="pg-pl ' + kind + '"><div class="pg-plh"><i>' + badge + '</i>' + title + '</div>' + body + '</div>';
  }
  function kv(k, v, cls) {
    return '<div class="pg-kv"><span>' + esc(k) + '</span><b' + (cls ? ' class="' + cls + '"' : '') + '>' + (v || '—') + '</b></div>';
  }
  function fmtAmt(n) {
    if (n == null || isNaN(n)) return '—';
    return Math.round(n).toLocaleString('en-US');
  }
  function stockCard(c) {
    var chg = c.pnl == null ? '' : (' <span class="chg ' + (c.pnl >= 0 ? 'up' : 'dn') + '">' + (c.pnl >= 0 ? '▲ ' : '▼ ') + fmtPct(c.pnl, true) + '</span>');
    var right = c.curr != null ? ('现价 <b>' + fmtPx(c.curr) + '</b>' + chg) : '';
    var mets = '<div class="sc-met">' +
      '<span>仓位 <b>' + esc(c.pos || '—') + '</b></span>' +
      '<span>成本价 <b>' + (c.cost != null ? fmtPx(c.cost) : '—') + '</b></span>' +
      '<span>持仓天数 <b>' + (c.days != null ? (c.days + '天') : '—') + '</b></span>' +
      '<span>市值 <b>' + fmtAmt(c.value) + '</b></span></div>';
    var watch = (c.watch || []).map(function (r) { return kv(r.k, esc(r.v)); }).join('');
    var sl = c.sl || {};
    var tp = c.tp || {};
    var slBody = kv('止损价', sl.price != null ? fmtPx(sl.price) : '—') +
      kv('幅度', sl.pct != null ? fmtPct(sl.pct, true) : '—', sl.pct != null && sl.pct < 0 ? 'neg' : '') +
      kv('策略', esc(sl.strat || '触发即离场'));
    var tpBody = kv('目标价', tp.price != null ? fmtPx(tp.price) : '—') +
      kv('幅度', tp.pct != null ? fmtPct(tp.pct, true) : '—', tp.pct != null && tp.pct > 0 ? 'pos' : '') +
      kv('策略', esc(tp.strat || '分批减仓'));
    var icoEye = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
    var icoSl = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="7" fill="currentColor"/></svg>';
    var icoTp = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/></svg>';
    var detailCode = c.ts || c.code || '';
    var detailBtn = detailCode
      ? '<button type="button" class="sc-go" data-pg-detail="' + esc(detailCode) + '" data-pg-name="' + esc(c.name) + '">详情</button>'
      : '';
    return '<article class="sc"><div class="sc-hd"><div class="sc-name"><b>' + esc(c.name) + '</b>' +
      (c.code ? '<span class="sc-code">' + esc(c.code) + '</span>' : '') +
      '<span class="sc-st ' + c.kind + '">' + esc(c.status) + '</span>' + detailBtn + '</div>' +
      '<div class="sc-px">' + right + '</div></div>' + mets +
      '<div class="sc-plans">' + planCol('buy', '买入计划', '买', c.buys || []) + planCol('sell', '卖出计划', '卖', c.sells || []) + '</div>' +
      '<div class="sc-bot"><div class="pg-mini w"><h5>' + icoEye + '观察指标</h5>' + watch + '</div>' +
      '<div class="pg-mini sl"><h5>' + icoSl + '止损</h5>' + slBody + '</div>' +
      '<div class="pg-mini tp"><h5>' + icoTp + '止盈</h5>' + tpBody + '</div></div></article>';
  }
  function paneOps(d) {
    if (!d.cards.length) return '<p class="pg-empty">还没有个股操作，先在复盘室写预案</p>';
    return '<div class="pg-cards">' + d.cards.map(stockCard).join('') + '</div>';
  }
  function paint(box) {
    var d = collect();
    box.querySelector('[data-pg-day]').textContent = d.label || '';
    box.querySelector('[data-pg="set"]').innerHTML = paneSet(d);
    box.querySelector('[data-pg="ops"]').innerHTML = paneOps(d);
    box._pg = d;
    showPop(box, '');
  }
  function showPop(box, which) {
    var pop = box.querySelector('[data-pg-pop]');
    var d = box._pg || collect();
    box.querySelectorAll('.pg-tab').forEach(function (btn) {
      btn.classList.toggle('on', btn.getAttribute('data-pg-tab') === which);
    });
    if (!which) {
      pop.classList.remove('on');
      pop.innerHTML = '';
      return;
    }
    var title = which === 'event' ? '事件' : '纪律';
    var body = which === 'event' ? paneEvents(d) : paneRules(d);
    var n = which === 'event' ? (d.events.length + ' 条') : ((d.rulesOn.length || 0) + '/' + RULES.length);
    pop.innerHTML = '<div class="phd"><h4>' + title + '</h4><span class="n">' + n + '</span>' +
      '<button type="button" class="pg-x" data-pg-popx aria-label="关闭"><svg viewBox="0 0 24 24" width="14" height="14"><path fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" d="M7 7l10 10M17 7L7 17"/></svg></button></div>' + body;
    pop.classList.add('on');
    pop.setAttribute('data-open', which);
  }
  function toTs(code) {
    var c = String(code || '').trim().toUpperCase();
    if (!c) return '';
    var hk = c.match(/^(\d{1,5})\.HK$/);
    if (hk) return hk[1].padStart(5, '0') + '.HK';
    if (/\.(SH|SZ|BJ)$/.test(c)) return c;
    var n = c.replace(/\D/g, '');
    if (n.length === 5) return n.padStart(5, '0') + '.HK';
    if (n.length !== 6) return c;
    if (n.charAt(0) === '6' || n.slice(0, 2) === '9') return n + '.SH';
    if (n.charAt(0) === '8' || n.charAt(0) === '4') return n + '.BJ';
    return n + '.SZ';
  }
  function apiBase() {
    return ((document.querySelector('meta[name="stock-api-base"]') || {}).content || 'http://127.0.0.1:8090').replace(/\/$/, '');
  }
  function tapeLayer() {
    var el = document.getElementById('pgTapeLayer');
    if (el) return el;
    el = document.createElement('div');
    el.id = 'pgTapeLayer';
    el.innerHTML = '<iframe id="pgTapeFrame" title="个股详情"></iframe>';
    document.body.appendChild(el);
    return el;
  }
  function tellTape(code, name) {
    var frame = document.getElementById('pgTapeFrame');
    if (!frame || !frame.contentWindow) return;
    frame.contentWindow.postMessage({ type: 'cockpit', action: 'tape', code: code, name: name || code }, apiBase());
  }
  function closeTape() {
    var el = document.getElementById('pgTapeLayer');
    if (el) {
      el.classList.remove('on');
      el._pending = null;
    }
  }
  function openStockDetail(code, name) {
    var ts = toTs(code);
    if (!ts) return;
    var el = tapeLayer();
    var frame = document.getElementById('pgTapeFrame');
    el._pending = { code: ts, name: name || ts };
    el.classList.add('on');
    if (frame.dataset.ready === '1') {
      tellTape(ts, name || ts);
      return;
    }
    if (!frame.getAttribute('src')) frame.src = apiBase() + '/market?embed=tape';
  }
  function ensure() {
    var st = document.getElementById('pgGlanceCss');
    if (!st) {
      st = document.createElement('style');
      st.id = 'pgGlanceCss';
      document.head.appendChild(st);
    }
    st.textContent = CSS;
    var el = document.getElementById('pgModal');
    if (el) return el;
    el = document.createElement('div');
    el.id = 'pgModal';
    el.innerHTML = '<div class="pg-box" role="dialog" aria-label="明天计划">' +
      '<div class="pg-top"><span class="pg-ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 12l2 2 4-5"/><circle cx="12" cy="12" r="9"/></svg></span>' +
      '<div class="pg-ttl"><h3>明天计划</h3><span data-pg-day></span></div>' +
      '<div class="pg-tabs"><button type="button" class="pg-tab" data-pg-tab="event">事件</button>' +
      '<button type="button" class="pg-tab" data-pg-tab="rule">纪律</button></div>' +
      '<a href="/holdings.html?tab=morrow">去编辑</a>' +
      '<button type="button" class="pg-x" data-pg-x aria-label="关闭"><svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" d="M7 7l10 10M17 7L7 17"/></svg></button></div>' +
      '<section class="pg-set"><div data-pg="set"></div></section>' +
      '<section class="pg-ops"><h4>个股操作</h4><div data-pg="ops"></div></section>' +
      '<aside class="pg-pop" data-pg-pop></aside></div>';
    document.body.appendChild(el);
    el.addEventListener('click', function (e) {
      if (e.target === el || e.target.closest('[data-pg-x]')) { close(); return; }
      var go = e.target.closest('[data-pg-detail]');
      if (go) {
        e.preventDefault();
        openStockDetail(go.getAttribute('data-pg-detail'), go.getAttribute('data-pg-name') || '');
        return;
      }
      var tab = e.target.closest('[data-pg-tab]');
      if (tab) {
        var which = tab.getAttribute('data-pg-tab');
        var pop = el.querySelector('[data-pg-pop]');
        showPop(el, pop.getAttribute('data-open') === which ? '' : which);
        return;
      }
      if (e.target.closest('[data-pg-popx]')) showPop(el, '');
    });
    return el;
  }
  function open() {
    var el = ensure();
    paint(el);
    el.classList.add('open');
  }
  function close() {
    var el = document.getElementById('pgModal');
    if (el) el.classList.remove('open');
  }
  window.openPlanGlance = open;
  window.closePlanGlance = close;
  window.addEventListener('message', function (e) {
    var msg = e.data;
    if (!msg) return;
    var frame = document.getElementById('pgTapeFrame');
    if (!frame || !frame.contentWindow || e.source !== frame.contentWindow) return;
    if (msg.type === 'cockpit-ready') {
      frame.dataset.ready = '1';
      var layer = document.getElementById('pgTapeLayer');
      if (layer && layer._pending) tellTape(layer._pending.code, layer._pending.name);
      return;
    }
    if (msg.type === 'tape-close') closeTape();
  });
  document.addEventListener('click', function (e) {
    var btn = e.target.closest && e.target.closest('#planGlanceBtn');
    if (btn) { e.preventDefault(); open(); }
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      var layer = document.getElementById('pgTapeLayer');
      if (layer && layer.classList.contains('on')) return;
      var el = document.getElementById('pgModal');
      if (!el || !el.classList.contains('open')) return;
      var pop = el.querySelector('[data-pg-pop]');
      if (pop && pop.classList.contains('on')) showPop(el, '');
      else close();
    }
  });
})();
