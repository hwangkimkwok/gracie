'use strict';

/* ============================================================
 成长冒险岛 v9.2 星星与现金补丁

 功能：
 1. 修复家长自定义扣星只能扣 1★
 2. 家长可自由加减任意正整数星星
 3. 增加星星兑换现金
 4. 默认规则：5★ = 2元
 5. 孩子申请时冻结星星
 6. 家长通过后现金进入零花钱主余额
 7. 家长驳回后返还冻结星星
 8. 家长可自由设置兑换比例、最低数量和单次上限
 ============================================================ */

window.GRACIE_V92_STAR_CASH = true;

/*
 * 保存加载本补丁之前的 render。
 * v9.2 必须放在 v9.1 后加载。
 */
const V92_ORIGINAL_RENDER = window.render;

/* ------------------------------------------------------------
 一、初始化兑换配置及申请记录
 ------------------------------------------------------------ */

function v92EnsureData(c) {
  if (!c.cfg || typeof c.cfg !== 'object') {
    c.cfg = {};
  }

  if (
    !c.cfg.starCash ||
    typeof c.cfg.starCash !== 'object'
  ) {
    c.cfg.starCash = {
      enabled: true,
      starUnit: 5,
      cashUnit: 2,
      minStars: 5,
      maxStars: 0
    };
  }

  const config = c.cfg.starCash;

  if (config.enabled === undefined) {
    config.enabled = true;
  }

  config.enabled =
    config.enabled !== false;

  const starUnit =
    Number(config.starUnit);

  config.starUnit =
    Number.isSafeInteger(starUnit) &&
    starUnit > 0
      ? starUnit
      : 5;

  const cashUnit =
    Number(config.cashUnit);

  config.cashUnit =
    Number.isFinite(cashUnit) &&
    cashUnit > 0
      ? Math.round(cashUnit * 100) / 100
      : 2;

  const minStars =
    Number(config.minStars);

  config.minStars =
    Number.isSafeInteger(minStars) &&
    minStars > 0
      ? minStars
      : config.starUnit;

  /*
   * 最低兑换必须至少为一组，
   * 并且是每组星星的整数倍。
   */
  if (
    config.minStars < config.starUnit ||
    config.minStars % config.starUnit !== 0
  ) {
    config.minStars = config.starUnit;
  }

  const maxStars =
    Number(config.maxStars);

  config.maxStars =
    Number.isSafeInteger(maxStars) &&
    maxStars >= 0
      ? maxStars
      : 0;

  if (
    config.maxStars > 0 &&
    (
      config.maxStars < config.minStars ||
      config.maxStars %
        config.starUnit !== 0
    )
  ) {
    config.maxStars = 0;
  }

  if (!Array.isArray(c.starCashRequests)) {
    c.starCashRequests = [];
  }

  c.stars =
    Math.max(
      0,
      Number(c.stars) || 0
    );

  c.frozen =
    Math.max(
      0,
      Number(c.frozen) || 0
    );

  return config;
}

/* ------------------------------------------------------------
 二、修复家长自由加减星星
 ------------------------------------------------------------ */

window.confirmStar =
function confirmStarV92() {
  if (!reqP()) {
    return;
  }

  const input =
    document.getElementById(
      'mStarAmt'
    );

  const raw =
    input
      ? String(input.value || '').trim()
      : '';

  let amount = 0;

  /*
   * 自定义数量输入框有内容时，
   * 必须严格使用输入值。
   *
   * 输入无效时直接提示，
   * 不能再静默回退到默认 1★。
   */
  if (raw !== '') {
    if (!/^\d+$/.test(raw)) {
      toast('请输入正确的正整数星星数量');
      return;
    }

    amount = Number(raw);

    if (
      !Number.isSafeInteger(amount) ||
      amount <= 0
    ) {
      toast('星星数量必须是正整数');
      return;
    }
  } else {
    /*
     * 没有填写自定义数量时，
     * 才使用快捷选择数量。
     */
    const quickAmount =
      Number(SAMT);

    amount =
      Number.isSafeInteger(quickAmount) &&
      quickAmount > 0
        ? quickAmount
        : 1;
  }

  const r = R();
  const c = child(r);

  v92EnsureData(c);

  /*
   * 家长扣星只能扣可用星星，
   * 不影响已经冻结的兑换星星。
   */
  if (
    SMODE === 'deduct' &&
    amount > c.stars
  ) {
    toast(
      '可用星星不足，当前只有 ' +
      c.stars +
      '★'
    );
    return;
  }

  const note =
    gv('mNote').trim() ||
    (
      SMODE === 'add'
        ? '家长手动加星'
        : '家长手动扣星'
    );

  const change =
    SMODE === 'add'
      ? amount
      : -amount;

  addStar(
    c,
    change,
    'manual',
    note
  );

  saveChild(r, c);
  render();

  if (change > 0) {
    flyStars(amount);
  }

  closeM('mStar');

  toast(
    (change > 0 ? '+' : '') +
    change +
    '★：' +
    note
  );
};

