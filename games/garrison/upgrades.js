// What the engineers can bring up between two machines. Each entry changes the shared modifiers once.
export const UPS = [
  { id: 'plate', n: '复合面板', g: '阵地', d: '全部阵地生命上限 +25%', a: m => { m.hp *= 1.25; } },
  { id: 'tungsten', n: '钨芯弹', g: '火力', d: '全部伤害 +15%', max: 3, a: m => { m.dmg *= 1.15; } },
  { id: 'loader', n: '自动装弹机', g: '火力', d: '装填和冷却缩短 15%', max: 2, a: m => { m.reload *= .85; } },
  { id: 'hydro', n: '备用液压罐', g: '阵地', d: '闸门能多撑 60% 的时间，普通格挡减伤升到 93%', a: m => { m.hyd *= 1.6; m.armor = .93; } },
  { id: 'phase', n: '共振引信', g: '破盾', d: '对护盾伤害 +35%', max: 2, a: m => { m.shield *= 1.35; } },
  { id: 'chart', n: '结构图纸', g: '破甲', d: '对所有部位伤害 +22%', max: 2, a: m => { m.part *= 1.22; } },
  { id: 'heart', n: '炉心剖面图', g: '破甲', d: '对核心伤害 +32%', max: 2, a: m => { m.core *= 1.32; } },
  { id: 'cooler', n: '循环冷却', g: '火力', d: '缝纫机和灯塔的过热慢 40%', a: m => { m.heat *= 1.4; } },
  { id: 'rack', n: '重弹架', g: '火力', d: '重击冷却缩短 28%', max: 2, a: m => { m.heavy *= .72; } },
  { id: 'wire', n: '野战电话', g: '指挥', d: '指挥点获取 +40%', max: 2, a: m => { m.cp *= 1.4; } },
  { id: 'staff', n: '前进指挥所', g: '指挥', d: '指挥点上限 +4，每场开局多 3 点', a: m => { m.cpMax += 4; m.free += 3; } },
  { id: 'relief', n: '替补班', g: '阵地', d: '战壕多两个人', a: m => { m.men += 2; } },
  { id: 'seeker', n: '多头引导', g: '火力', d: '蜂巢最多锁定 12 枚', a: m => { m.locks += 4; } },
  { id: 'veterans', n: '老兵带新兵', g: '指挥', d: '友军炮组伤害 +70%', max: 2, a: m => { m.crew *= 1.7; } },
  { id: 'gyro', n: '陀螺稳定座', g: '火力', d: '所有火炮转向 +40%', a: m => { m.slew *= 1.4; } },
  { id: 'listen', n: '听音哨', g: '指挥', d: '主炮充能多出 0.7 秒，来得及打断', a: m => { m.warn += .7; } },
  { id: 'filler', n: '铝热装药', g: '火力', d: '爆炸范围 +35%', a: m => { m.splash *= 1.35; } },
  { id: 'spare', n: '备用线路', g: '阵地', d: '每处阵地第一次被毁时，留 15% 生命继续打', a: m => { m.ghost = true; } },
  { id: 'wedge', n: '断膝战术', g: '破甲', d: '巨像跪倒的时间延长 50%', a: m => { m.kneel *= 1.5; } },
];
export const upById = id => UPS.find(u => u.id === id);
/** Three offers that still do something for this run. */
export function offer(have, R = Math.random, n = 3) { const c = {}; for (const id of have) c[id] = (c[id] || 0) + 1; const L = UPS.filter(u => (c[u.id] || 0) < (u.max || 1)), out = []; while (out.length < n && L.length) { const u = L.splice(R() * L.length | 0, 1)[0]; if (out.length < n - 1 && out.some(o => o.g === u.g) && L.some(q => q.g !== u.g)) { L.push(u); continue; } out.push(u); } return out; }
