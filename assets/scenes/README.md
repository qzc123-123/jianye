# 阅读场景素材

## 实时场景

书页、封面、桌面、窗框、书柜、灯具、杯子、木屋和海浪由 [Three.js 场景代码](../../src/space/) 绘制。可编辑文字在静止时由系统排版。翻页和移动镜头时，仅将当前可见字形及图像绘制到书页网格。封面书名直接取自本机打开的文档。

- 黄铜烛台和贝壳由 [建模脚本](../../scripts/desk-models.py) 在 Blender 4.5.3 中生成，分别导出为 `chamberstick.glb`、`scallop.glb`。重新导出时在项目根目录运行 `blender -b --factory-startup -P scripts/desk-models.py`。应用直接读取模型，无需安装 Blender。
- 桌面和天空的纹理使用 Poly Haven 提供的 [Natural Walnut Veneer](https://polyhaven.com/a/natural_walnut_veneer)、[Oak Veneer 01](https://polyhaven.com/a/oak_veneer_01) 和 [Ingwe Beach Sunny](https://polyhaven.com/a/ingwe_beach_sunny)，按 [CC0](https://polyhaven.com/license) 使用，转码为 `walnut.webp`、`oak.webp`、`sky.webp`。
- 雨声、炉火与风、海浪、海鸟和翻页声由 Sound 生成并转为 MP3。场景声按需载入，应用在设备上混音。
- 场景选择器的缩略图和官网 0.7 演示图均截自简页的实时渲染。截图中的《雨停以后》随公开版附送。

## 纹理生成记录

下列图像由 ImageGen 独立生成，转为 WebP 作为树木、书脊、远景等局部素材。雪花、雨滴、烛火、叶影和波浪单独绘制与更新。

### fir.webp （透明背景）

A single isolated, photorealistic snowy Norway spruce tree, entire crown and trunk, a tall narrow evergreen irregular asymmetrical conifer with naturally uneven spreading branches padded with deep soft fresh snow. Lifelike dark forest green needles visible between snow pillows, subtle intricate realistic branch detail. Isolated on fully transparent alpha, tall portrait format, tree extends from just below top edge to just above bottom edge. Matte overcast blue-hour north sky illumination, pale blue silver snow highlights, midnight blue green shadows. A botanical cutout texture for a high-end architectural 3D visualization. No ground or cast shadow, no floating flakes, no backdrop, no frame.

### spines.webp

Square full bleed, high resolution photographic albedo texture atlas for a photorealistic 3D library. A SINGLE ROW OF SIX very tall antique leather book spines filling the square edge to edge from top to bottom and side to side in strictly front-on orthographic view, each spine exactly one sixth width. All six books upright perfectly straight, adjacent with no gaps, identical heights and widths. Only the spines are in frame, no covers, no shelves, no top or bottom surfaces. Deep dyed oxblood, mahogany, almost-black spruce green, rich navy, warm brown, and umber. Extremely fine detailed aged calfskin, antique gilt botanical ornament engraving, embossed exquisite filigree, raised narrow binding bands and tooled gold leaf geometric motifs all different on each volume. A few very fine small Roman numerals. No titles or names, labels or words. Neutral soft even lighting, no cast shadows. Real materials, meticulous true leather detail, private rare books library.

### valley.webp

Wide 2.5:1 horizontal, extremely photorealistic nighttime alpine mountain skyline as a seamless panoramic far-distance sky texture for architectural visualization. Landscape photography. A winding midnight blue snowy valley, distant, forested mountains in multiple layers rising up at the edges. Slim snowy crags. A silvery luminous lowering moon veiled in icy night clouds at the upper left. Very far below, one or two pinpricks of amber village light with a faint glimmer emerging through the mist. Lower 1/3 is dark blue distant fir woodland under deep snow, middle third blue snow-crested mountains with light haze, upper third deep velvety indigo night clouded sky. Fine sharp natural texture. No close foreground, no structures in front of us, no windows, no text, no snow in the air. No people. Refined restrained realism.

### grove.webp

A very wide horizontal high resolution photographic environment texture of a distant mossy university garden and trees on a misty rainy autumn afternoon, seen from a second story library window but absolutely no window, indoor objects or frame in the image. A quiet rain-washed stone cloister with ivy covered arches on the far side of an English quad, tall deciduous trees with richly detailed late summer muted olive leaves, a few golden leaves, a dark bottle green lawn, distant stone towers disappearing in silver mist behind the leaves. One or two warm amber lit windows. High-end editorial analog photography, medium telephoto, soft daylight, exceptional atmospheric depth, extremely fine detail, serene, timeless, no people, cars, watermarks, no writing, no foreground glass, no rain streaks, no distinct droplets. Full bleed, 2.5:1 landscape.

## 兼容模式

以下三张环境图仅用于 WebGL 2 不可用时的降级显示。图像由 ImageGen 生成并转为 WebP。正文保留可编辑排版，天气与纸面光影独立绘制。

Use case: photorealistic-natural. Asset type: photographic background plate for a first-person immersive reading experience. Generate a SINGLE cinematic 16:10 wide, high resolution, edge-to-edge realistic photograph. A very intimate, stunningly beautiful place one longs to sit for hours. Reader's eye POV sitting close to a broad, deep, empty writing desk. Look slightly down, you can see both the world just beyond and the detailed texture of the table. Carefully art-directed analog still life, natural 35mm lens, editorial travel photography, subtle film grain, very tactile, very real, lovely restrained contrast and colors, calm, no distracting digital sharpness. Intentional composition very important: desk surface covers bottom 62% of image extending OUT of frame on left, right and bottom. Across the entire UPPER 38% a clear layered vista. All visual storytelling must be concentrated above the tabletop or on the FAR LEFT and RIGHT EDGES. An entirely EMPTY stretch of continuous tabletop between x=16% and x=84% from the back to the front edge, as we will place a real interactive book over that area later. Keep table level and front on, horizontal far edge. Physical depth, soft cast shadows, exquisite believable ambient lighting. No humans, hands, animals, open books, screens, text, logos, watermarks, lettering or graphics. This is a real photographic place, no mockup.

## winter.webp

Midwinter evening in a quiet, cozy dark timber mountain cabin beside an enormous picture window. Inside feels VERY warm and sheltered: a beautiful glowing vintage brass desk lamp with a small warm amber pleated linen conical lampshade, ENTIRELY AT EXTREME LEFT in the first 16% of the image, big in the frame and slightly cropped on the left, slender brass stem to the left edge and antique round brass foot sitting on the desk. This lamp is on, throwing honey buttery golden light across the grain of a rich walnut wooden desk. Rightmost 13% of image, on the desk, a single dark forest green ceramic mug with hot coffee on a round coaster. Outside is true winter magic: a wide picture window fills the top, a cold cobalt blue hour vista of heavily snowbound fir trees in a thick snowstorm, mounds of fresh white snow on the far window ledge, a tiny lonely wooden chalet with a few glowing golden windows set far away below snowy mountain silhouettes in the upper middle. Softly luminous snowflakes against deep blue trees. A cozy woolen throw just peeking into the very bottom right corner. The lamp light and the snow world contrast beautifully. Very dim warm shadows around the tabletop perimeter. No clutter.

## library.webp

An enchanted but real historic university reading hall, tall carved wooden bookcases receding into the background, full of lovely worn old leather volumes, upper-level iron gallery, high stone arches, huge tall arched mullioned windows to the left with slanting honey afternoon beams full of dust motes. Beautiful rich chocolate brown, deep emerald and aged brass. Several rows of long aged walnut reading tables with little illuminated green banker lamps taper away into the distance of the top band. Focus on my personal rich dark honey walnut desk, exquisite slightly worn patina against the slightly soft background library. At the EXTREME RIGHT edge of my desk a single large beautiful classic emerald green cased-glass banker lamp on a tall antique brass base, switched on, cropped on the right edge, green shade in upper right, lamp base and pull chain entirely within the rightmost 13 percent. At the very left edge of the desk a small stack of three closed vintage clothbound books in oxblood, olive and tan, pages toward us, heavily cropped at left edge. Very bottom left a slim black fountain pen with gold trim. Leave the whole middle of the warm wooden desk completely empty. Scholarly, quietly magnificent, atmospheric golden side light, pools of lamplight. No people.

## beach.webp

The feeling of a perfect summer morning in the shade of a little beachfront veranda on a quiet island in Okinawa. Broad warm pale sun-bleached oak plank table in foreground set right at the shore. In the top third of the photo an irresistible view across pristine white sand and transparent turquoise shoreline with a curving line of white foam towards a deeper ultramarine sea, distant green rocky headland to one side, a very tiny white sailboat, summer blue sky with billowing luminous cumulus, horizon near the TOP sixth. Crystal clear balmy fresh air, bright natural sunlight, reflected blue light, restrained analog colors. From the top LEFT edge a few lush green palm fronds reach in and frame the view. Elegant distinct dappled diagonal palm leaf shadows stripe the left of the table. On the table in the far left 12% a tall cylindrical glistening glass of iced tea, ice cubes, a slice of lemon, condensation, sparkling caustic light, rests on a small woven coaster. On the very right cropped at the far edge a sliver of a cream and faded blue linen towel and two tiny real seashells. The central 68 percent of the desk is EMPTY pale wood with horizontal grain, both sides are intentionally styled at the very edges. No buildings, no umbrella, no railings. Natural peaceful luxury.