/* ------------------------------------------------------------
 三、按配置计算兑换现金
 ------------------------------------------------------------ */

function v92CashForStars(
  config,
  stars
) {
  const count = Number(stars);

  if (
    !config ||
    !Number.isSafeInteger(count) ||
    count <= 0 ||
    count % config.starUnit !== 0
  ) {
    return 0;
  }

  const groups =
    count / config.starUnit;

  return (
    Math.round(
      groups *
      config.cashUnit *
      100
    ) / 100
  );
}

/* ------------------------------------------------------------
 四、孩子提交星星兑换现金
 ------------------------------------------------------------ */

window.v92ApplyStarCash =
async function v92ApplyStarCash() {
  const r = R();
  const c = child(r);
  const config = v92EnsureData(c);

  if (!config.enabled) {
    toast('家长暂未开启星星兑换现金');
    return;
  }

  const raw =
    gv('v92CashStars').trim();

  if (!/^\d+$/.test(raw)) {
    toast('请输入正确的正整数星星数量');
    return;
  }

  const stars = Number(raw);

  if (
    !Number.isSafeInteger(stars) ||
    stars <= 0
  ) {
    toast('兑换数量必须是正整数');
    return;
  }

  if (stars < config.minStars) {
    toast(
      '最低兑换 ' +
      config.minStars +
      '★'
    );
    return;
  }

  if (
    stars % config.starUnit !== 0
  ) {
    toast(
      '兑换数量必须是 ' +
      config.starUnit +
      '★ 的整数倍'
    );
    return;
  }

  if (
    config.maxStars > 0 &&
    stars > config.maxStars
  ) {
    toast(
      '单次最多兑换 ' +
      config.maxStars +
      '★'
    );
    return;
  }

  if (stars > c.stars) {
    toast(
      '可用星星不足，当前只有 ' +
      c.stars +
      '★'
    );
    return;
  }

  const cash =
    v92CashForStars(
      config,
      stars
    );

  if (cash <= 0) {
    toast('兑换金额计算失败');
    return;
  }

  const cloudId =
    c._cloudId ||
    CLOUD.childIdMap[c.id];

  const credential =
    c.cred || {};

  if (
    !CLOUD.sb ||
    !CLOUD.online ||
    !cloudId
  ) {
    toast(
      '当前无法连接云端，请联网后重试'
    );
    return;
  }

  if (
    !credential.hash ||
    !credential.salt
  ) {
    toast(
      '孩子账号凭据不完整，请重新绑定设备'
    );
    return;
  }

  const button =
    document.getElementById(
      'v92CashSubmit'
    );

  if (button) {
    button.disabled = true;
    button.style.opacity = '.55';
    button.textContent = '提交中…';
  }

  try {
    const result =
      await CLOUD.sb.functions.invoke(
        'star-cash-request',
        {
          body: {
            child_id: cloudId,
            pin_hash:
              credential.hash,
            pin_salt:
              credential.salt,
            stars: stars
          }
        }
      );

    const data =
      result && result.data;

    const error =
      result && result.error;

    if (
      error ||
      !data ||
      data.ok !== true
    ) {
      console.error(
        '[v9.2] 星星兑换申请失败',
        error || data
      );

      toast(
        data && data.error
          ? data.error
          : '兑换申请失败，请稍后重试'
      );
      return;
    }

    /*
     * Edge Function 已经在云端完成：
     * 可用星星减少、冻结星星增加、申请写入。
     *
     * 此处不再本地重复扣星，
     * 只重新拉取云端权威数据。
     */
    toast(
      '✅ 已申请兑换 ' +
      stars +
      '★ → ' +
      fmtMoney(cash) +
      '元，等待家长审批'
    );

    setTimeout(function () {
      if (
        typeof childSyncPull ===
        'function'
      ) {
        childSyncPull(true);
      }
    }, 300);
  } catch (error) {
    console.error(
      '[v9.2] 星星兑换申请异常',
      error
    );

    toast(
      '兑换申请异常，请检查网络后重试'
    );
  } finally {
    if (button) {
      button.disabled = false;
      button.style.opacity = '1';
      button.textContent = '申请兑换';
    }
  }
};

