const names = {
  idle: ['默认姿态', 'Default pose', '既定のポーズ'],
  touch_body: ['普通触摸', 'Normal touch', '通常タッチ'],
  touch_head: ['摸头', 'Head pat', '頭をなでる'],
  touch_special: ['特殊触摸', 'Special touch', '特殊タッチ'],
  login: ['登录', 'Login', 'ログイン'],
  home: ['返回港区', 'Return to port', '母港に帰還'],
  mission: ['任务提醒', 'Mission reminder', '任務のお知らせ'],
  mission_complete: ['任务完成', 'Mission complete', '任務完了'],
  complete: ['委托完成', 'Commission complete', '委託完了'],
  mail: ['邮件提醒', 'Mail reminder', 'メールのお知らせ'],
  wedding: ['誓约', 'Oath', 'ケッコン'],
  pledge: ['誓约', 'Oath', 'ケッコン'],
};

function describeAnimation(id, language) {
  const index = language === 'en' ? 1 : language === 'ja' ? 2 : 0;
  const text = (zh, en, ja) => [zh, en, ja][index];
  const base = id.replace(/_(hx|ex)$/, '');
  const variant = id.endsWith('_hx') ? text('（调整版）', ' (Adjusted)', '（調整版）')
    : id.endsWith('_ex') ? text('（额外）', ' (Extra)', '（追加）') : '';
  const known = Object.hasOwn(names, base);
  let category = 'other', label = known ? names[base][index] : base;
  let match;
  if ((match = /^idle(\d*)$/.exec(base))) {
    category = base === id ? 'pose' : known ? 'event' : 'other';
    label = match[1] ? text(`姿态 ${match[1]}`, `Pose ${match[1]}`, `ポーズ ${match[1]}`) : names.idle[index];
  } else if ((match = /^main_(\d+)$/.exec(base))) {
    category = 'main';
    label = text(`主界面台词 ${match[1]}`, `Main screen line ${match[1]}`, `メイン画面のセリフ ${match[1]}`);
  } else if (['touch_body', 'touch_head', 'touch_special'].includes(base)) {
    category = 'touch';
  } else if ((match = /^touch_drag(\d+)$/.exec(base))) {
    category = 'drag';
    label = text(`拖动动作 ${match[1]}`, `Drag action ${match[1]}`, `ドラッグ動作 ${match[1]}`);
  } else if ((match = /^touch_idle(\d*)$/.exec(base))) {
    category = 'drag';
    label = match[1] ? text(`姿态过渡 ${match[1]}`, `Pose transition ${match[1]}`, `ポーズ切り替え ${match[1]}`)
      : text('姿态过渡 默认', 'Default pose transition', '既定のポーズ切り替え');
  } else if (known) category = 'event';
  return {id, label:label + variant, category};
}

export function animationLabel(id, language) {
  return describeAnimation(id, language).label;
}

export function animationCatalog(groups) {
  return Object.keys(groups).filter(id => id !== 'effect').map(id => describeAnimation(id, 'zh-CN'))
    .sort((a,b) => a.id.localeCompare(b.id, 'en', { numeric: true }));
}
