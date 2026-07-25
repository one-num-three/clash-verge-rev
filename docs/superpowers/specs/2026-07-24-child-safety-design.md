# 儿童防护模式设计

## 目标

在 Clash Verge Rev 现有的 mihomo/TUN 能力之上增加一个低认知负担的儿童防护页：家长可以打开防护、维护自定义域名黑名单，应用在生成运行配置时自动把内置儿童安全域名和自定义域名转换成 mihomo 的拒绝规则。

## 范围

- 新增“儿童防护”导航页，提供大号开关、TUN 状态提示和域名添加/删除。
- 在 Verge 持久化配置中保存 `child_safety_enabled` 和 `child_safety_domains`。
- 儿童防护开启时，在运行配置的 `rules` 最前面注入内置儿童安全域名与自定义域名的 `DOMAIN-SUFFIX,<domain>,REJECT` 规则。
- 对域名做小写、去掉协议/路径、去掉前导点和尾随点、去重，并拒绝空值、IP 地址、带空白或非法字符的输入。
- 使用 TUN 作为覆盖所有应用流量的前提；页面明确提示 TUN 未开启时防护只对进入 mihomo 的流量生效。
- 规则生成和域名规范化使用 Rust 单元测试覆盖；前端使用现有 typecheck/build 验证。

## 非目标

- 不重写 mihomo 内核、DNS 解析器或 Windows 防火墙驱动。
- 不修改远程订阅原文件；所有规则只作用于运行配置。
- 不增加账号系统、密码锁、家长远程管理或自动抓取第三方黑名单。
- 不在这一轮删除 Clash Verge Rev 的其他页面；儿童模式作为现有客户端中的独立入口交付。

## 方案

### 配置与后端

`src-tauri/src/config/verge.rs` 扩展两个可选字段，保持旧版 `verge.yaml` 兼容。`src/types/global.d.ts` 增加对应的前端类型。

`src-tauri/src/enhance/child_safety.rs` 提供纯函数：

- `normalize_domain(input: &str) -> Option<String>`：规范化单个域名。
- `child_safety_rules(enabled: bool, custom_domains: &[String]) -> Vec<String>`：合并内置域名与自定义域名并生成稳定、去重的拒绝规则。
- `apply_child_safety_rules(config: Mapping, enabled: bool, custom_domains: &[String]) -> Mapping`：将规则插入现有 `rules` 序列头部，保留其他规则和非字符串 YAML 值。

`enhance()` 在所有订阅、Merge、Script 和 TUN/DNS 权威字段处理完成后调用规则注入函数，确保订阅更新不会覆盖儿童防护规则，且拒绝规则优先于普通路由规则。内置清单放在同一 Rust 模块内，作为保守的初始清单；自定义域名用于补充本地需求。

### 前端

新增 `src/pages/child-safety.tsx`，复用 `BasePage`、`useVerge`、`patchVergeConfig` 和 MUI 组件。页面行为：

1. 开关打开时保存 `child_safety_enabled: true`；关闭时只关闭注入，不删除用户域名。
2. 添加域名时先在前端做 trim 和重复检查，再调用配置更新；错误输入显示通知，不写入配置。
3. 每个已保存域名提供删除操作；删除后立即重新生成运行配置。
4. 显示当前 TUN 状态；防护开启且 TUN 关闭时显示警告。

导航增加 `/child-safety`，但保留现有页面和路由。中英文文案放入现有 `layout.json`/`settings.json` 命名空间，并重新生成 i18n 类型；其他语言继续通过现有回退语言机制显示中文/英文。

### 数据流

```text
儿童防护页
  -> patch_verge_config
  -> verge.yaml draft
  -> enhance()
  -> child_safety_rules()
  -> runtime config rules (REJECT first)
  -> mihomo update/validation
```

## 错误处理

- 无效域名不进入配置，前端显示可理解的提示。
- 规则生成只忽略无效自定义域名，不影响订阅其余配置生成。
- mihomo 配置更新失败沿用现有 `patch_verge_config` 错误路径，前端通过 `useVerge` 的异常通知提示。
- 儿童模式不伪装成系统级 Windows 防火墙；UI 明确说明 TUN 是全局覆盖的必要条件。

## 验证

- Rust：规范化协议/路径、大小写、前导点、尾随点、非法输入、重复域名、内置规则优先级、既有规则保留。
- TypeScript：`pnpm typecheck` 与 `pnpm web:build`。
- Rust：`cargo test --workspace`；若完整工作区构建受本机 Tauri 依赖影响，至少运行包含增强模块的包测试并记录实际输出。
- 手工检查：关闭儿童防护时运行配置不含新增拒绝规则；打开并添加域名后规则出现在 `rules` 首部，重启/更新订阅后仍保留。

