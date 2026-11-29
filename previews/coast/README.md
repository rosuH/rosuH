# rosuh.me 海岸构图预览

在此目录执行 `npm ci`，然后执行 `python3 -m http.server 4332 --bind 127.0.0.1`。打开 http://127.0.0.1:4332/ 。

空白处拖动可以环绕。隐藏文字后，滚轮或双指可以缩放。复位或双击恢复默认机位。键盘聚焦画布后可用方向键旋转，Home 复位。

前景取自 rosuh.me 公开首页，保留个人介绍、工作经历、项目、链接和字体。此本地静态预览保留明暗切换，省略原网页的光标和长按动画。

地形、岛屿、椰树、草和水面都是几何体。纹理来源：
- [Palm Tree Bark](https://polyhaven.com/a/palm_tree_bark)、[Aerial Beach 01](https://polyhaven.com/a/aerial_beach_01) 和 [Kloofendal 48d Partly Cloudy (Pure Sky)](https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky)，Poly Haven，CC0。
- 水面细纹来自 [Three.js Water 示例的法线贴图](https://threejs.org/examples/textures/waternormals.jpg)。
- IBM Plex Mono 来自原首页，SIL Open Font License。

午后水彩版使用同一个首页和机位。打开 http://127.0.0.1:4332/?style=watercolor 可预览；不带参数的地址保留原版。天空由上列 CC0 全景重新着色，纸纹和颜料纹理为本地生成。

水彩版右上角、明暗切换左边是背景音乐的像素喇叭图标：带声波表示正在播放，带叉表示已暂停。曲目是 Kevin MacLeod 的 [Bossa Antigua](https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1700069)（CC BY 4.0），完整录音 2 分钟，循环播放，首尾加了淡入淡出以便衔接，音量固定 40%。默认播放：打开页面时直接播放；浏览器拦截有声自动播放时，页面上第一次点按、拖动或按键就开始。点喇叭可以暂停，暂停只在本次打开期间有效。换曲只需改 `music.js` 的 `TRACK` 和页脚署名。

带 `listen` 参数的地址（如 `?style=watercolor&listen=bossa`）仍是三首 45 秒节选的试听面板，不加载背景音乐。

两种画风都有海风（`wind.js`）。平时只有轻微摇摆，每隔约 10–30 秒来一阵持续 4–8 秒的风：椰叶顺风飘起，迎风一侧掀起，小叶片抖动，树干和树冠略向下风倾斜，草地上有一道风带扫过，影子跟着叶子动。风从海面斜吹上岸，在默认机位里看是横向飘动。海浪成组变化，阵风时海面更碎、白浪更多；每 8.7 秒左右有一层薄水漫上沙滩再退回。系统开启“减少动态效果”时画面静止。

本地预览可从仓库根目录运行带 `no-store` 的服务（见 `.claude/launch.json`），避免浏览器缓存旧模块。