/* ------------------------------------------------------------
 五、家长审批星星兑换现金
 ------------------------------------------------------------ */

window.v92ReviewStarCash =
function v92ReviewStarCash(
  requestId,
  approved
) {
  if (!reqP()) {
    return;
  }

  const r = R();
  const c = child(r);

  v92EnsureData(c);

  const request =
    c.starCashRequests.find(
      function (item) {
        return item.id === requestId;
      }
    );

  if (
    !request ||
    request.status !== 'pending'
  ) {
    toast('该申请已处理或不存在');
    return;
  }

  const stars =
    Math.max(
      0,
      Number(request.stars) || 0
    );

  const cash =
    Math.max(
      0,
      Number(request.cash) || 0
    );

  if (stars <= 0 || cash <= 0) {
    toast('申请数据异常，无法处理');
    return;
  }

  /*
   * 防止异常记录扣减超过冻结余额。
   */
  if (stars > c.frozen) {
    toast(
      '冻结星星不足，申请数据可能不同步，请刷新后重试'
    );
    return;
  }

  if (approved) {
    /*
     * 申请时已经从可用星星移入 frozen。
     * 审批通过时只减少 frozen，
     * 不能再次减少 c.stars。
     */
    c.frozen =
      Math.max(
        0,
        c.frozen - stars
      );

    request.status = 'approved';
    request.handledAt = nowISO();
    request.handledBy = 'parent';

    if (!Array.isArray(c.txs)) {
      c.txs = [];
    }

    /*
     * 这里记录正式兑换流水。
     * 可用星星余额在申请时已经减少，
     * balance_after 使用当前可用余额。
     */
    c.txs.unshift({
      id: uid(),
      ts: nowISO(),
      change: -stars,
      type: 'redeem',
      remark:
        '星星兑换现金：' +
        stars +
        '★ → ' +
        fmtMoney(cash) +
        '元',
      balance_after: c.stars
    });

    if (c.txs.length > 400) {
      c.txs.length = 400;
    }

    if (!Array.isArray(c.money_log)) {
      c.money_log = [];
    }

    c.money_log.unshift({
      id: uid(),
      ts: nowISO(),
      amount:
        Math.round(cash * 100) / 100,
      source:
        '星星兑换：' +
        stars +
        '★',
      status: 'confirmed'
    });

    recalcMoney(c);

    notify(
      c,
      'child',
      '💰 星星兑换已通过：' +
      stars +
      '★ → ' +
      fmtMoney(cash) +
      '元'
    );
  } else {
    /*
     * 驳回：
     * 冻结星星解除并返回可用星星。
     */
    c.frozen =
      Math.max(
        0,
        c.frozen - stars
      );

    c.stars =
      Math.max(
        0,
        c.stars + stars
      );

    request.status = 'rejected';
    request.handledAt = nowISO();
    request.handledBy = 'parent';

    notify(
      c,
      'child',
      '星星兑换申请被驳回，' +
      stars +
      '★ 已返还'
    );
  }

  saveChild(r, c);
  render();

  toast(
    approved
      ? (
          '✅ 已通过，零花钱 +' +
          fmtMoney(cash) +
          '元'
        )
      : '已驳回，冻结星星已返还'
  );
};

