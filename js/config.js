// 所有可調的數值和資料表。距離公尺、時間秒；NET、MATCH 是毫秒。
// 【定】＝使用者決定，不可自行更改；其餘是建議值，可以調。規則見 docs/規格.md
export const VERSION = '1';             // 連線版本：協定或規則改了就加一，兩邊不同會請玩家重新整理

/* ================= 物品：加新食材、新工具、怪材料，只要改這張表 =================
 * type：food 食材、odd 怪材料、tool 工具、vessel 裝東西的
 * food：cut＝可切可拍；any＝生的熟的都算對（麵包、起司）
 * 食材什麼時候開放由料理推算；工具什麼時候出現看下面的 ZONES
 * tool：{ cut 結果, time 按住幾秒（0＝一下）, targets 可對準的容器, verb 按鈕文字, fx 特效代號,
 *         side 連旁邊幾格一起, breaks 會弄斷的東西, heat 會加熱, paint 會染色 }
 * odd：加進料理時客人的反應 { react 代號, time 持續秒數 }。出餐比對時一律忽略；工具也可以有（磚頭）
 * max：能裝幾份；count：全店總數，壞了會補；home：原位（layout 的格子；分區工具的原位由 layout 自動算） */
export const KINDS = {
  lettuce: { name: '蔬菜', type: 'food', cut: true },
  tomato: { name: '番茄', type: 'food', cut: true },
  potato: { name: '馬鈴薯', type: 'food', cut: true, mash: '薯泥' },
  chicken: { name: '雞肉', type: 'food', cut: true, meat: true },
  patty: { name: '肉排', type: 'food', meat: true },
  beef: { name: '牛排', type: 'food', cut: true, meat: true, bits: '牛肉' },
  bun: { name: '麵包', type: 'food', any: true },
  cheese: { name: '起司', type: 'food', any: true },

  cement: { name: '水泥', type: 'odd', odd: { react: 'stone', time: 4 } },

  knife: { name: '刀', type: 'tool', count: 2, home: ['i1', 'i7'], tool: { cut: 'chopped', time: 1.2, targets: ['board'], verb: '切', fx: 'slice' } },
  board: { name: '菜板', type: 'vessel', max: 1, count: 3, home: ['i2', 'i3', 'i6'], tool: { cut: 'mashed', time: 0, targets: ['board'], verb: '拍扁', fx: 'slap' } },
  hammer: { name: '錘子', type: 'tool', count: 1, tool: { cut: 'mashed', time: .8, targets: ['board', 'bowl'], verb: '敲碎', fx: 'hammer' } },
  brick: { name: '磚頭', type: 'tool', count: 1, odd: { react: 'teeth', time: 4 }, tool: { cut: 'mashed', time: .8, targets: ['board', 'bowl'], verb: '拍碎', fx: 'brick' } },
  drill: { name: '電鑽', type: 'tool', count: 1, tool: { cut: 'chopped', time: .5, targets: ['board', 'bowl'], verb: '鑽碎', fx: 'drill' } },
  rammer: { name: '砸地機', type: 'tool', count: 1, tool: { cut: 'mashed', time: 0, targets: ['board', 'bowl'], verb: '砸爛', fx: 'ram', side: true } },
  chainsaw: { name: '電鋸', type: 'tool', count: 1, tool: { cut: 'chopped', time: .4, targets: ['board'], verb: '鋸開', fx: 'saw', breaks: 'board' } },
  torch: { name: '噴火槍', type: 'tool', count: 1, tool: { heat: true, verb: '烤', fx: 'flame' } },
  paint: { name: '油漆桶', type: 'tool', count: 1, tool: { paint: true, verb: '上漆', verb2: '潑', fx: 'paint' } },
  extinguisher: { name: '滅火器', type: 'tool', count: 1, home: ['hook'] },
  fence: { name: '圍欄', type: 'fence', count: 2 },

  pan: { name: '平底鍋', type: 'vessel', max: 1, count: 2, home: ['s1', 's2', 'g2', 'g3'], cook: 10 },
  pot: { name: '湯鍋', type: 'vessel', max: 3, count: 2, home: ['s3', 's4', 't2', 't3'], cook: 14 },
  plate: { name: '盤子', type: 'vessel', max: 6, count: 6, rack: 'rack_plate' },
  bowl: { name: '碗', type: 'vessel', max: 6, count: 6, rack: 'rack_bowl' },
};
/* ================= 廚房分區：照順序蓋，累計營業額到 at 就完工（不扣錢） =================
 * tools：施工時放在工地裡的怪工具和材料，完工後搬到工具角；gear：完工時多出來的廚具 */
export const ZONES = [
  { id: 'grill', name: '排餐區', at: 500, tools: ['hammer', 'brick', 'cement', 'paint'], gear: { pan: 2 } },
  { id: 'stew', name: '燉菜區', at: 1500, tools: ['drill', 'torch', 'rammer', 'chainsaw'], gear: { pot: 2 } },
];
export const BUILD_STEPS = 4;                                            // 工地外觀分幾段
/** 油漆顏色：每潑一次換下一個 */
export const PAINTS = [{ name: '紅色', hex: '#e5484d' }, { name: '藍色', hex: '#3b82f6' }, { name: '黃色', hex: '#facc15' }, { name: '綠色', hex: '#34c26b' }, { name: '紫色', hex: '#a855f7' }, { name: '粉紅色', hex: '#f472b6' }];

