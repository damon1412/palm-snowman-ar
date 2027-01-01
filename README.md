# 掌心来信

使用 Node.js 24，执行 `npm ci` 和 `npm run dev`。打开终端显示的 localhost 地址。手机摄像头需要 HTTPS，在局域网 HTTP 地址上可用「观看演示」。运行 `npm test` 验证状态切换、信件数据和摄像头取消逻辑。执行 `npm run build` 将 dist 目录整体发布到静态站点，保留 wasm 和 models 的相对位置。

## 体验

雪人戴好帽子后，试着左右晃动托住它的手，或快速转动手腕。雪人会努力找回平衡，帽子和围巾会抖落雪花。手稳下来后它会继续做礼物或抱着礼物等你。晃动不会触发开盒。无摄像头时，选择「观看演示」，等雪人组装完成后点「晃一晃」。

- 首页选择「写一封信」，填写收信人、正文（最多 360 个 UTF-16 单元）和署名。「保存」只在当前浏览器保存，「复制链接」使用编辑框里的内容，不覆盖本地信件。链接的片段包含未加密的信件，请勿放入敏感信息。localhost 链接仅供本机测试，跨设备分享请先部署。
- 「开启摄像头」后在画面中央张开手掌。掌心积雪，三颗雪球依次落下。小雪人侧身捧起四团雪，逐层揉压、拍边、系上蝴蝶结。约 21 秒后雪人会抱住礼盒，左右张望。保持托举的手不动，另一只手将分开的拇指与食指移到礼盒上，看到金圈后捏合约 0.12 秒。触发依据为屏幕投影距离。远处捏合或捏合后移入均不打开。离开画面会暂停故事，开盒后可放下手读信。
- 「观看演示」无需相机或手部模型，可点击礼盒模拟捏合。默认使用第 2 款「星月秘卷」，已保存或分享的指定款式优先。首页「五款卷轴试读」可直接对比样式并重播展开动画。选择「用这款」后在写信页保存或复制链接。长信在纸面内滚动。「自由互动」进入原 Three.js 手势场景 play.html。
- 真机回归建议检查前后镜头镜像、双手交替、断流后重新开启、低光下捏合和竖屏长信滚动。

## 资源与实现

主故事需要 WebGL 2。Three.js 正交相机跟随掌心位置和尺寸，前景 Canvas 绘制落雪、拍雪飞溅和星光。程序化动作在 src/story 目录下。

- motion.js 定义动作节奏、双手目标、雪团和丝带路径。修改 beats 数组可分别调整四次取雪的速度。
- postman.js 负责躯干、面部表情和双臂关节。手指跟随取雪和系带的接触点。
- balance.js 使用掌宽归一化位移和手腕转角，计算倾斜、回弹和表情强度。shedSnow.js 从帽子和围巾的实时位置释放雪花。
- parcel.js 将积雪网格揉成球，再压成圆角方块。第四层和蝴蝶结一起揭开。
- pickup.js 匹配指尖与礼盒的屏幕坐标，scroll.js 处理五款卷轴的排版和展开。
- paint.js 提供带颗粒感的材质。stage.js 管理场景和镜头，timeline.js 控制捏合和读信时机。

public/winter.png 为早期角色设定图，当前动画不加载它。该图由内置图像生成工具根据用户两张参考图生成，使用以下提示词。

> Square transparent PNG sprite sheet, 3x3 equal grid, nine isolated centered sprites with transparent padding. Match both reference images' exact hand-painted watercolor snowman, navy top hat with red band, red scarf, twig arms and 3 snowballs. No hands, no grid lines, no text or background. Row one: one plain white snowball; low wide heap of snow; white cube gift with gold ribbon and red bow. Row two: full snowman from behind; back view bent over reaching to right scooping snow with twigs; right facing profile snowman reaching forward. Row three: three-quarter front view snowman looking right; front view smiling at viewer; front view cheering with arms high eyes closed. All 6 snowmen empty handed full body same size, no props. No overlap.

## PWA 离线安装

生产构建会生成 sw.js 和带版本号的资源清单。运行 `npm run build` 后，在电脑用 `npm run preview` 显示的 localhost 地址验证。开发服务器不注册离线缓存。发布时将 dist 里的文件整体放在同一个 HTTPS 站点目录下，支持项目子目录。保留目录末尾的斜杠，确保 sw.js 可以直接访问，建议设置 Cache-Control 为 no-cache。

1. 用 iPhone Safari 打开发布后的 HTTPS 首页，点共享，选择「添加到主屏幕」，如有「作为网页 App 打开」请开启。
2. 从桌面图标启动一次，保持联网，等首页下方出现「✓ 离线已就绪」。首次约 35 MB。请以桌面应用内的状态为准。
3. 打开飞行模式并关闭 Wi-Fi，退出后从桌面重新进入，检查演示、开启摄像头和手势识别。摄像头需要授权。
4. 更新发布后，联网打开应用下载新版本。看到更新提示后关闭该站点所有页面和独立窗口，再重新启动。如果清理了网站数据，需联网重新缓存，本机草稿也可能丢失。

缓存仅覆盖本站构建资源。信件内容由链接片段或本地存储提供，不写入资源清单。首次访问、清理缓存后恢复和获取新版需要联网。
