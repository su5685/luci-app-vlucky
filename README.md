# luci-app-vlucky

把路由器上常用的几个运维脚本整合为一个 OpenWrt LuCI 插件：所有配置走 UCI，网页端直接改参数、开关和增删条目，不需要登录 SSH 编辑脚本。包名 `luci-app-vlucky`，`PKGARCH:=all`（纯脚本 + Lua 页面，不绑定 CPU 架构，可在 x86_64、ARMv8/aarch64、MIPS 等平台安装）。

## 功能一览

菜单路径：**服务 → Vlucky**

| 模块 | 菜单 | 对应原脚本/命令 | 主要功能 |
| --- | --- | --- | --- |
| Aliyun IPv6 DDNS | Aliyun IPv6 DDNS | `aliyun_ipv6_ddns.sh` | 阿里云 AAAA 记录更新；按接口取全球 IPv6、支持固定后缀；定时更新（间隔或自定义 cron）+ 立即同步；下拉选择接口并显示实时 IPv6 |
| UDP Connlimit | UDP Connlimit | `connlimit-rule.nft` | fw4/nftables 每源 IP UDP 并发连接数限制；可增删 IPv4 网段、设置上限、总开关，保存后自动生成 nft 规则并校验防火墙 |
| Port Forward | Port Forward | `socat TCP6-LISTEN:5555,... TCP4:192.168.10.225:3389` | IPv6 端口转发到内网 IPv4；TCP/UDP、可增删规则；procd 托管 socat 进程；自动增减 fw4 入站放行端口 |
| Wake on LAN | Wake on LAN | `50 8 * * * /usr/bin/etherwake -D -i br-lan B0:41:6F:0E:91:7B` | etherwake 网络唤醒；可增删设备、每台独立定时开关与 cron、单台/全部立即唤醒；默认预置上述 08:50 规则 |

## 兼容性与依赖

- **包格式**：`.apk`（OpenWrt 25.12 及以上，或采用 apk 的第三方固件如 PonWrt）。若设备是 OpenWrt 24.10 或更旧版本，使用 `opkg` / `.ipk`，需改用 24.10 SDK 编译。
- **LuCI 兼容**：传统 Lua controller + `.htm` 模板，依赖 `luci-base`、`luci-compat`、`luci-mod-admin-full`。25.12 起 LuCI 的 Lua 支持由 `luci-compat` 提供。
- **运行依赖**：`luci-base`、`luci-compat`、`luci-mod-admin-full`、`curl`、`openssl-util`、`ip`（由 `ip-tiny` 或 `ip-full` 任一提供，不强推特定实现）、`firewall4`、`kmod-nft-connlimit`、`socat`、`etherwake`；定时任务由 busybox 内置 crond 执行（`/etc/init.d/cron`）。HTTPS 证书使用 `libcurl4` 自带的 `ca-bundle`，无需额外 `ca-certificates`。安装时由包管理器自动拉取，无需手动安装。
- **已验证目标**：OpenWrt 25.12 SDK 编译通过；烽火 HG5585F（Airoha AN7581，aarch64，PonWrt/OpenWrt）等 `all` 架构包可跨架构安装，前提是固件软件源提供上述依赖。

## 在线编译与下载

本仓库带 GitHub Actions 工作流 `.github/workflows/build-apk.yml`，使用 OpenWrt 25.12 SDK 自带的 `apk mkpkg` 工具直接打包纯文件包（无需编译 OpenSSL、内核模块等整条依赖链，约 1~2 分钟出包）：