/* ================= 料理【定】10 種：[食材, 切法, 熟度] ================= */
const W = 'whole', C = 'chopped', M = 'mashed', R = 'raw', K = 'cooked';
export const DISHES = [
  { id: 'salad', name: '沙拉', ware: 'plate', at: 0, price: 15, parts: [['lettuce', C, R], ['tomato', C, R], ['chicken', C, K]] },
  { id: 'tomato_soup', name: '番茄濃湯', ware: 'bowl', at: 30, price: 15, parts: [['tomato', M, K]] },
  { id: 'burger', name: '漢堡', ware: 'plate', at: 80, price: 25, parts: [['bun', W, R], ['patty', W, K], ['lettuce', C, R]] },
  { id: 'veg_soup', name: '蔬菜湯', ware: 'bowl', at: 160, price: 28, parts: [['lettuce', C, K], ['potato', C, K]] },
  { id: 'cheeseburger', name: '起司漢堡', ware: 'plate', at: 300, price: 35, parts: [['bun', W, R], ['patty', W, K], ['lettuce', C, R], ['cheese', W, R]] },
  { id: 'chicken_plate', name: '雞排餐', ware: 'plate', at: 500, price: 45, parts: [['chicken', W, K], ['potato', M, K]] },
  { id: 'steak_plate', name: '牛排餐', ware: 'plate', at: 800, price: 60, parts: [['beef', W, K], ['potato', M, K]] },
  { id: 'chicken_stew', name: '雞肉燉菜', ware: 'bowl', at: 1500, price: 75, parts: [['chicken', C, K], ['potato', C, K], ['lettuce', C, K]] },
  { id: 'beef_stew', name: '番茄燉牛肉', ware: 'bowl', at: 2200, price: 90, parts: [['beef', C, K], ['tomato', M, K]] },
  { id: 'double_burger', name: '豪華雙層漢堡', ware: 'plate', at: 1100, price: 120, parts: [['bun', W, R], ['patty', W, K], ['patty', W, K], ['cheese', W, R], ['lettuce', C, R], ['tomato', C, R]] },
];

/* ================= 玩法數值 ================= */
export const HEAT = { burn: 20, smoke: 6, fire: 12 };                    // 熟了多久焦、焦之前多久開始冒煙、焦了多久起火
export const TORCH = { cook: 4, burn: 5, fire: 4 };                      // 噴火槍：幾秒熟、再幾秒焦、再幾秒起火
export const FIRE = { spread: 10, max: 6, out: 1.5, regrow: .5, push: 1.0, pushEvery: .6, kick: .45 }; // out＝噴幾秒滅；regrow＝沒人噴時每秒恢復多少；push＝離多近會被彈開
export const WASH = 1.5, RESTOCK = 3, LOST = 5;                          // 洗盤、補貨、廚具回原位
export const MOVE = { r: .22, walk: 3, dash: 6.5, dashTime: .25, dashWait: .8, eye: 1.6, reach: 1.9, slack: .6 }; // slack＝房主容許的距離誤差
export const THROW = { g: 9.8, min: 3, more: 6.5, up: 1.4, from: .35, catchR: .5, hitR: .34, kick: .42, power: 1 }; // 速度＝min＋more×蓄力；power＝幾秒蓄滿
export const FENCE = { w: 1, d: .12, h: .88, ahead: .62 };
export const ROB_SAFE = 1;                                               // 剛被搶走後多久不能再被搶
export const PAINT_TIME = 6;
export const GUEST = { solo: 4, team: 6, first: 1, gap: [2.5, 6], speed: 1.8, eat: 6, bite: 1.5, looks: 8, newest: 3 }; // bite＝開吃多久後起反應；newest＝最新解鎖的料理被點的權重
export const LIMIT = { players: 6, loose: 40, cash: 1e9 };               // loose＝地上食材最多幾樣，超過就收掉最舊的
export const DT = 1 / 30;                                                // 模擬的固定步長

/* ================= 連線 ================= */
export const NET = {
  proto: 1, prefix: 'thortsui-kitchen-', max: LIMIT.players,
  ping: 1000, quiet: 4000, grace: 60000, slack: 10000, tick: 250,        // 心跳、多久沒消息算斷線、【定】等對方回來多久、訪客多等的緩衝
  dial: 15000, redial: 1200, hello: 8000, pending: 8,
  part: 12000, big: 512 * 1024,                                          // 大訊息切塊（字元）、組回來的上限
  pose: 50, diff: 66,                                                    // 位置快照、狀態差異的間隔
  guest: { msg: 1024, cast: 64, rate: 30, burst: 60, castRate: 40, castBurst: 80, strikes: 20, flood: 150 }, // 訪客資料的上限
};
/** 自由配對：公開槽位。名稱含版本號，不同版本碰不到 */
export const MATCH = { prefix: NET.prefix + 'm', slots: 8, ask: 4500, dial: 8000, tend: [8000, 20000], giveUp: 60000 };
export const ROOM_KEYS = { room: 'kitchenRoom', seat: 'kitchenSeat', shop: 'kitchenShop', sim: 'kitchenSim' }; // sessionStorage 的鍵名
export const SKINS = 6;
