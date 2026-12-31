// 每個成品的做法。座標是素材庫原檔的公尺（Y 朝上、正面 +Z）；m 是最後的縮放和旋轉，之後自動把原點移到底部中心。
// keep(g)：回傳 true 才留下該零件；g 有 mat、lo、hi、tris、bone。
import * as H from './handmade.mjs';
import {lin} from './lib.mjs';
const w = (g, k) => g.hi[k] - g.lo[k], inside = (g, a, b) => g.lo.every((v, k) => v >= a[k]) && g.hi.every((v, k) => v <= b[k]);
const K = 'mod_kitchen/mod_kitchen_', one = (src, keep, o = {}) => ({parts: [{src, keep, ...o}]});
const FOOD = {hand: 1, tris: 2800}, HAND = {hand: 1, tris: 2950}, SCENE = {tris: 7900};
const ren = (a, b) => g => g.mat === a ? b : g.mat;
const cabinet = g => !(g.lo[1] >= .895 || inside(g, [-.49, .11, .02], [.49, .86, .6]) && w(g, 0) < .7); // 拿掉檯面上的東西，和關著的櫃子裡看不到的東西

export const R = {
  // ---- 食材 ----
  lettuce_whole: {...FOOD, label: '蔬菜（整顆）', ...one('food_sweet/fs_cabbage', g => !(g.tris === 756 && g.lo[1] > .0175 && g.lo[0] > -.0708), {mat: g => g.mat === 'leaf' ? 'food' : 'stem'}), rewrap: 1, m: {s: 1.05}, cook: ['#8c9445', '#2c2620']},
  tomato_whole: {...FOOD, label: '番茄（整顆）', ...one('food_sweet/fs_tomato', g => g.mat === 'leaf' ? g.lo[1] > .05 : g.lo[0] < -.06, {mat: ren('gloss', 'food')}), m: {s: 1.35}, cook: ['#a8441f', '#2c1d18']},
  potato_whole: {...FOOD, label: '馬鈴薯（整顆）', ...one('fruit/fruit_potato_sack', g => g.mat === 'food' && inside(g, [0, -.01, .055], [.085, .055, .125]) && (g.tris === 320 || [.0435, .0245, .089].reduce((a, c, k) => a + (((g.lo[k] + g.hi[k]) / 2 - c) / [.0345, .0245, .028][k]) ** 2, 0) < 1.2)), m: {s: 1.6}, cook: ['#c98f3f', '#2e251d']},
  chicken_whole: {...FOOD, label: '雞胸（整塊）', ...one('meat_sea/meat_sea_chicken_cuts', g => g.mat === 'gloss' && g.tris > 1000 && inside(g, [-.2, 0, 0], [0, .06, .11]), {mat: () => 'food'}), m: {s: 1.02}, cook: ['#c07f3c', '#2e221a']},
  beef_whole: {...FOOD, label: '牛排（整塊）', ...one('state_food/state_food_steak_raw', g => g.mat === 'gloss' || g.mat === 'clay', {mat: g => g.mat === 'clay' ? 'fat' : 'food'}), m: {s: .9}, post: H.soften, cook: ['#7c4e31', '#2b201b'], note: '材質 food 是瘦肉、fat 是油脂，兩個都要套色。'},
  ...Object.fromEntries([['lettuce', '蔬菜', '#8c9445', '#2c2620', .75], ['tomato', '番茄', '#a8441f', '#2c1d18', .38], ['potato', '馬鈴薯', '#d9a548', '#2e251d', .75], ['chicken', '雞肉', '#c07f3c', '#2e221a', .5], ['beef', '牛肉', '#7c4e31', '#2b201b', .45]].flatMap(([k, n, c, b, r]) => [
    [k + '_chopped', {...FOOD, label: n + '碎', gen: H.chopped[k], ...(k === 'beef' ? {post: H.soften} : {}), mats: {food: {rough: r}}, cook: [c, b]}],
    [k + '_mashed', {...FOOD, label: n + '泥', gen: H.mashed[k], ...(k === 'beef' ? {post: H.soften} : {}), mats: {food: {rough: r * .85}}, cook: [c, b]}]])),
  patty: {...FOOD, label: '肉排（生）', gen: H.patty, mats: {food: {rough: .6}}, cook: ['#6e4128', '#2a1f1a']},
  bun_top: {...FOOD, label: '漢堡麵包上片', ...one('food_meal/fm_hamburger', g => g.mat === 'bread' ? g.lo[1] > .05 : g.lo[1] > .065, {mat: g => g.mat === 'bread' ? 'food' : 'seed'}), m: {s: 1.38}, cook: ['#b87838', '#30241b']},
  bun_bottom: {...FOOD, label: '漢堡麵包下片', ...one('food_meal/fm_hamburger', g => g.mat === 'bread' && g.lo[1] < .01, {mat: () => 'food'}), m: {s: 1.38}, cook: ['#b87838', '#30241b']},
  bun_whole: {...FOOD, label: '漢堡麵包（上下合起）', parts: [{src: 'food_meal/fm_hamburger', keep: g => g.mat === 'bread' && g.lo[1] < .01, mat: () => 'food'}, {src: 'food_meal/fm_hamburger', keep: g => g.mat === 'bread' ? g.lo[1] > .05 : g.lo[1] > .065, mat: g => g.mat === 'bread' ? 'food' : 'seed', m: {t: [0, -.041, 0]}}], m: {s: 1.38}, cook: ['#b87838', '#30241b'], note: '拿在手上或放箱子裡用；組漢堡時用 bun_top、bun_bottom。'},
  cheese_slice: {...FOOD, label: '起司片', gen: H.cheese, mats: {food: {rough: .45}}, cook: ['#e39a26', '#33251a']},

  // ---- 廚具 ----
  knife: {...HAND, label: '中式菜刀', ...one('kitchen/ki_cleaver'), m: {s: 1.15, basis: [[0, 0, -1], [-1, 0, 0], [0, 1, 0]]}, nodes: {grip: [0, .055, 0], edge: [-.05, .22, 0]}, note: '平放：刀柄朝 +X、刀刃朝 +Z。grip 是握把中心，edge 是刀刃中央。'},
  board: {...HAND, label: '菜板', ...one('kitchen/ki_cutting_board', g => g.mat === 'wood'), m: {s: 1.15}, nodes: {top: [0, .0235, 0]}, note: 'top 是板面中央，食物放這裡。'},
  board_half: {...HAND, label: '鋸斷的半塊菜板', ...one('kitchen/ki_cutting_board', g => g.mat === 'wood'), post: H.sawHalf, mats: {cut: {rough: .9}}, m: {s: 1.15}, pivot: [0, 0], note: '鋸口朝 +X。原點在鋸線上（原本菜板的中心），所以放在 board 同位置就對得上；scale.x = -1 就是另一半。'},
  pan: {...HAND, label: '平底鍋', ...one('kitchen/ki_frying_pan', g => g.mat === 'metal' || g.mat === 'plastic'), m: {s: 1.15}, pivot: [-.097, 0], nodes: {inside: [-.097, .008, 0], grip: [.165, .058, 0]}, extra: {innerRadius: .125}, note: '原點在鍋身中心（不是含把手的中心），直接放爐口。inside 是鍋底中央。'},
  pot: {...HAND, label: '雙耳湯鍋', ...one('kitchen/ki_stock_pot', g => g.lo[1] < .17), pivot: [0, 0], nodes: {inside: [0, .012, 0], rim: [0, .17, 0]}, extra: {innerRadius: .125}, note: '拿掉鍋蓋。inside 是鍋底，rim 是鍋口高度；湯面可放在兩者之間。耳朵在 ±X。'},
  extinguisher: {...HAND, label: '滅火器', ...one('wear_tool/wt_extinguisher'), pivot: [.018, 0], nodes: {grip: [.05, .5, 0], nozzle: [-.082, .11, 0]}, note: '壓把朝 +X，噴管在 -X 側。nozzle 是噴管末端。'},
  plate: {...HAND, label: '盤子', ...one('kitchen/ki_plate', g => g.tris === 1292 && g.lo[1] > .009 && g.hi[1] < .036 || g.tris === 456 && g.lo[1] > .025 && g.hi[1] < .036, {clean: g => g.tris === 1292 && '#e6e0d3'}), m: {s: 1.1}, nodes: {top: [0, .021, 0]}, note: '單一個空盤，白底藍邊。top 是盤面中央；疊放時每個往上 .012。'},
  bowl: {...HAND, label: '碗', ...one('kitchen/ki_rice_bowl', g => g.mat === 'gloss'), m: {s: 1.5}, nodes: {inside: [0, .012, 0], rim: [0, .062, 0], fill: [0, .026, 0]}, extra: {innerRadius: .088, fillScale: .72}, note: '空碗。inside 是碗底，rim 是碗口高度。碗底很窄，放碎或泥時請放在 fill 並縮成 fillScale 倍，才不會穿出碗外。'},

  // ---- 施工區 ----
  hammer: {...HAND, label: '鐵鎚', ...one('wear_tool/wt_hammer'), m: {s: 1.2, basis: [[0, 0, -1], [-1, 0, 0], [0, 1, 0]]}, nodes: {grip: [-.01, .05, 0], head: [-.08, .306, 0]}, note: '平放：握柄朝 +X，敲擊面朝 +Z。head 是敲擊面中心。'},
  drill: {...HAND, label: '電鑽', ...one('wear_tool/wt_drill'), m: {s: 1.25, r: [0, 180, 0]}, nodes: {grip: [.075, .11, 0], tip: [-.14, .185, 0]}, note: '直立，鑽頭朝 +X。tip 是鑽頭尖端。'},
  rammer: {...HAND, label: '砸地機（跳動夯實機）', ...one('construction/construction_rammer', g => !(g.hi[1] < .07 || g.lo[1] < .062 && g.hi[1] < .105)), m: {s: .85, r: [0, -90, 0]}, nodes: {grip_L: [.1, 1.035, -.53], grip_R: [-.1, 1.035, -.53], foot: [0, .085, .02]}, note: '拉桿朝 +X（人站的那側），雙手握 grip_L、grip_R；foot 是底板中心。'},
  cement_scoop: {...HAND, label: '一份水泥', gen: H.cement, mats: {food: {rough: .95}}, note: '放進盤、碗、鍋裡的樣子，大小和各種泥相同。'},
  fence: {...HAND, label: '施工圍欄', ...one('street/st_barricade'), m: {s: [.656, .72, .72]}, nodes: {grip_L: [-.45, .87, .15], grip_R: [.45, .87, .15]}, note: '一段 1 公尺寬，可並排。警示燈是材質 glow。'},
  brick: {...HAND, label: '磚頭', ...one('street/st_brick_pile', g => g.mat === 'brick' && inside(g, [-.74, .47, -.5], [-.51, .55, -.38])), note: '一塊，長邊沿 X。'},
  chainsaw: {...HAND, label: '電鋸', ...one('machine/machine_chainsaw', g => g.mat !== 'wood', {proxy: g => g.mat === 'metal' && g.tris > 50 && g.hi[0] < .02 && w(g, 0) < .05}), m: {s: .95, r: [0, 180, 0]}, nodes: {grip: [.34, .2, -.007], grip_front: [.08, .32, 0], tip: [-.39, .105, .013]}, note: '鋸條朝 +X。grip 是後把手、grip_front 是前把手、tip 是鋸條尖端。'},
  torch: {...HAND, label: '噴火槍', ...one('tool_hand/tool_hand_blow_torch', g => !g.mat.startsWith('ink')), m: {s: 1.25, r: [0, 180, 0]}, nodes: {grip: [.056, .09, 0], nozzle: [-.037, .272, 0]}, note: '直立，噴嘴朝 +X 並往上斜約 33 度。火焰沒有附（由程式畫），從 nozzle 噴出。'},
  paint: {...HAND, label: '油漆桶', ...one('wear_tool/wt_paint_brush', g => g.hi[0] < .05 && g.mat !== 'wood', {mat: ren('gloss', 'paint_color'), white: 'paint_color'}), mats: {paint_color: {rough: .25, color: lin('#2f8fc4')}}, m: {s: 1.15}, pivot: [-.062, -.041], nodes: {surface: [-.062, .163, -.041]}, note: '漆面和流下來的漆是材質 paint_color（白底），複製材質後設 color 就換色，預設藍色。'},
  cement_bag: {...SCENE, label: '水泥袋', parts: [{src: 'street/st_cement_bags', keep: g => g.mat === 'paper' && g.lo[0] > -.1 && g.lo[2] > -.3 && g.hi[2] < .18 && g.lo[1] > .31}, {src: 'street/st_cement_bags', keep: g => g.mat === 'concrete', m: {t: [-.2, .318, .02]}}], m: {s: .85}, nodes: {take: [.24, .42, .47]}, note: '兩包疊著，前面一堆散開的水泥粉。take 是拿水泥的位置。'},
  site_floor: {...SCENE, label: '施工區地面', gen: H.siteFloor, mats: {dirt: {rough: .95}, tile: {rough: .45}}, extra: {top: .09}, note: '2×2 公尺，和地板模組同大小、同高（.09）；中間露出泥土，周圍是裂開的磁磚。'},
  cone: {...SCENE, label: '三角錐', ...one('street/st_traffic_cone'), m: {s: .8}},
  brick_pile: {...SCENE, label: '磚塊堆', parts: [{src: 'street/st_brick_pile', keep: g => g.mat === 'brick' && g.hi[0] < -.05 && g.hi[2] < -.01 && g.lo[1] > .33}, {src: 'street/st_brick_pile', keep: g => g.mat === 'brick' && g.lo[0] > .2 && g.lo[1] < .05, m: {t: [-.62, .338, -.12]}}]},
  wheelbarrow: {...SCENE, label: '手推車（裝沙土）', ...one('street/st_wheelbarrow'), m: {s: .75}, note: '裝飾用，車頭朝 +X。'},
  site_sign: {...SCENE, label: '施工中告示牌', ...one('sign_flag/sign_flag_bow')},

  tool_rack: {...SCENE, label: '工具角', gen: H.toolRack, tex: {wood: 'street/st_crate'}, mats: {board: {rough: .8}, metal: {rough: .4, metal: .8}}, nodes: {slot_chainsaw: [-.72, .845, .12], slot_drill: [.27, .845, .12], slot_torch: [.02, .845, -.12], slot_paint: [-.19, .845, .1], slot_hammer: [-.95, .845, -.16], slot_brick: [-.45, .845, -.18], slot_cement_bag: [-.62, .145, 0], slot_rammer: [.84, .1, 0]}, note: '寬 2.4 公尺，靠牆放，正面 +Z。slot_<kind> 是每樣工具的底部位置（原點直接放上去）；水泥袋在下層。'},
  counter_frame: {...SCENE, label: '檯面骨架（施工中 1）', gen: H.counterFrame, tex: {wood: 'street/st_crate'}, mats: {metal: {rough: .4, metal: .8}}, extra: {top: .92}, note: '只有木骨架和半片底板，占地和 counter 相同。'},
  counter_half: {...SCENE, label: '檯面半成品（施工中 2）', ...one(K + 'ct_doors', g => !/^door/.test(g.bone) && cabinet(g), {tone: '#d9bd8c'}), extra: {top: .9}, note: '櫃體有了，還沒裝門、沒上色。'},
  stove_frame: {...SCENE, label: '爐台骨架（施工中 1）', gen: H.stoveFrame, tex: {wood: 'street/st_crate'}, mats: {metal_frame: {rough: .5, metal: .5}, pipe: {rough: .35, metal: .8}, burner: {rough: .6, metal: .3}}, extra: {top: .9}, note: '鐵架、銅管和兩個爐頭，占地和 stove 相同。'},
  stove_half: {...SCENE, label: '爐台半成品（施工中 2）', ...one(K + 'ct_stove', g => !g.mat.startsWith('ink') && g.bone !== 'oven' && g.lo[1] < .899 && !inside(g, [-.36, .28, .1], [.36, .5, .6]), {tone: '#c9c6bd'}), extra: {top: .9}, note: '爐體有了，還沒裝烤箱門和爐架、沒上色。'},
  dust_cover: {...SCENE, label: '防塵布（蓋在檯面上）', gen: H.dustCover, tex: {cloth: 'kitchen/ki_apron'}, note: '寬 2、高約 1.2 公尺，直接放在地上，像蓋著檯面；左右可接續，內部是空的。'},
  dust_curtain: {...SCENE, label: '防塵布幕（直掛）', gen: H.dustCurtain, tex: {cloth: 'kitchen/ki_apron', wood: 'street/st_crate'}, mats: {metal: {rough: .4, metal: .8}}, note: '寬 2、高 2.3 公尺，左右可接續，用來圍住還沒開工的區。完工動畫可把 scale.y 縮到 0 當作拉下。'},

  // ---- 場景 ----
  counter: {...SCENE, label: '流理台', ...one(K + 'ct_doors', cabinet), extra: {top: .9}, note: '寬 1 公尺，檯面高 .9。背面有矮擋板，靠牆放。'},
  counter_corner: {...SCENE, label: '流理台轉角', ...one(K + 'ct_corner', g => !(g.lo[1] >= .895 || inside(g, [.05, .11, .05], [.85, .87, .8]) && w(g, 0) < .7 && w(g, 1) < .6)), extra: {top: .9}, note: '靠牆的兩面是 -X、-Z。'},
  counter_drawers: {...SCENE, label: '流理台（抽屜）', ...one(K + 'ct_drawers', cabinet), extra: {top: .9}},
  island_mid: {...SCENE, label: '中島中段', ...one(K + 'is_mid', g => !(g.lo[1] >= .89 || inside(g, [-.48, .11, 0], [.48, .84, .42]))), extra: {top: .9}, note: '寬 1 公尺，左右可接續；抽屜在 +Z。'},
  island_end: {...SCENE, label: '中島端段', ...one(K + 'is_end', g => g.lo[1] < .89), extra: {top: .9}, note: '收尾的側面朝 +X；另一端轉 180 度。'},
  stove: {...SCENE, label: '四口爐台', ...one(K + 'ct_stove', g => !g.mat.startsWith('ink') && !inside(g, [-.2, .29, .1], [.2, .42, .5]) && !(g.hi[1] > .945 && g.lo[1] > .9 && g.hi[2] > .06)), nodes: {burner_1: [-.2, .94, .19], burner_2: [.2, .94, .19], burner_3: [-.2, .94, .46], burner_4: [.2, .94, .46]}, extra: {top: .94}, note: '爐火、壺和烤箱裡的菜都拿掉了，由程式畫。burner_1、2 是後排，3、4 是前排；前後距離只有 .27，鍋子直徑約 .3，前後同時放會稍微重疊，建議並排放兩座、每座用左右兩口。'},
  hood: {...SCENE, label: '排煙罩', ...one(K + 'up_hood'), extra: {mount: 1.7}, note: '貼牆，原點在底部；底部掛在離地約 1.7 公尺。'},
  sink: {...SCENE, label: '水槽', ...one(K + 'ct_sink', g => { if (g.mat === 'glass') return false; const x = Math.max(Math.abs(g.lo[0]), Math.abs(g.hi[0])); if (g.lo[1] >= .895) return x < .17; if (inside(g, [-.36, .6, .13], [.36, .9, .6])) return g.tris === 168; return !(inside(g, [-.49, .11, .02], [.49, .62, .6]) && w(g, 0) < .7); }), nodes: {water_out: [0, 1.13, .265], basin: [0, .675, .33]}, extra: {top: .9}, note: '水從 water_out 流到 basin（槽底）。'},
  fridge: {...SCENE, label: '對開冰箱', ...one(K + 'ct_fridge', g => !inside(g, [-.49, .13, .05], [.49, 2.32, .6])), note: '關著的樣子，高 2.4 公尺。'},
  fridge_open: {...SCENE, label: '冰箱（沒有門，看得到層架）', ...one(K + 'ct_fridge', g => !/^door/.test(g.bone) && !(g.bone !== 'freezer' && inside(g, [-.49, .72, .05], [.49, 2.32, .6]) && w(g, 0) < .7)), note: '和 fridge 同一台，把上面兩扇門和裡面的東西拿掉。'},
  crate: {...SCENE, label: '空木條箱', ...one('storage/storage_fruit_crate', g => g.mat === 'wood' && g.tris === 108), nodes: {inner_bottom: [0, .027, 0], inner_top: [0, .23, 0]}, extra: {inner: [.48, .31]}},
  crate_lettuce: {...SCENE, label: '木箱（蔬菜）', crate: 'lettuce_whole', rewrap: 1, each: 1500, scale: .92, at: [[-.125, .06, -.02, 20], [.12, .07, .02, 140], [0, .13, .03, 250]]},
  crate_tomato: {...SCENE, label: '木箱（番茄）', crate: 'tomato_whole', rewrap: 1, each: 660, scale: 1.12, at: grid(3, 3, .15, .1, .125, 3)},
  crate_potato: {...SCENE, label: '木箱（馬鈴薯）', crate: 'potato_whole', each: 230, at: [...grid(4, 3, .118, .1, .11, 5), ...grid(3, 2, .13, .11, .165, 8)]},
  crate_bun: {...SCENE, label: '木箱（麵包）', crate: 'bun_whole', each: 700, at: [...grid(3, 2, .155, .15, .12, 9), [-.07, .175, 0, 40], [.09, .175, .01, 200]]},
  rack_plate: {...SCENE, label: '盤碗架', ...one('kitchen/ki_dish_rack', g => g.lo[0] < -.25 || g.mat === 'metal' && g.hi[0] < .205 && !(g.lo[0] > .15 && w(g, 1) > .1 && w(g, 0) < .02 && g.lo[1] > .07) || g.mat === 'plastic' && w(g, 0) > .4), m: {s: 1.45}, nodes: Object.fromEntries([-.19, -.145, -.1, -.055, -.01, .035].map((x, i) => ['plate_' + (i + 1), [x, .04, 0]])), note: '空的瀝水架。plate_1～6 是盤子立著放的底部位置（盤子繞 Z 轉 90 度）；碗疊放在架子右半邊或旁邊。'},
  trash: {...SCENE, label: '腳踏垃圾桶', ...one('kitchen/ki_trash_can', g => !(g.mat === 'cloth' && g.tris < 200)), nodes: {inside: [0, .38, -.02]}, note: '蓋子開著，裡面是空的。'},
  bar: {...SCENE, label: '用餐櫃檯', ...one(K + 'ba_bar', g => g.lo[1] < 1.075 && !(g.hi[2] < -.11 && w(g, 0) < 1.5 && g.tris !== 256)), extra: {top: 1.08, shelf: .9}, note: '寬 2 公尺，客人在 +Z（有銅腳踏桿），廚房在 -Z（後面有 .9 高的不鏽鋼工作台）。'},
  bar_corner: {...SCENE, label: '用餐櫃檯轉角', ...one(K + 'ba_corner', g => g.lo[1] < 1.075), extra: {top: 1.08}},
  stool: {...SCENE, label: '吧檯椅', ...one(K + 'di_stools', g => g.lo[0] > .5), pivot: [.75, .68], nodes: {seat: [.75, .778, .68]}, note: 'seat 是坐面中央，高 .78。'},
  floor_tile: {...SCENE, label: '廚房地板（黑白格磚）', ...one(K + 'fl_check'), extra: {top: .09}, note: '2×2 公尺，可拼接。'},
  floor_quarry: {...SCENE, label: '廚房地板（紅缸磚）', ...one(K + 'fl_quarry'), extra: {top: .09}, note: '2×2 公尺，可拼接。'},
  floor_wood: {...SCENE, label: '用餐區木地板', ...one(K + 'fl_wood'), extra: {top: .09}, note: '2×2 公尺，可拼接。'},
  wall_tile: {...SCENE, label: '廚房磁磚牆', ...one(K + 'wt_wall'), note: '寬 2、高 3 公尺，正面 +Z。'},
  wall_tile_window: {...SCENE, label: '廚房窗牆', ...one(K + 'wt_window')},
  wall_tile_corner: {...SCENE, label: '廚房磁磚牆轉角', ...one(K + 'wt_corner')},
  wall_tile_door: {...SCENE, label: '廚房彈簧門牆', ...one(K + 'wt_door')},
  wall_tile_peg: {...SCENE, label: '掛鍋具的磁磚牆', ...one(K + 'wt_peg')},
  wall_brick: {...SCENE, label: '用餐區紅磚牆', ...one(K + 'wb_wall')},
  wall_brick_window: {...SCENE, label: '用餐區窗牆', ...one(K + 'wb_window')},
  wall_brick_menu: {...SCENE, label: '黑板菜單牆', ...one(K + 'wb_menu')},
  wall_brick_door: {...SCENE, label: '餐廳入口門牆', ...one(K + 'wb_door')},
  lamp: {...SCENE, label: '琺瑯吊燈', ...one(K + 'ce_lamp', g => w(g, 0) < .4 && g.lo[0] > -.2 && g.hi[0] < .2 && g.lo[1] < -.02), pivot: [0, 0], hang: 1, note: '原點在最頂端（接天花板的地方），往下掛。'},
  deco_shelf: {...SCENE, label: '牆上層板（植物與調味罐）', ...one(K + 'up_shelf'), note: '貼牆，背面在 -Z；原點在底部。'},
  deco_cupboard: {...SCENE, label: '玻璃門吊櫃', ...one(K + 'up_doors'), note: '貼牆，原點在底部，建議底部離地 1.5 公尺。'},
  deco_end: {...SCENE, label: '圓弧收尾層架（盆栽）', ...one(K + 'ct_end'), note: '接在流理台右端（+X 側是圓弧）。'},
};
function grid(nx, nz, dx, dz, y, seed) { const r = H.rng(seed), o = []; for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) o.push([(i - (nx - 1) / 2) * dx, y + r() * .015, (j - (nz - 1) / 2) * dz, r() * 360]); return o; }
