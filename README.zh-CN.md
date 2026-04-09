# 反杀反叛象棋

[English](./README.en.md) | [简体中文](./README.zh-CN.md)

这是一个在线双人版象棋变体项目，包含固定大厅、固定桌数、双方准备后随机分配红黑方，以及服务端权威判定的完整对局流程。

## 在线地址

- 演示站：<https://xiangqi.dimstar.me/>
- 联系方式：<https://dimstar.me/>
- 源码仓库：<https://github.com/ArcueidBrunestudII/counterkill-rebellion-xiangqi>

## 主要特性

- 固定公共大厅，当前默认 8 桌
- 每桌两人入座，准备后开局
- 开局时随机决定谁执红先行
- 执黑时棋盘自动翻转，保证自己一方在下方
- 服务端统一裁定反杀、反叛、胜负与自动回厅
- 对局结束后自动清桌并回到大厅

## 本地运行

PowerShell：

```powershell
powershell -ExecutionPolicy Bypass -File .\start-local.ps1
```

或者直接运行：

```powershell
node .\server.mjs 8123
```

可选环境变量：

- `PORT`：监听端口
- `HOST`：监听地址，默认 `0.0.0.0`
- `TABLE_COUNT`：固定大厅桌数，默认 `8`

## 测试

```powershell
node --test
```

## 许可说明

### 代码

除特别说明外，本仓库中的原创代码采用 `AGPL-3.0-or-later` 许可。

### 随仓库附带的象棋美术素材

[`assets/xiangqi-gmchess/`](./assets/xiangqi-gmchess/) 目录下的棋盘与棋子素材来自 `Kadagaden/chess-pieces` 仓库中的 `gmchess style wood xiangqi set`，其许可为 `CC BY 4.0`。

- 上游项目：<https://github.com/Kadagaden/chess-pieces>
- 附带许可文件：[assets/xiangqi-gmchess/LICENSE-CC-BY-4.0.txt](./assets/xiangqi-gmchess/LICENSE-CC-BY-4.0.txt)

这些美术素材在本仓库中保持其原始许可，不随代码部分改为 AGPL。

## 说明

这是一个独立实现的象棋变体项目，与原始美术素材作者不存在官方关联或背书关系。