- **直接下载成品**：[Releases / latest-apk](https://github.com/su5685/luci-app-vlucky/releases/tag/latest-apk) → `luci-app-vlucky_1.0.0-r5_all.apk`
- **手动触发编译**：仓库 **Actions → Build OpenWrt apk → Run workflow**，或推送提交到 `main` 自动触发；产物在 **Artifacts（`luci-app-vlucky-apk`）** 并自动更新到上述 Release。

本地 SDK 编译：

```sh
cp -r luci-app-vlucky <openwrt-sdk>/package/
cd <openwrt-sdk>
./scripts/feeds update luci && ./scripts/feeds install luci
make defconfig
make package/luci-app-vlucky/compile
```

产物位于 `bin/packages/*/luci-app-vlucky*.apk`。

## 安装与使用

将 `.apk` 传到路由器后执行：

```sh
apk add --allow-untrusted /tmp/luci-app-vlucky_1.0.0-r5_all.apk
```

若固件软件源缺少依赖，先执行 `apk update`；若提示某个依赖（如 `kmod-nft-connlimit`）不存在，说明该固件内核未开启对应选项或软件源不完整，需换用匹配的固件/软件源。

安装后在 LuCI **服务 → Vlucky** 下配置：

- **Aliyun IPv6 DDNS**：填 AccessKey ID / Secret、域名，添加解析记录（RR、来源接口、IPv6 后缀、阿里云 RecordId），设置定时开关与间隔/自定义 cron；点「Sync now」立即同步并查看每条记录的结果。Secret 留空表示保持原值，仅保存在设备本地 UCI，不写入源码或日志。
- **UDP Connlimit**：默认关闭且网段为空；勾选启用、设置每源 IP UDP 连接上限、添加 IPv4 CIDR 网段，点「Save & apply」。关闭时自动删除规则文件并重载防火墙。
- **Port Forward**：添加监听端口、协议、目标 IPv4 与目标端口；保存后 socat 进程与防火墙放行规则同时生效，删除规则后对应端口自动不再放行。
- **Wake on LAN**：默认已有一条 `50 8 * * * /usr/bin/etherwake -D -i br-lan B0:41:6F:0E:91:7B`；可编辑/删除/新增设备，关闭某条的 Schedule 后仅保留手动唤醒；点「Wake now」或「Wake all now」立即发送魔法包。

## 模块隔离与冲突校验

四个模块共享一份 UCI 配置文件 `/etc/config/vlucky`，但使用**互不重叠的配置段**，且各自写独立运行时文件，顺序使用时不会相互冲突：

| 模块 | UCI 段 | 写入的文件 | 触发的服务 | 临时文件 |
| --- | --- | --- | --- | --- |
| DDNS | `general`、`record` | `/etc/crontabs/vlucky` | `/etc/init.d/vlucky restart` | `/tmp/vlucky-sync-<随机数>` |
| Connlimit | `connlimit`（含 `subnet` 列表） | `/etc/nftables.d/connlimit-rule.nft` | `fw4 check` + `/etc/init.d/firewall restart` | `/tmp/vlucky-connlimit.log` |
| Port Forward | `forward`（匿名段） | `/etc/nftables.d/vlucky-forward.nft` | `fw4 check` + firewall restart + `/etc/init.d/vlucky-forward restart` | `/tmp/vlucky-forward.log` |
| Wake on LAN | `wol`（匿名段） | `/etc/crontabs/vlucky-wol` | `/etc/init.d/cron restart` | `/tmp/vlucky-wol.log`、`/tmp/vlucky-wol-<随机数>` |

具体核对结果：

- **配置段**：DDNS 保存只改 `general`/`record`；Connlimit 只改 `connlimit`；Forward 只重建 `forward`；WOL 只重建 `wol`。DDNS 定时运行时对 UCI 只读。
- **定时任务**：DDNS 与 WOL 分别写入 `/etc/crontabs/vlucky` 和 `/etc/crontabs/vlucky-wol`。OpenWrt 的 `crond -c /etc/crontabs` 会扫描目录下全部文件，两者共存且都不会污染 root 的 crontab。保存任一模块重启 cron 时，另一份 crontab 仍会被读取。
- **防火墙规则**：Connlimit 生成 `chain connlimit_forward`（hook forward，priority 1），Forward 生成 `chain vlucky_forward_input`（hook input，priority -1），链名、hook、优先级均不同，由 fw4 同时 include，互不覆盖；两者都带 `fw4 check` 失败自动回滚。
- **进程与启动**：`/etc/init.d/vlucky`（START=95，管 DDNS cron）与 `/etc/init.d/vlucky-forward`（START=96，procd 管 socat）是不同服务；安装时 `postinst` 自动 enable forward 服务并生成 WOL 默认定时规则。
- **唯一边界情况**：UCI 提交是「整份配置读进内存再写回」，若在**同一瞬间**分别在两个页面点保存，后提交的进程可能覆盖先提交的段改动。人工逐页操作不会触发；如需规避，避免并发保存即可。

## 源码结构

```text
luci-app-vlucky/
├── Makefile                                   # OpenWrt 包定义与 apk 依赖
├── files/
│   ├── etc/config/vlucky                      # UCI 默认配置（含 WOL 默认规则）
│   ├── etc/init.d/vlucky                      # 生成 DDNS crontab
│   ├── etc/init.d/vlucky-forward              # procd 托管 socat
│   ├── usr/bin/vlucky-ddns                    # AliDNS 签名与 AAAA 更新
│   ├── usr/bin/vlucky-connlimit               # 生成 connlimit nft 规则
│   ├── usr/bin/vlucky-forward                 # 生成 forward nft 规则
│   ├── usr/bin/vlucky-wol                     # 生成 WOL crontab / 立即唤醒
│   └── usr/lib/lua/luci/
│       ├── controller/vlucky.lua              # 菜单与 JSON API
│       └── view/vlucky/                       # main.htm / connlimit.htm / forward.htm / wol.htm
└── .github/workflows/build-apk.yml            # 在线编译 apk 工作流
```

## 注意事项

- Web 端可编辑规则并执行唤醒/同步命令，等同于一定的路由器管理权限，建议仅从 LAN 访问 LuCI，不要把管理页面暴露到公网。
- OpenWrt 升级安装（apk upgrade）会保留 `/etc/config/vlucky`，已填写的密钥、网段、转发和唤醒设备不会丢失；若要恢复出厂默认配置，删除 `/etc/config/vlucky` 后重启相关服务或重新安装。
- WOL 需要目标主机在 BIOS/网卡中开启 Wake on LAN，并确保 `br-lan` 能收到广播包；etherwake 无法唤醒已断电或禁用 WoL 的机器。
- 端口转发和 IPv6 DDNS 配合使用时，动态 IPv6 前缀变化不需要改转发规则（socat 监听通配地址），但外部访问需使用新的 IPv6 地址，DDNS 模块会自动同步 AAAA 记录。