/* ------------------------------------------------------------
 六、保存星星兑换配置
 ------------------------------------------------------------ */

window.v92SaveStarCashConfig =
function v92SaveStarCashConfig() {
  if (!reqP()) {
    return;
  }

  const r = R();
  const c = child(r);
  const config = v92EnsureData(c);

  const starUnit =
    Number(gv('v92StarUnit'));

  const cashUnit =
    Number(gv('v92CashUnit'));

  const minStars =
    Number(gv('v92MinStars'));

  const maxRaw =
    gv('v92MaxStars').trim();

  const maxStars =
    maxRaw === ''
      ? 0
      : Number(maxRaw);

  if (
    !Number.isSafeInteger(starUnit) ||
    starUnit <= 0
  ) {
    toast(
      '每组星星必须是大于0的整数'
    );
    return;
  }

  if (
    !Number.isFinite(cashUnit) ||
    cashUnit <= 0
  ) {
    toast(
      '每组兑换金额必须大于0'
    );
    return;
  }

  if (
    !Number.isSafeInteger(minStars) ||
    minStars < starUnit ||
    minStars % starUnit !== 0
  ) {
    toast(
      '最低兑换必须不低于每组星星，并且是每组星星的整数倍'
    );
    return;
  }

  if (
    !Number.isSafeInteger(maxStars) ||
    maxStars < 0
  ) {
    toast(
      '单次上限必须为非负整数'
    );
    return;
  }

  if (
    maxStars > 0 &&
    (
      maxStars < minStars ||
      maxStars % starUnit !== 0
    )
  ) {
    toast(
      '单次上限必须不低于最低兑换，并且是每组星星的整数倍'
    );
    return;
  }

  config.starUnit = starUnit;
  config.cashUnit =
    Math.round(cashUnit * 100) / 100;
  config.minStars = minStars;
  config.maxStars = maxStars;

  saveChild(r, c);
  render();

  toast(
    '✅ 兑换规则已保存：' +
    config.starUnit +
    '★ = ' +
    fmtMoney(config.cashUnit) +
    '元'
  );
};

/* ------------------------------------------------------------
 七、开启或关闭兑换功能
 ------------------------------------------------------------ */

window.v92ToggleStarCash =
function v92ToggleStarCash() {
  if (!reqP()) {
    return;
  }

  const r = R();
  const c = child(r);
  const config = v92EnsureData(c);

  config.enabled =
    !config.enabled;

  saveChild(r, c);
  render();

  toast(
    config.enabled
      ? '已开启星星兑换现金'
      : '已关闭星星兑换现金'
  );
};

/* ------------------------------------------------------------
 八、孩子端兑换卡片
 ------------------------------------------------------------ */

