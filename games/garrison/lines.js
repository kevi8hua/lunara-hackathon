// Radio traffic. Short, plain, spoken by whoever sits at that gun.
export const CALL = { hammer: '铁锤', spike: '长钉', hive: '蜂巢', stitch: '缝纫机', granny: '老祖母', beacon: '灯塔', trench: '战壕', obs: '观察哨', cmd: '后方' };
const L = {
  start: { matins: ['obs', ['雾里那座钟楼在动。它是冲我们来的。']], anvil: ['obs', ['四条腿，正面一整块墙。别跟它的护墙较劲，看顶上。']], cathedral: ['obs', ['看见尖顶了……整座教堂都在走。全员就位。']] },
  shieldDown: ['beacon', ['护盾碎了！打它的部位！', '盾没了，趁现在。', '罩子掉了，全部火力压上去。']], shieldUp: ['obs', ['护盾重新合上了。', '它又把罩子撑起来了。']], emit: ['spike', ['发生器全灭，它再也撑不起护盾了。']],
  bare: ['hammer', ['外壳打开了，核心露在外面！']], rage: ['obs', ['它的窗子全亮了。它急了，走得更快。']], kneel: ['trench', ['膝盖断了，它跪下来了！', '它跪了！往心口打！']], pinned: ['trench', ['腿全废了，它走不动了！']], gate: ['obs', ['闸门在开，炉膛亮着，往里打！']],
  cut: ['beacon', ['打断了！主炮哑火！', '线圈过载，它自己电着自己了。']], cutHorn: ['obs', ['号角哑了。']], cutBell: ['hammer', ['钟裂了一道口子，它敲不下去了。']], trip: ['trench', ['它绊住了！那只脚收回去了！']],
  horn: ['obs', ['号角要响了，打它肩上那排管子！']], call: ['obs', ['后面又上来一队，坦克和炮艇都有。']], stun: ['stitch', ['耳朵……什么都听不见……']], wrath: ['obs', ['它在给整条山脊充能！所有人准备关闸！']], march: ['trench', ['它上山脊了，要一脚一脚踩过来！']], dying: ['obs', ['它在晃。它撑不住了！']], arm: ['spike', ['整条右臂掉下来了！']],
  part: ['hammer', ['掉了一块大的。', '命中，那一截没了。', '看，它在掉砖。']], lost: ['cmd', ['{x}没有应答。', '{x}，听到请回话。{x}？', '{x}的信号断了。']], last: ['cmd', ['只剩你们了。']], man: ['trench', ['倒了一个！我还能扛！', '还剩一个人，继续打！']], perfect: ['cmd', ['闸门关得正好。', '挡住了，一点没漏。']], far: ['trench', ['太远了，扔不到，等它走近。']], ready: ['cmd', ['炮击支援已出膛。']], repair: ['cmd', ['工兵已经爬上去了。']], down: ['stitch', ['又打下来一个。', '天上清干净了。']], wave: ['cmd', ['下一台已经在谷口了。']],
};
let lastPick = {};
export function line(key, sub) { let e = L[key]; if (sub && e && !Array.isArray(e)) e = e[sub]; if (!e) return null; const [who, t] = e; let i = Math.random() * t.length | 0; if (t.length > 1 && lastPick[key] === i) i = (i + 1) % t.length; lastPick[key] = i; return { who, t: t[i] }; }
/** Coaching notes: k = keyboard and mouse, t = touch. */
export const HINTS = {
  aim: { k: '移动鼠标瞄准，按住左键开火。右键或 Z 拉近', t: '左摇杆粗瞄，右半屏滑动微调，按住橙色大钮开火' }, emit: { k: '护盾靠发生器供能。磁轨炮能隔着护盾打掉紫色标记的部位', t: '护盾靠发生器供能。磁轨炮能隔着护盾打掉紫色标记的部位' }, coil: { k: '主炮在充能。打橙色标记的线圈，可以打断它', t: '主炮在充能。打橙色标记的线圈，可以打断它' },
  shut: { k: '它瞄准了你。圆环收拢时按 E 关闸门，掐准时机能完全挡住', t: '它瞄准了你。圆环收拢时按下闸门，掐准时机能完全挡住' }, heavy: { k: 'Q 重击已经装填好', t: '重击已经装填好，点左边的重弹按钮' }, cp: { k: '指挥点够了。按 1 至 5 下指令，圆点是花费', t: '指挥点够了。点下方图标下指令，圆点是花费' }, swap: { k: '花 1 点指挥点可以换防：按 Tab，或点左上角的阵地', t: '花 1 点指挥点可以换防：点左上角的阵地图标' }, bare: { k: '护盾没了，部位可以打掉。先拆挡在核心前面的', t: '护盾没了，部位可以打掉。先拆挡在核心前面的' }, knee: { k: '它抬脚时打膝盖，能让它跪下', t: '它抬脚时打膝盖，能让它跪下' }, shoot: { k: '来袭炮弹能在空中打掉，缝纫机最拿手', t: '来袭炮弹能在空中打掉，缝纫机最拿手' },
};
