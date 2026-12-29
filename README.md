# 快乐发酵池 · The Vat of Fermented Joy

[English](README.en.md) · [代码许可](LICENSE) · [中英文素材声明](NOTICE.md) · [变更记录](CHANGELOG.md)

快乐发酵池是骨汤造物所的一款横向探索游戏。黑猫 Meow-O 走向酒坊的一侧，地板就会下沉，桶和酒瓶开始滚动，悬灯跟着摆动。玩家可以跃过回廊、从酒晶顶端跳入酒液寻宝，也能向吊轨投掷硬币，击中机关后进入银翼恶魔整理货架或点灯匣。

这个仓库提供游戏的运行模块、独立测试和可操作的**平衡实验**。实验用剖面图呈现同一套物理计算。它不包含完整网站、游戏美术或音轨，不能直接构建线上游戏。

## 在本机试一试

需要 Node.js 24 或更高版本、npm 和支持 ES 模块的浏览器。在仓库根目录运行

```sh
npm ci --ignore-scripts
npm start
```

打开 [中文版](http://127.0.0.1:4178/) 或 [English](http://127.0.0.1:4178/?lang=en)。服务只监听本机，可用环境变量 `PORT` 更换端口，按 Ctrl+C 停止。编辑示例后重启服务即可读入新文件。

1. 按住 D 或右移按钮，使绿色标记从左舷向中线移动。观察倾角和桶的滚动方向。
2. 在短台阶下按空格跳跃。按住 S 再跳会向下穿过所在平台。
3. 继续向右移动，比较悬灯与地板的回正时机。按 R 复位。

| 操作 | 键盘 | 触屏或鼠标 |
| --- | --- | --- |
| 移动 | A / D 或 ← / → | 按住左移或右移 |
| 滑行 | S 或 ↓ | 按住滑行 |
| 跳跃 | 空格 | 点按跳跃 |
| 恢复起点 | R | 点按复位 |

系统开启减少动态效果时，实验会减小摆幅。可用右上角的语言按钮切换中英文。

## 阅读与验证

- [动力学](web/dynamics.mjs) 中的 `createDynamics()` 返回模拟对象。`step(dt, input)` 以秒为单位接收经过的时间，内部按固定步长更新。`player`、`bodies`、`swings` 和 `angle` 是示例的读数来源。
- [入酒边界](web/membrane.mjs) 和 [酒晶几何](web/vessel.mjs) 采用同一组开口参数。[几何测试](tests/wine-geometry.mjs) 直接计算平面法线，无需三维模型。
- [硬币轨迹](web/coin-arc.mjs) 根据拉动方向、力度和地板倾角计算投掷弧线。[飞镖靶](web/dartboard.mjs) 按硬币穿过靶面时的高度计环。示例剖面只演示平衡与移动。
- [吊轨](web/pendants.mjs)、[伙伴](web/friend.mjs)、[祝词](web/wishes.mjs)、[镜头](web/lens.mjs) 与其他三维模块保留游戏接口。调用场景组件需要自行提供匹配的资源和页面环境。源码注释中的建模脚本及资源名仅说明接口来源。
- [跨站约定](web/veranda.mjs) 没有启用线上配对。[配对测试](tests/site-door.test.mjs) 使用本地响应。示例不连接其他游戏或网站。
- [静态示例文件表](scripts/example.mjs) 供本机服务器和构建命令共同使用。`npm run check` 检查模块、运行测试并生成 `dist/`。也可以单独运行 `npm test` 或 `npm run build`。

自有程序代码和技术文档采用 [MIT 许可](LICENSE)。具体范围及素材例外见 [NOTICE.md](NOTICE.md)。[SABAOTH.md](SABAOTH.md) 是独立的非执行性作品。
