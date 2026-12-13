const names = {
  idle: '默认姿态', touch_body: '普通触摸', touch_head: '摸头', touch_special: '特殊触摸',
  login: '登录', home: '返回港区', mission: '任务提醒', mission_complete: '任务完成',
  complete: '委托完成', mail: '邮件提醒', wedding: '誓约', pledge: '誓约'
};

export function animationCatalog(groups) {
  return Object.keys(groups).filter(id => id !== 'effect').map(id => {
    const base = id.replace(/_(hx|ex)$/, '');
    const variant = id.endsWith('_hx') ? '（调整版）' : id.endsWith('_ex') ? '（额外）' : '';
    let category = 'other', label = names[base] || base;
    let match;
    if (/^idle\d*$/.test(id)) { category = 'pose'; label = names[id] || `姿态 ${id.slice(4)}`; }
    else if ((match = /^main_(\d+)$/.exec(base))) { category = 'main'; label = `主界面台词 ${match[1]}`; }
    else if (['touch_body','touch_head','touch_special'].includes(base)) category = 'touch';
    else if ((match = /^touch_drag(\d+)$/.exec(base))) { category = 'drag'; label = `拖动动作 ${match[1]}`; }
    else if ((match = /^touch_idle(\d*)$/.exec(base))) { category = 'drag'; label = `姿态过渡 ${match[1] || '默认'}`; }
    else if (names[base]) category = 'event';
    label += variant;
    return { id, label, category };
  }).sort((a,b) => a.id.localeCompare(b.id, 'en', { numeric: true }));
}