function v92ChildCashCard(c) {
  const config = v92EnsureData(c);

  const pending =
    c.starCashRequests.filter(
      function (item) {
        return item.status === 'pending';
      }
    );

  const history =
    c.starCashRequests.slice(0, 10);

  let html =
    '<div class="card" id="v92CashCard">' +

      '<div class="ctitle">' +
        '💰 星星兑换现金' +

        '<span style="font-size:11px;color:#F59E0B;font-weight:800">' +
          '可用 ' +
          c.stars +
          '★' +
          (
            c.frozen > 0
              ? (
                  ' · 冻结 ' +
                  c.frozen +
                  '★'
                )
              : ''
          ) +
        '</span>' +
      '</div>';

  if (!config.enabled) {
    html +=
      '<div class="hint">' +
        '家长暂未开启星星兑换现金。' +
      '</div>' +
    '</div>';

    return html;
  }

  html +=
    '<div class="hint" style="margin-top:0">' +
      '当前规则：' +
      config.starUnit +
      '★ = ' +
      fmtMoney(config.cashUnit) +
      '元；最低兑换 ' +
      config.minStars +
      '★' +
      (
        config.maxStars > 0
          ? (
              '；单次最多 ' +
              config.maxStars +
              '★'
            )
          : ''
      ) +
      '。申请后星星先冻结，家长通过后现金进入零花钱余额。' +
    '</div>' +

    '<div class="inp-row">' +
      '<input ' +
        'class="ninp" ' +
        'id="v92CashStars" ' +
        'type="number" ' +
        'min="' +
          config.minStars +
        '" ' +
        'step="' +
          config.starUnit +
        '" ' +
        'value="' +
          config.minStars +
        '">' +

      '<button ' +
        'class="btn bgold" ' +
        'id="v92CashSubmit" ' +
        'onclick="v92ApplyStarCash()">' +
        '申请兑换' +
      '</button>' +
    '</div>';

  if (pending.length > 0) {
    html +=
      '<div class="otwarn" ' +
        'style="background:#FFFBEB;border-color:#FDE68A;color:#92400E">' +
        '当前有 ' +
        pending.length +
        ' 笔申请等待家长审批' +
      '</div>';
  }

  if (history.length > 0) {
    html +=
      '<div style="margin-top:12px">' +
        '<div style="font-size:12px;font-weight:800;color:#6B7280;margin-bottom:4px">' +
          '兑换记录' +
        '</div>';

    history.forEach(function (item) {
      const status =
        item.status === 'pending'
          ? '待审批'
          : item.status === 'approved'
          ? '已通过'
          : '已驳回';

      const statusClass =
        item.status === 'pending'
          ? 'sb-pend'
          : item.status === 'approved'
          ? 'sb-ok'
          : 'sb-rej';

      html +=
        '<div class="irow">' +
          '<span class="ilbl">' +
            item.stars +
            '★ → ' +
            fmtMoney(item.cash) +
            '元' +
          '</span>' +

          '<span class="sbadge ' +
            statusClass +
          '">' +
            status +
          '</span>' +
        '</div>';
    });

    html += '</div>';
  }

  html += '</div>';

  return html;
}

/* ------------------------------------------------------------
 九、家长审批卡片
 ------------------------------------------------------------ */

function v92ParentApprovalCard(c) {
  v92EnsureData(c);

  const pending =
    c.starCashRequests.filter(
      function (item) {
        return item.status === 'pending';
      }
    );

  let html =
    '<div class="card" id="v92ApprovalCard">' +

      '<div class="ctitle">' +
        '💰 星星兑换现金审批' +

        '<span class="sbadge ' +
          (
            pending.length > 0
              ? 'sb-pend'
              : 'sb-ok'
          ) +
        '">' +
          pending.length +
          ' 笔待处理' +
        '</span>' +
      '</div>';

  if (pending.length === 0) {
    html +=
      '<div class="hint">' +
        '暂无待审批的星星兑换申请。' +
      '</div>';
  }

  pending.forEach(function (item) {
    const rule =
      item.rule || {
        starUnit: 5,
        cashUnit: 2
      };

    html +=
      '<div class="pend-card">' +

        '<div class="pend-h">' +
          '<span class="pend-t">' +
            item.stars +
            '★ 兑换 ' +
            fmtMoney(item.cash) +
            '元' +
          '</span>' +

          '<span class="sbadge sb-pend">' +
            '已冻结' +
          '</span>' +
        '</div>' +

        '<div class="pend-d">' +
          '申请时规则：' +
          rule.starUnit +
          '★ = ' +
          fmtMoney(rule.cashUnit) +
          '元' +
        '</div>' +

        '<div class="pend-btns">' +
          '<button ' +
            'class="btn bg bsm" ' +
            'style="flex:1" ' +
            'onclick="v92ReviewStarCash(\'' +
              item.id +
              '\',true)">' +
            '通过并发放' +
          '</button>' +

          '<button ' +
            'class="btn bgray bsm" ' +
            'style="flex:1" ' +
            'onclick="v92ReviewStarCash(\'' +
              item.id +
              '\',false)">' +
            '驳回并返还' +
          '</button>' +
        '</div>' +

      '</div>';
  });

  html += '</div>';

  return html;
}

/* ------------------------------------------------------------
 十、家长兑换规则配置卡片
 ------------------------------------------------------------ */

