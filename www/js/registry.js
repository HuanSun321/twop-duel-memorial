import { createPingPong } from './games/pingPong.js';
import { createAirHockey } from './games/airHockey.js';
import { createSpinnerWar } from './games/spinnerWar.js';
import { createSumo } from './games/sumo.js';
import { createTankBattle } from './games/tankBattle.js';
import { createSnakeDuel } from './games/snakeDuel.js';
import { createRedHands } from './games/redHands.js';
import { createTugOfWar } from './games/tugOfWar.js';
import { createPenaltyKicks } from './games/penaltyKicks.js';
import { createKnifeHit } from './games/knifeHit.js';
import { createWhackAMole } from './games/whackAMole.js';
import { createTicTacToe } from './games/ticTacToe.js';
import { createConnect4 } from './games/connect4.js';
import { createMemoryMatch } from './games/memoryMatch.js';
import { createDotsBoxes } from './games/dotsBoxes.js';
import { createMathDuel } from './games/mathDuel.js';

export const GAMES = [
  {
    id: 'pingPong',
    name: '乒乓球',
    category: 'action',
    tag: '先到 5 分',
    accent: '#18B87E',
    summary: '经典红蓝乒乓对战，球速随连击加快，挥拍还带旋球！',
    controls2p: '各自拖动本方球拍接球（电脑：红 A/D，蓝 ←/→）',
    controls1p: '拖动下方红拍接球，击败 AI 蓝拍',
    create: createPingPong
  },
  {
    id: 'airHockey',
    name: '桌上冰球',
    category: 'action',
    tag: '先到 5 分',
    accent: '#38BDF8',
    summary: '自由滑动推击冰球，利用速度反弹攻破对手球门！',
    controls2p: '在各自半区自由拖动推板（电脑：WASD / 方向键）',
    controls1p: '在下半区拖动红板守门并大力抽射',
    create: createAirHockey
  },
  {
    id: 'spinnerWar',
    name: '陀螺大战',
    category: 'action',
    tag: '三局两胜',
    accent: '#F59E0B',
    summary: '场地不断缩小，拖动陀螺猛撞对手将其击飞出圈！',
    controls2p: '按住拖动控制陀螺走位（电脑：WASD / 方向键）',
    controls1p: '拖动红陀螺撞击蓝陀螺，别掉出黄圈',
    create: createSpinnerWar
  },
  {
    id: 'sumo',
    name: '相扑推人',
    category: 'action',
    tag: '先赢 3 局',
    accent: '#D99B52',
    summary: '力士自动旋转，抓住箭头对准对手的一瞬间按住猛冲！',
    controls2p: '按住本方区域冲锋，松开换向旋转（电脑：空格 / 回车）',
    controls1p: '看准箭头方向按住冲撞，将对手推出土俵',
    create: createSumo
  },
  {
    id: 'tankBattle',
    name: '坦克大战',
    category: 'action',
    tag: '先到 5 杀',
    accent: '#4B6345',
    summary: '炮弹可反弹 2 次！巧用掩体和随机护盾/连射道具。',
    controls2p: '各用摇杆移动+开火键射击（电脑：WASD+空格 / 方向键+回车）',
    controls1p: '左下摇杆走位，右下按钮发射炮弹',
    create: createTankBattle
  },
  {
    id: 'snakeDuel',
    name: '双人贪吃蛇',
    category: 'action',
    tag: '先赢 3 局',
    accent: '#22C55E',
    summary: '抢吃红苹果与金苹果变长，躲开墙壁与对方蛇身！',
    controls2p: '点击各自边缘的左转/右转按钮（电脑：A/D 与 ←/→）',
    controls1p: '点击下方左转/右转控制红蛇，存活到最后',
    create: createSnakeDuel
  },
  {
    id: 'redHands',
    name: '打手背',
    category: 'action',
    tag: '先中 5 下',
    accent: '#FB7185',
    summary: '拼手速与反应！攻方点击拍打，守方点击闪避，躲 3 次会定身。',
    controls2p: '各自点击本方半区进攻或闪避（电脑：空格 / 回车）',
    controls1p: '攻时抢先点击拍打，守时抓准时机闪避',
    create: createRedHands
  },
  {
    id: 'tugOfWar',
    name: '拔河大作战',
    category: 'action',
    tag: '三局两胜',
    accent: '#FACC15',
    summary: '疯狂连点拉绳！亮起 2× 双倍拉力时就是翻盘好机会。',
    controls2p: '各自疯狂点击本方半区拉绳（电脑：空格 / 回车）',
    controls1p: '快速连点下半区，把彩旗拉到己方底线',
    create: createTugOfWar
  },
  {
    id: 'penaltyKicks',
    name: '点球大战',
    category: 'sports',
    tag: '5 轮+加赛',
    accent: '#1FA155',
    summary: '轮流踢点球与守门！5 轮决胜负，平局进入突然死亡。',
    controls2p: '踢球方点下半场定角度射门，守门方拖动上半场门将扑救',
    controls1p: '射门时抓准箭头时机点击，扑救时左右拖动门将',
    create: createPenaltyKicks
  },
  {
    id: 'knifeHit',
    name: '见缝插针',
    category: 'sports',
    tag: '10 刀制胜',
    accent: '#A855F7',
    summary: '向变速旋转的木桩投掷飞刀，撞到已有飞刀会损失生命！',
    controls2p: '各自点击本方区域投掷飞刀（电脑：空格 / 回车）',
    controls1p: '看准空隙点击下半场飞刀插入木桩',
    create: createKnifeHit
  },
  {
    id: 'whackAMole',
    name: '打地鼠',
    category: 'sports',
    tag: '30 秒限时',
    accent: '#47B85B',
    summary: '同步公平双洞盘！普通 +1，皇冠 +3，千万别打炸弹 -2。',
    controls2p: '各自直接点击本方区域冒出的地鼠',
    controls1p: '在 30 秒内比 AI 敲中更多高分地鼠',
    create: createWhackAMole
  },
  {
    id: 'ticTacToe',
    name: '井字棋',
    category: 'board',
    tag: '先赢 2 局',
    accent: '#6366F1',
    summary: '经典 3×3 三连棋，轮流先手，困难 AI 绝不认输！',
    controls2p: '红蓝双方轮流点击空格落子',
    controls1p: '你执红方 ✕，挑战不同难度的蓝方 ◯',
    create: createTicTacToe
  },
  {
    id: 'connect4',
    name: '四子棋',
    category: 'board',
    tag: '一局定胜',
    accent: '#2563EB',
    summary: '经典 7×6 重力投子，横竖斜率先连成 4 子即胜！',
    controls2p: '轮流点击任意一列投放棋子',
    controls1p: '红方先行，试试能否赢过困难 Alpha-Beta AI',
    create: createConnect4
  },
  {
    id: 'memoryMatch',
    name: '翻牌记忆',
    category: 'board',
    tag: '共 10 对',
    accent: '#7C3AED',
    summary: '考验瞬时记忆！翻出相同图案得 1 分并获得连续翻牌权。',
    controls2p: '轮流每次翻开两张卡牌寻找配对',
    controls1p: '记住卡牌位置，比 AI 配对更多组合',
    create: createMemoryMatch
  },
  {
    id: 'dotsBoxes',
    name: '点格棋',
    category: 'board',
    tag: '共 16 格',
    accent: '#EC4899',
    summary: '轮流连线点阵，封住方格第 4 条边就占地得分并再走一步！',
    controls2p: '点击任意虚线连接相邻圆点',
    controls1p: '尽量不要提前帮 AI 留出三条边的方格',
    create: createDotsBoxes
  },
  {
    id: 'mathDuel',
    name: '速算大比拼',
    category: 'board',
    tag: '先到 7 分',
    accent: '#0F766E',
    summary: '面对面同步抢答四则运算！答错冷却 1.2 秒，手快还要算得准。',
    controls2p: '各自在 3 个答案中抢点（电脑：红 1/2/3，蓝 7/8/9）',
    controls1p: '赶在 AI 之前点出正确答案',
    create: createMathDuel
  }
];

export const GAME_MAP = Object.fromEntries(GAMES.map((g) => [g.id, g]));
