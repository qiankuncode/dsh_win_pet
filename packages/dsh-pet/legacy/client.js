/**
 * Client half of the pet bundle: a draggable frame-wide pixel pet that mirrors
 * the DeepSeek Harness working status, names the current task, and offers a
 * small avatar picker.
 */
window.__ModuleLoader__.load({
  id: '@local/dsh-pet',
  factory(require) {
    const React = require('react');
    const h = React.createElement;

    const NS = 'pet.companion';
    const PET_KEY = 'dsh.pet.avatar';
    const POSITION_KEY = 'dsh.pet.position';
    const DEFAULT_PET = 'pikachu';
    const RUNNING_DONE_MS = 15000;

    const ZH = {
      'status.idle': '待机中',
      'status.running': '进行中',
      'status.completed': '已完成',
      'status.waiting': '等你处理',
      'status.question': '等你回答',
      'status.approval': '等你批准',
      'status.planReview': '等你确认计划',
      'task.title': '任务',
      'task.untitled': '未命名任务',
      'task.more': '还有 {count} 个任务',
      'task.empty': '暂无任务',
      'action.toggle': '打开宠物面板',
      'action.reset': '回到右下角',
      'picker.title': '选择宠物形象',
      'picker.close': '关闭',
      'picker.hint': '选择会自动记住。',
      'pet.pikachu': '皮卡丘',
      'pet.bulbasaur': '妙蛙种子',
      'pet.charmander': '小火龙',
      'pet.squirtle': '杰尼龟',
      'pet.jigglypuff': '胖丁',
      'pet.snorlax': '卡比兽',
    };

    const EN = {
      'status.idle': 'Idle',
      'status.running': 'Running',
      'status.completed': 'Completed',
      'status.waiting': 'Needs you',
      'status.question': 'Your answer',
      'status.approval': 'Approval',
      'status.planReview': 'Plan review',
      'task.title': 'Tasks',
      'task.untitled': 'Untitled task',
      'task.more': '{count} more tasks',
      'task.empty': 'No tasks',
      'action.toggle': 'Open pet panel',
      'action.reset': 'Reset position',
      'picker.title': 'Choose your pet',
      'picker.close': 'Close',
      'picker.hint': 'Your choice is remembered.',
      'pet.pikachu': 'Pikachu',
      'pet.bulbasaur': 'Bulbasaur',
      'pet.charmander': 'Charmander',
      'pet.squirtle': 'Squirtle',
      'pet.jigglypuff': 'Jigglypuff',
      'pet.snorlax': 'Snorlax',
    };

    const PETS = [
      { id: 'pikachu', nameKey: 'pet.pikachu' },
      { id: 'bulbasaur', nameKey: 'pet.bulbasaur' },
      { id: 'charmander', nameKey: 'pet.charmander' },
      { id: 'squirtle', nameKey: 'pet.squirtle' },
      { id: 'jigglypuff', nameKey: 'pet.jigglypuff' },
      { id: 'snorlax', nameKey: 'pet.snorlax' },
    ];

    /** 20x20 pixel grids; one character per cell, '.' is transparent. */
    const SPRITES = {
      pikachu: [
        '....................',
        '..kk..........kk....',
        '.kyyk........kyyk...',
        '.kyyyk......kyyyk...',
        '.kyyyyk....kyyyyk...',
        '..kyyyyk..kyyyyk....',
        '...kyyyyyyyyyyyyk...',
        '..kyyyyyyyyyyyyyyk..',
        '.kyyykwyyyyyykwyyyk.',
        '.kyyykkyyyyyykkyyyk.',
        '.kyyyyyyyyyyyyyyyyk.',
        '.kyrryyyyyyyyyyrryk.',
        '.kyrryyyyyyyyyyrryk.',
        '.kyyyyyykyyyyyyyyk..',
        '..kyyyyyyyyyyyyyk...',
        '...kyyyyyyyyyyyk....',
        '....kyyyyyyyyyk.....',
        '....kyyykkyyyyk.....',
        '....kyyk..kyyk......',
        '.....kk....kk.......',
      ],
      bulbasaur: [
        '......gggggg........',
        '....ggdgggggggg.....',
        '...ggggggdgggggg....',
        '..ggdgggggggggdgg...',
        '..ggggggdgggggggg...',
        '...ggggggggdgggg....',
        '....ggggggggggg.....',
        '...bbbbbbbbbbbb.....',
        '..bbbbbbbbbbbbbb....',
        '.bbbkwbbbbbbkwbbb...',
        '.bbbkkbbbbbbkkbbb...',
        '.bbbbbbbbbbbbbbbb...',
        '.bbbbbbkbbkbbbbbb...',
        '..bbbbbbbbbbbbbb....',
        '...bbbbbbbbbbbb.....',
        '....bbbbbbbbbb......',
        '.....bbbbbbbb.......',
        '....bbbkkkkbbb......',
        '...bbbkk..kkbbb.....',
        '....kk......kk......',
      ],
      charmander: [
        '....................',
        '......oooooooo......',
        '.....oooooooooo.....',
        '....oooooooooooo....',
        '....okwkoookwkoo....',
        '....okkooookkooo....',
        '....oooooooooooo....',
        '....oooccccccooo....',
        '....oooccccccooo....',
        '....oockccckccoo....',
        '....oooccccccooo....',
        '.....ooccccccoo.....',
        '......oooooooo......',
        '..f...oooooooo......',
        '.fffoooooooooooo....',
        '.fFfoccccccccco.....',
        '..f..ooooooooooo....',
        '.....oooooooooo.....',
        '....oookk..kkoo.....',
        '.....kk......kk.....',
      ],
      squirtle: [
        '....................',
        '......ssssssss......',
        '.....ssssssssss.....',
        '....ssssssssssss....',
        '....skwksssskwks....',
        '....skkksssskkks....',
        '....ssssssssssss....',
        '....ssssksssssss....',
        '.....ssssssssss.....',
        '......ssssssss......',
        '...SSSSSccccSSSSS...',
        '..SSSSSccccccSSSSS..',
        '..SSSccccccccSSSSS..',
        '..SSSccccccccSSSSS..',
        '..SSSSccccccSSSSSS..',
        '...SSSSSccccSSSSS...',
        '....SSSSSSSSSSSS....',
        '.....Skk....kkS.....',
        '......ss....ss......',
        '....................',
      ],
      jigglypuff: [
        '......pp..pp........',
        '.....ppp..ppp.......',
        '....pppppppppp......',
        '...pppppppppppp.....',
        '..pppppppppppppp....',
        '.pppkwkpppppkwkppp..',
        '.pppkkkpppppkkkppp..',
        '.ppppppppppppppppp..',
        '.ppppppppppppppppp..',
        '.ppppppppkkppppppp..',
        '.ppppppppppppppppp..',
        '..ppppppppppppppp...',
        '..ppppppppppppppp...',
        '...ppppppppppppp....',
        '....ppppppppppp.....',
        '.....ppppppppp......',
        '......ppppppp.......',
        '.......ppppp........',
        '....................',
        '....................',
      ],
      snorlax: [
        '....................',
        '...tt..........tt...',
        '..tttt........tttt..',
        '.tttttttttttttttttt.',
        '.tttttttttttttttttt.',
        '.ttttcccccccccccttt.',
        '.ttttcccccccccccttt.',
        '.ttttkkkcccckkktttt.',
        '.ttttcccccccccccttt.',
        '.ttttcccccccccccttt.',
        '.ttttcccckkcccccttt.',
        '.ttttcccccccccccttt.',
        '.ttttcccccccccccttt.',
        '.ttttcccccccccccttt.',
        '.ttttcccccccccccttt.',
        '..tttccccccccccctt..',
        '..ttttttttttttttttt.',
        '..ttttttttttttttttt.',
        '..ttkkttttttttkkttt.',
        '...kk..........kk...',
      ],
    };

    /** Second frame shown while the harness is working. */
    const SPRITES_WORKING = {
      pikachu: [
        '....................',
        '..kk..........kk....',
        '.kyyk........kyyk...',
        '.kyyyk......kyyyk...',
        '.kyyyyk....kyyyyk...',
        '..kyyyyk..kyyyyk....',
        '...kyyyyyyyyyyyyk...',
        '..kyyyyyyyyyyyyyyk..',
        '.kyyykkyyyyyykkyyyk.',
        '.kyyykkyyyyyykkyyyk.',
        '.kyyyyyyyyyyyyyyyyk.',
        'ykyrryyyyyyyyyyrryky',
        'ykyrryyyyyyyyyyrryky',
        '.kyyyyyykkkkyyyyyk..',
        '..kyyyyyyyyyyyyyk...',
        '...kyyyyyyyyyyyk....',
        '....kyyyyyyyyyk.....',
        '....kyyykkyyyyk.....',
        '....kyyk..kyyk......',
        '.....kk....kk.......',
      ],
      bulbasaur: [
        '......gggggg........',
        '....ggwgggggggg.....',
        '...ggggggdgggggg....',
        '..ggdgggggggggdgg...',
        '..ggggggwgggggggg...',
        '...ggggggggdgggg....',
        '....ggggggggggg.....',
        '...bbbbbbbbbbbb.....',
        '..bbbbbbbbbbbbbb....',
        '.bbbkkbbbbbbkkbbb...',
        '.bbbkkbbbbbbkkbbb...',
        '.bbbbbbbbbbbbbbbb...',
        '.bbbbbbkkkkbbbbbb...',
        '..bbbbbbbbbbbbbb....',
        '...bbbbbbbbbbbb.....',
        '....bbbbbbbbbb......',
        '.....bbbbbbbb.......',
        '....bbbkkkkbbb......',
        '...bbbkk..kkbbb.....',
        '....kk......kk......',
      ],
      charmander: [
        '....................',
        '......oooooooo......',
        '.....oooooooooo.....',
        '....oooooooooooo....',
        '....okkooookkooo....',
        '....okkooookkooo....',
        '....oooooooooooo....',
        '....oooccccccooo....',
        '....oooccccccooo....',
        '....oockccckccoo....',
        '....ooockkkkcooo....',
        '.....ooccccccoo.....',
        '......oooooooo......',
        '..ff..oooooooo......',
        '.fFffooooooooooo....',
        'fFFffoccccccccco....',
        '..f..ooooooooooo....',
        '.....oooooooooo.....',
        '....oookk..kkoo.....',
        '.....kk......kk.....',
      ],
      squirtle: [
        '....................',
        '......ssssssss......',
        '.....ssssssssss..d..',
        '....ssssssssssss.d..',
        '....skkksssskkks....',
        '....skkksssskkks....',
        '....ssssssssssss....',
        '....ssskkkssssss....',
        '.....ssssssssss.....',
        '......ssssssss......',
        '...SSSSSccccSSSSS...',
        '..SSSSSccccccSSSSS..',
        '..SSSccccccccSSSSS..',
        '..SSSccccccccSSSSS..',
        '..SSSSccccccSSSSSS..',
        '...SSSSSccccSSSSS...',
        '....SSSSSSSSSSSS....',
        '.....Skk....kkS.....',
        '......ss....ss......',
        '....................',
      ],
      jigglypuff: [
        '......pp..pp....kkk.',
        '.....ppp..ppp.....k.',
        '....pppppppppp....k.',
        '...pppppppppppp..kkk',
        '..pppppppppppppp....',
        '.pppkkkpppppkkkppp..',
        '.pppkkkpppppkkkppp..',
        '.ppppppppppppppppp..',
        '.ppppppppppppppppp..',
        '.ppppppkkkkkkppppp..',
        '.ppppppppppppppppp..',
        '..ppppppppppppppp...',
        '..ppppppppppppppp...',
        '...ppppppppppppp....',
        '....ppppppppppp.....',
        '.....ppppppppp......',
        '......ppppppp.......',
        '.......ppppp........',
        '....................',
        '....................',
      ],
      snorlax: [
        '....................',
        '...tt..........tt...',
        '..tttt........tttt..',
        '.tttttttttttttttttt.',
        '.tttttttttttttttttt.',
        '.ttttcccccccccccttt.',
        '.ttttcccccccccccttt.',
        '.ttttkwkcccckwktttt.',
        '.ttttcccccccccccttt.',
        '.ttttcccccccccccttt.',
        '.ttttcccckkcccccttt.',
        '.ttttcccccccccccttt.',
        '.ttttcccccccccccttt.',
        '.ttttcccccccccccttt.',
        '.ttttcccccccccccttt.',
        '..tttccccccccccctt..',
        '..ttttttttttttttttt.',
        '..ttttttttttttttttt.',
        '..ttkkttttttttkkttt.',
        '...kk..........kk...',
      ],
    };

    const PALETTES = {
      pikachu: { y: '#F8D648', k: '#3A2E1B', r: '#EB5C4B', w: '#FFFFFF' },
      bulbasaur: { b: '#8FD9BE', g: '#6DBF6E', d: '#4E9C55', k: '#2F3B2E', w: '#FFFFFF' },
      charmander: { o: '#F2913F', c: '#FBE3AE', k: '#4A2A12', w: '#FFFFFF', f: '#F0572A', F: '#F9B32E' },
      squirtle: { s: '#8ED3E8', S: '#B9793F', c: '#F7E3B3', k: '#2C3E4A', w: '#FFFFFF', d: '#6FC3E8' },
      jigglypuff: { p: '#F6B5CE', k: '#3A2E3F', w: '#FFFFFF' },
      snorlax: { t: '#3F7F8B', c: '#F2E4C3', k: '#243B44', w: '#FFFFFF' },
    };

    const CSS = [
      '.dshpet-root{position:absolute;right:18px;bottom:116px;z-index:30;display:flex;align-items:flex-end;pointer-events:none;font-family:inherit}',
      '.dshpet-button{pointer-events:auto;position:relative;display:block;width:84px;height:84px;padding:0;border:0;background:none;cursor:grab;outline:none;user-select:none;touch-action:none}',
      '.dshpet-root[data-dragging="true"] .dshpet-button{cursor:grabbing}',
      '.dshpet-button:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:3px;border-radius:18px}',
      '.dshpet-bubble{position:absolute;right:0;bottom:calc(100% + 4px);display:flex;align-items:center;gap:6px;max-width:300px;padding:3px 9px;border:1px solid var(--dsw-alias-border-l2);border-radius:999px;background:var(--dsw-alias-bg-overlay);color:var(--dsw-alias-label-secondary);font-size:12px;line-height:16px;white-space:nowrap;box-shadow:0 2px 10px rgba(9,30,66,.10)}',
      '.dshpet-root[data-pill-left="true"] .dshpet-bubble{right:auto;left:0}',
      '.dshpet-task{max-width:150px;overflow:hidden;text-overflow:ellipsis;color:var(--dsw-alias-label-primary);font-weight:550}',
      '.dshpet-state{flex:none;color:var(--dsw-alias-label-secondary)}',
      '.dshpet-time{flex:none;color:var(--dsw-alias-label-primary);font-size:11px;font-variant-numeric:tabular-nums}',
      '.dshpet-mark{flex:none;display:inline-flex;align-items:center;justify-content:center;width:12px;height:12px;font-size:11px;line-height:1;color:var(--dsw-alias-label-secondary)}',
      '.dshpet-mark[data-mark="running"]{color:var(--dsw-alias-brand-primary);animation:dshpet-pulse 1.2s ease-in-out infinite}',
      '.dshpet-mark[data-mark="waiting"]{color:var(--dsw-alias-state-warn-primary);animation:dshpet-pulse 1.2s ease-in-out infinite}',
      '.dshpet-mark[data-mark="done"]{color:var(--dsw-alias-state-success-primary)}',
      '.dshpet-figure{position:relative;display:block;width:84px;height:84px}',
      '.dshpet-shadow{position:absolute;left:50%;bottom:-1px;width:50px;height:9px;margin-left:-25px;border-radius:50%;background:rgba(9,30,66,.16);filter:blur(1px)}',
      '.dshpet-sprite{position:relative;display:block;width:84px;height:84px;filter:drop-shadow(0 3px 4px rgba(9,30,66,.12));image-rendering:pixelated}',
      '.dshpet-root[data-state="idle"] .dshpet-figure{animation:dshpet-breathe 4.4s ease-in-out infinite;transform-origin:50% 90%}',
      '.dshpet-root[data-state="working"] .dshpet-figure{animation:dshpet-bob .95s ease-in-out infinite;transform-origin:50% 90%}',
      '.dshpet-root[data-state="waiting"] .dshpet-figure{animation:dshpet-wiggle 1.5s ease-in-out infinite;transform-origin:50% 90%}',
      '.dshpet-root[data-state="done"] .dshpet-figure{animation:dshpet-hop .8s ease-in-out 2;transform-origin:50% 90%}',
      '.dshpet-spark{position:absolute;color:var(--dsw-alias-state-success-primary);font-size:13px;line-height:1;animation:dshpet-twinkle 1.1s ease-in-out infinite}',
      '.dshpet-spark-a{top:8px;left:-6px}',
      '.dshpet-spark-b{top:0;right:-4px;animation-delay:.55s}',
      '.dshpet-tips{pointer-events:none;position:absolute;right:0;bottom:calc(100% + 36px);z-index:3;width:264px;padding:8px 10px;border:1px solid var(--dsw-alias-border-l2);border-radius:12px;background:var(--dsw-alias-bg-overlay);box-shadow:0 8px 24px rgba(9,30,66,.16)}',
      '.dshpet-tips[data-below="true"]{bottom:auto;top:calc(100% + 8px)}',
      '.dshpet-tips[data-align="left"]{right:auto;left:0}',
      '.dshpet-tips-head{padding:0 2px 6px;font-size:11px;font-weight:600;color:var(--dsw-alias-label-secondary)}',
      '.dshpet-tip-row{display:flex;align-items:center;gap:8px;padding:3px 2px;font-size:12px;line-height:16px}',
      '.dshpet-tip-name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-primary)}',
      '.dshpet-tip-state{flex:none;font-size:11px;color:var(--dsw-alias-label-secondary)}',
      '.dshpet-tip-state[data-mark="done"]{color:var(--dsw-alias-state-success-primary)}',
      '.dshpet-tip-state[data-mark="waiting"]{color:var(--dsw-alias-state-warn-primary)}',
      '.dshpet-tip-state[data-mark="running"]{color:var(--dsw-alias-brand-primary)}',
      '.dshpet-tips-more{padding:4px 2px 0;font-size:11px;color:var(--dsw-alias-label-secondary)}',
      '.dshpet-panel{pointer-events:auto;position:absolute;right:0;bottom:calc(100% + 36px);width:238px;padding:10px;border:1px solid var(--dsw-alias-border-l2);border-radius:14px;background:var(--dsw-alias-bg-overlay);box-shadow:0 10px 30px rgba(9,30,66,.18);z-index:4}',
      '.dshpet-panel[data-below="true"]{bottom:auto;top:calc(100% + 8px)}',
      '.dshpet-panel[data-align="left"]{right:auto;left:0}',
      '.dshpet-panel-head{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:0 2px 8px}',
      '.dshpet-panel-title{font-size:12px;font-weight:600;color:var(--dsw-alias-label-primary)}',
      '.dshpet-close{display:grid;place-items:center;width:20px;height:20px;padding:0;border:0;border-radius:6px;background:none;color:var(--dsw-alias-label-secondary);font-size:15px;line-height:1;cursor:pointer}',
      '.dshpet-close:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}',
      '.dshpet-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:4px}',
      '.dshpet-item{display:flex;flex-direction:column;align-items:center;gap:2px;padding:6px 2px 5px;border:1px solid transparent;border-radius:10px;background:none;color:var(--dsw-alias-label-secondary);font-family:inherit;font-size:11px;line-height:14px;cursor:pointer}',
      '.dshpet-item:hover{background:var(--dsw-alias-bg-layer-2)}',
      '.dshpet-item[data-selected="true"]{border-color:var(--dsw-alias-brand-primary);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}',
      '.dshpet-item-name{white-space:nowrap}',
      '.dshpet-panel-foot{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 2px 0}',
      '.dshpet-hint{font-size:11px;line-height:15px;color:var(--dsw-alias-label-secondary)}',
      '.dshpet-reset{border:0;background:none;padding:0;font-family:inherit;font-size:11px;line-height:15px;color:var(--dsw-alias-brand-primary);cursor:pointer;white-space:nowrap}',
      '.dshpet-reset:hover{text-decoration:underline}',
      '@keyframes dshpet-breathe{0%,100%{transform:scale(1)}50%{transform:scale(1.035,1.02)}}',
      '@keyframes dshpet-bob{0%,100%{transform:translateY(0) scale(1)}50%{transform:translateY(-5px) scale(1.01)}}',
      '@keyframes dshpet-wiggle{0%,100%{transform:rotate(-3deg)}50%{transform:rotate(3deg)}}',
      '@keyframes dshpet-hop{0%,100%{transform:translateY(0)}30%{transform:translateY(-10px)}60%{transform:translateY(0)}}',
      '@keyframes dshpet-pulse{0%,100%{opacity:1}50%{opacity:.35}}',
      '@keyframes dshpet-twinkle{0%,100%{opacity:.3;transform:scale(.8) rotate(0)}50%{opacity:1;transform:scale(1.15) rotate(18deg)}}',
      '@media (prefers-reduced-motion:reduce){.dshpet-root .dshpet-figure,.dshpet-root .dshpet-mark,.dshpet-spark{animation:none}}',
    ].join('');

    const rectCache = new Map();

    /** Run-length encode one sprite frame into horizontal SVG rects. */
    function buildRects(pet, working) {
      const cacheKey = pet + (working ? ':work' : ':idle');
      const cached = rectCache.get(cacheKey);
      if (cached !== undefined) return cached;
      const frames = working ? SPRITES_WORKING : SPRITES;
      const grid = frames[pet] ?? SPRITES[pet];
      const palette = PALETTES[pet];
      if (grid === undefined || palette === undefined) return [];
      const rects = [];
      for (let y = 0; y < grid.length; y += 1) {
        const row = grid[y];
        let x = 0;
        while (x < row.length) {
          const key = row[x];
          if (key === '.' || palette[key] === undefined) {
            x += 1;
            continue;
          }
          let end = x + 1;
          while (end < row.length && row[end] === key) end += 1;
          rects.push({ x: x, y: y, w: end - x, fill: palette[key] });
          x = end;
        }
      }
      rectCache.set(cacheKey, rects);
      return rects;
    }

    function PixelSprite({ pet, size, working }) {
      const rects = React.useMemo(() => buildRects(pet, working === true), [pet, working]);
      return h(
        'svg',
        {
          className: 'dshpet-sprite',
          viewBox: '0 0 20 20',
          width: size,
          height: size,
          shapeRendering: 'crispEdges',
          'aria-hidden': 'true',
          focusable: 'false',
        },
        rects.map((rect, index) =>
          h('rect', { key: index, x: rect.x, y: rect.y, width: rect.w, height: 1, fill: rect.fill }),
        ),
      );
    }

    function readStoredPet() {
      try {
        const stored = window.localStorage.getItem(PET_KEY);
        if (typeof stored === 'string' && SPRITES[stored] !== undefined) return stored;
      } catch (error) {
        /* Storage may be unavailable; fall back to the default avatar. */
      }
      return DEFAULT_PET;
    }

    function storePet(pet) {
      try {
        window.localStorage.setItem(PET_KEY, pet);
      } catch (error) {
        /* Keep the in-memory choice when storage is unavailable. */
      }
    }

    function readStoredPosition() {
      try {
        const raw = window.localStorage.getItem(POSITION_KEY);
        if (raw === null) return null;
        const parsed = JSON.parse(raw);
        if (typeof parsed?.x === 'number' && typeof parsed?.y === 'number') {
          if (Number.isFinite(parsed.x) && Number.isFinite(parsed.y)) return { x: parsed.x, y: parsed.y };
        }
      } catch (error) {
        /* Ignore malformed or unavailable storage. */
      }
      return null;
    }

    function storePosition(position) {
      try {
        window.localStorage.setItem(POSITION_KEY, JSON.stringify({ x: Math.round(position.x), y: Math.round(position.y) }));
      } catch (error) {
        /* Keep the in-memory position when storage is unavailable. */
      }
    }

    function clearStoredPosition() {
      try {
        window.localStorage.removeItem(POSITION_KEY);
      } catch (error) {
        /* Nothing to clear. */
      }
    }

    function clampPosition(position, width, height) {
      const maxX = Math.max(4, window.innerWidth - width - 4);
      const maxY = Math.max(30, window.innerHeight - height - 4);
      return {
        x: Math.min(Math.max(4, Math.round(position.x)), maxX),
        y: Math.min(Math.max(30, Math.round(position.y)), maxY),
      };
    }

    function taskRank(task) {
      if (task.waiting !== undefined && task.waiting !== null) return 0;
      if (task.running) return 1;
      if (task.unread) return 2;
      return 3;
    }

    /** Session rows and their live status projected into the pet's task list. */
    function deriveView(sessions, statuses) {
      const ids = Array.isArray(sessions?.ids) ? sessions.ids : [];
      const rows = sessions?.byId ?? {};
      const mainId = ids.find((id) => (rows[id]?.retainedBy?.mainView ?? 0) > 0);
      const tasks = [];
      let pending = null;
      let runningCount = 0;
      let unread = 0;
      for (const id of ids) {
        const row = rows[id];
        if (row === undefined) continue;
        const status = statuses?.get?.(id);
        const waiting = status?.pendingInteraction;
        const running = status?.running === true || (status === undefined && row.running === true);
        const isUnread = status?.completionUnread === true;
        if (waiting !== undefined && pending === null) pending = waiting;
        if (running) runningCount += 1;
        if (isUnread) unread += 1;
        if (waiting === undefined && !running && !isUnread && id !== mainId) continue;
        tasks.push({
          id: id,
          title: typeof row.displayTitle === 'string' ? row.displayTitle : typeof row.title === 'string' ? row.title : '',
          waiting: waiting,
          running: running,
          unread: isUnread,
          main: id === mainId,
        });
      }
      tasks.sort((left, right) => taskRank(left) - taskRank(right));
      return { mainId: mainId, tasks: tasks, pending: pending, runningCount: runningCount, unread: unread };
    }

    function formatElapsed(seconds) {
      if (seconds < 60) return String(seconds) + 's';
      const minutes = Math.floor(seconds / 60);
      const rest = seconds % 60;
      return String(minutes) + ':' + String(rest).padStart(2, '0');
    }

    function markOf(task, petState) {
      if (task !== undefined && task !== null) {
        if (task.waiting !== undefined && task.waiting !== null) return 'waiting';
        if (task.running) return 'running';
        if (task.done === true || task.unread) return 'done';
      }
      return petState === 'done' ? 'done' : petState === 'working' ? 'running' : 'idle';
    }

    function markGlyph(mark) {
      if (mark === 'done') return '\u2713';
      if (mark === 'waiting') return '!';
      if (mark === 'running') return '\u25cf';
      return '\u00b7';
    }

    function stateLabel(task, t) {
      if (task === undefined || task === null) return t('status.idle');
      if (task.waiting !== undefined && task.waiting !== null) {
        if (task.waiting.kind === 'question') return t('status.question');
        if (task.waiting.kind === 'approval') return t('status.approval');
        if (task.waiting.kind === 'plan-review') return t('status.planReview');
        return t('status.waiting');
      }
      if (task.running) return t('status.running');
      if (task.done === true || task.unread) return t('status.completed');
      return t('status.idle');
    }

    function PetOverlay({ useSessions, useSessionStatus, t }) {
      const sessions = useSessions((snapshot) => snapshot);
      const statuses = useSessionStatus((snapshot) => snapshot);
      const [pet, setPet] = React.useState(readStoredPet);
      const [open, setOpen] = React.useState(false);
      const [hovered, setHovered] = React.useState(false);
      const [position, setPosition] = React.useState(readStoredPosition);
      const [elapsed, setElapsed] = React.useState(0);
      const [dragging, setDragging] = React.useState(false);
      const rootRef = React.useRef(null);
      const dragRef = React.useRef(null);

      const view = React.useMemo(() => deriveView(sessions, statuses), [sessions, statuses]);
      const finishedRef = React.useRef(new Map());
      const prevRunningRef = React.useRef(new Set());
      const [finishedAt, setFinishedAt] = React.useState(0);
      const runningIdsKey = view.tasks
        .filter((task) => task.running)
        .map((task) => task.id)
        .join('|');

      React.useEffect(() => {
        const current = new Set(runningIdsKey === '' ? [] : runningIdsKey.split('|'));
        let changed = false;
        for (const id of prevRunningRef.current) {
          if (!current.has(id)) {
            finishedRef.current.set(id, Date.now());
            changed = true;
          }
        }
        prevRunningRef.current = current;
        if (changed) setFinishedAt(Date.now());
      }, [runningIdsKey]);

      React.useEffect(() => {
        if (finishedAt === 0) return undefined;
        const timer = setTimeout(() => setFinishedAt(0), RUNNING_DONE_MS);
        return () => clearTimeout(timer);
      }, [finishedAt]);

      const now = Date.now();
      const tasks = view.tasks.map((task) => ({
        ...task,
        done:
          task.unread ||
          (finishedRef.current.has(task.id) && now - finishedRef.current.get(task.id) < RUNNING_DONE_MS),
      }));
      const primary = tasks.length > 0 ? tasks[0] : null;
      const petState =
        view.pending !== null
          ? 'waiting'
          : view.runningCount > 0
            ? 'working'
            : tasks.some((task) => task.done)
              ? 'done'
              : 'idle';
      const runningTask = tasks.find((task) => task.running) ?? null;
      const runningId = runningTask === null ? null : runningTask.id;

      React.useEffect(() => {
        if (position === null) return;
        const root = rootRef.current;
        if (root === null) return;
        const rect = root.getBoundingClientRect();
        const next = clampPosition(position, rect.width, rect.height);
        if (next.x !== position.x || next.y !== position.y) {
          setPosition(next);
          storePosition(next);
        }
        // Clamp the restored position once the root has its measured size.
      }, []);

      React.useEffect(() => {
        const onResize = () => {
          setPosition((current) => {
            if (current === null) return current;
            const root = rootRef.current;
            if (root === null) return current;
            const rect = root.getBoundingClientRect();
            const next = clampPosition(current, rect.width, rect.height);
            return next.x === current.x && next.y === current.y ? current : next;
          });
        };
        window.addEventListener('resize', onResize);
        return () => window.removeEventListener('resize', onResize);
      }, []);

      React.useEffect(() => {
        if (runningId === null) {
          setElapsed(0);
          return undefined;
        }
        const startedAt = Date.now();
        const tick = () => setElapsed(Math.floor((Date.now() - startedAt) / 1000));
        tick();
        const timer = setInterval(tick, 1000);
        return () => clearInterval(timer);
      }, [runningId]);

      React.useEffect(() => {
        if (!open) return undefined;
        const onPointerDown = (event) => {
          const root = rootRef.current;
          if (root !== null && event.target instanceof Node && !root.contains(event.target)) setOpen(false);
        };
        const onKeyDown = (event) => {
          if (event.key === 'Escape') setOpen(false);
        };
        document.addEventListener('pointerdown', onPointerDown, true);
        document.addEventListener('keydown', onKeyDown);
        return () => {
          document.removeEventListener('pointerdown', onPointerDown, true);
          document.removeEventListener('keydown', onKeyDown);
        };
      }, [open]);

      const petLabel = stateLabel(primary, t);
      const pillState = primary === null ? t('status.idle') : petLabel;
      const pillMark = markOf(primary, petState);

      const onPointerDown = (event) => {
        if (event.button !== 0) return;
        const root = rootRef.current;
        if (root === null) return;
        const rect = root.getBoundingClientRect();
        dragRef.current = {
          pointerId: event.pointerId,
          startX: event.clientX,
          startY: event.clientY,
          originX: rect.left,
          originY: rect.top,
          width: rect.width,
          height: rect.height,
          dx: 0,
          dy: 0,
          moved: false,
        };
        try {
          event.currentTarget.setPointerCapture(event.pointerId);
        } catch (error) {
          /* Pointer capture is best-effort. */
        }
      };

      const onPointerMove = (event) => {
        const drag = dragRef.current;
        if (drag === null || drag.pointerId !== event.pointerId) return;
        const dx = event.clientX - drag.startX;
        const dy = event.clientY - drag.startY;
        if (!drag.moved && Math.abs(dx) < 4 && Math.abs(dy) < 4) return;
        drag.moved = true;
        drag.dx = dx;
        drag.dy = dy;
        if (!dragging) setDragging(true);
        setPosition(clampPosition({ x: drag.originX + dx, y: drag.originY + dy }, drag.width, drag.height));
      };

      const onPointerUp = (event) => {
        const drag = dragRef.current;
        if (drag === null || drag.pointerId !== event.pointerId) return;
        dragRef.current = null;
        try {
          event.currentTarget.releasePointerCapture(event.pointerId);
        } catch (error) {
          /* Pointer capture release is best-effort. */
        }
        if (drag.moved) {
          const final = clampPosition({ x: drag.originX + drag.dx, y: drag.originY + drag.dy }, drag.width, drag.height);
          setPosition(final);
          storePosition(final);
          setDragging(false);
          return;
        }
        setOpen((value) => !value);
      };

      const onPointerCancel = (event) => {
        const drag = dragRef.current;
        if (drag === null || drag.pointerId !== event.pointerId) return;
        dragRef.current = null;
        setDragging(false);
      };

      const choose = (id) => {
        setPet(id);
        storePet(id);
        setOpen(false);
      };

      const resetPosition = () => {
        setPosition(null);
        clearStoredPosition();
        setOpen(false);
      };

      const viewportHeight = window.innerHeight;
      const roomBelow = position === null ? 0 : viewportHeight - position.y;
      const nearTop = position !== null && position.y < 220 && roomBelow > 190;
      const nearLeft = position !== null && position.x < 280;
      const panelTop = position !== null && position.y < 340 && roomBelow > 340;

      const bubble = h(
        'span',
        { className: 'dshpet-bubble' },
        h('span', { className: 'dshpet-mark', 'data-mark': pillMark, 'aria-hidden': 'true' }, markGlyph(pillMark)),
        primary !== null && primary.title !== '' ? h('span', { className: 'dshpet-task', title: primary.title }, primary.title) : null,
        h('span', { className: 'dshpet-state' }, pillState),
        primary !== null && primary.running ? h('span', { className: 'dshpet-time' }, formatElapsed(elapsed)) : null,
      );

      const tips =
        hovered && !open && tasks.length > 0
          ? h(
              'div',
              {
                className: 'dshpet-tips',
                'data-below': nearTop ? 'true' : undefined,
                'data-align': nearLeft ? 'left' : undefined,
                role: 'status',
              },
              h('div', { className: 'dshpet-tips-head' }, t('task.title')),
              tasks.slice(0, 4).map((task) => {
                const mark = markOf(task, petState);
                const title = task.title === '' ? t('task.untitled') : task.title;
                return h(
                  'div',
                  { key: task.id, className: 'dshpet-tip-row' },
                  h('span', { className: 'dshpet-mark', 'data-mark': mark, 'aria-hidden': 'true' }, markGlyph(mark)),
                  h('span', { className: 'dshpet-tip-name', title: title }, title),
                  h('span', { className: 'dshpet-tip-state', 'data-mark': mark }, stateLabel(task, t)),
                );
              }),
              tasks.length > 4
                ? h('div', { className: 'dshpet-tips-more' }, t('task.more', { count: tasks.length - 4 }))
                : null,
            )
          : null;

      const panel = h(
        'div',
        {
          className: 'dshpet-panel',
          role: 'dialog',
          'aria-label': t('picker.title'),
          'data-below': panelTop ? 'true' : undefined,
          'data-align': nearLeft ? 'left' : undefined,
        },
        h(
          'div',
          { className: 'dshpet-panel-head' },
          h('span', { className: 'dshpet-panel-title' }, t('picker.title')),
          h(
            'button',
            {
              type: 'button',
              className: 'dshpet-close',
              onClick: () => setOpen(false),
              'aria-label': t('picker.close'),
            },
            '\u00d7',
          ),
        ),
        h(
          'div',
          { className: 'dshpet-grid' },
          PETS.map((entry) =>
            h(
              'button',
              {
                key: entry.id,
                type: 'button',
                className: 'dshpet-item',
                'data-selected': pet === entry.id ? 'true' : undefined,
                'aria-pressed': pet === entry.id,
                onClick: () => choose(entry.id),
              },
              h(PixelSprite, { pet: entry.id, size: 40 }),
              h('span', { className: 'dshpet-item-name' }, t(entry.nameKey)),
            ),
          ),
        ),
        h(
          'div',
          { className: 'dshpet-panel-foot' },
          h('span', { className: 'dshpet-hint' }, t('picker.hint')),
          h('button', { type: 'button', className: 'dshpet-reset', onClick: resetPosition }, t('action.reset')),
        ),
      );

      const rootStyle =
        position === null
          ? undefined
          : { left: String(position.x) + 'px', top: String(position.y) + 'px', right: 'auto', bottom: 'auto' };

      return h(
        'div',
        {
          className: 'dshpet-root',
          'data-state': petState,
          'data-dragging': dragging ? 'true' : undefined,
          'data-pill-left': position !== null && position.x < 240 ? 'true' : undefined,
          ref: rootRef,
          style: rootStyle,
        },
        h('style', null, CSS),
        tips,
        open ? panel : null,
        h(
          'button',
          {
            type: 'button',
            className: 'dshpet-button',
            'aria-haspopup': 'dialog',
            'aria-expanded': open,
            'aria-label': t('action.toggle') + ' \u2014 ' + pillState,
            onMouseEnter: () => setHovered(true),
            onMouseLeave: () => setHovered(false),
            onFocus: () => setHovered(true),
            onBlur: () => setHovered(false),
            onPointerDown: onPointerDown,
            onPointerMove: onPointerMove,
            onPointerUp: onPointerUp,
            onPointerCancel: onPointerCancel,
            onKeyDown: (event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                setOpen((value) => !value);
              }
            },
          },
          open ? null : bubble,
          h(
            'span',
            { className: 'dshpet-figure' },
            h('span', { className: 'dshpet-shadow', 'aria-hidden': 'true' }),
            h(PixelSprite, { pet: pet, size: 84, working: petState === 'working' }),
            petState === 'done'
              ? h('span', { className: 'dshpet-spark dshpet-spark-a', 'aria-hidden': 'true' }, '\u2726')
              : null,
            petState === 'done'
              ? h('span', { className: 'dshpet-spark dshpet-spark-b', 'aria-hidden': 'true' }, '\u2726')
              : null,
          ),
        ),
      );
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { zh: ZH, en: EN }), 'dsh-pet: dictionaries');
        ctx.effect(
          () =>
            ctx.slots.inject('shell.overlay', () =>
              ctx.slots.register(
                {
                  name: 'shell.overlay',
                  id: 'dsh.pet',
                  order: 40,
                  locale: NS,
                },
                PetOverlay,
              ),
            ),
          'dsh-pet: overlay entry',
        );
      },
    };
  },
});