function v92ConfigCard(c) {
  const config = v92EnsureData(c);

  return (
    '<div class="card" id="v92ConfigCard">' +

      '<div class="ctitle">' +
        '💱 星星兑换现金设置' +
      '</div>' +

      '<div class="cfg-row">' +
        '<span class="nm">启用兑换功能</span>' +

        '<div class="toggle' +
          (
            config.enabled
              ? ' on'
              : ''
          ) +
        '" onclick="v92ToggleStarCash()">' +
          '<div class="kn"></div>' +
        '</div>' +
      '</div>' +

      '<div class="cfg-row">' +
        '<span class="nm">每组需要星星</span>' +
        '<input ' +
          'id="v92StarUnit" ' +
          'type="number" ' +
          'min="1" ' +
          'step="1" ' +
          'value="' +
            config.starUnit +
          '">' +
      '</div>' +

      '<div class="cfg-row">' +
        '<span class="nm">每组兑换金额（元）</span>' +
        '<input ' +
          'id="v92CashUnit" ' +
          'type="number" ' +
          'min="0.01" ' +
          'step="0.01" ' +
          'value="' +
            config.cashUnit +
          '">' +
      '</div>' +

      '<div class="cfg-row">' +
        '<span class="nm">最低兑换星星</span>' +
        '<input ' +
          'id="v92MinStars" ' +
          'type="number" ' +
          'min="1" ' +
          'step="1" ' +
          'value="' +
            config.minStars +
          '">' +
      '</div>' +

      '<div class="cfg-row">' +
        '<span class="nm">单次最高星星</span>' +
        '<input ' +
          'id="v92MaxStars" ' +
          'type="number" ' +
          'min="0" ' +
          'step="1" ' +
          'value="' +
            config.maxStars +
          '">' +
      '</div>' +

      '<div class="hint">' +
        '单次最高填0表示不限。比例修改只影响新申请，已经提交的申请仍按申请时的比例处理。' +
      '</div>' +

      '<button ' +
        'class="btn bg bblock" ' +
        'style="margin-top:8px" ' +
        'onclick="v92SaveStarCashConfig()">' +
        '保存兑换规则' +
      '</button>' +

    '</div>'
  );
}

/* ------------------------------------------------------------
 十一、把功能卡片插入现有页面
 ------------------------------------------------------------ */

function v92InjectCards() {
  if (!ROLE) {
    return;
  }

  const area =
    document.getElementById(
      'scrollArea'
    );

  if (!area) {
    return;
  }

  let c;

  try {
    c = child(R());
  } catch (error) {
    return;
  }

  /*
   * 孩子端：
   * 商城顶部显示星星兑换现金。
   */
  if (
    ROLE === 'child' &&
    CUR_TAB === 'shop' &&
    !document.getElementById(
      'v92CashCard'
    )
  ) {
    area.insertAdjacentHTML(
      'afterbegin',
      v92ChildCashCard(c)
    );
  }

  /*
   * 家长端：
   * 星星页顶部显示待审批申请。
   */
  if (
    ROLE === 'parent' &&
    CUR_TAB === 'stars' &&
    !document.getElementById(
      'v92ApprovalCard'
    )
  ) {
    area.insertAdjacentHTML(
      'afterbegin',
      v92ParentApprovalCard(c)
    );
  }

  /*
   * 家长端：
   * 配置页顶部显示兑换规则。
   */
  if (
    ROLE === 'parent' &&
    CUR_TAB === 'config' &&
    !document.getElementById(
      'v92ConfigCard'
    )
  ) {
    area.insertAdjacentHTML(
      'afterbegin',
      v92ConfigCard(c)
    );
  }
}

/*
 * 包装当前 render。
 * 每次页面重绘后重新插入 v9.2 功能卡片。
 */
window.render =
function renderV92() {
  V92_ORIGINAL_RENDER();

  setTimeout(
    v92InjectCards,
    30
  );
};

/*
 * 补丁加载时主动插入一次。
 */
setTimeout(
  v92InjectCards,
  800
);

console.info(
  '[成长冒险岛] v9.2 星星兑换现金补丁已加载'
);
