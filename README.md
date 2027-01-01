# luci-app-vlucky

把路由器上常用的几个运维脚本整合为一个 OpenWrt LuCI 插件：所有配置走 UCI，网页端直接改参数、开关和增删条目，不需要登录 SSH 编辑脚本。

**25.12 原生架构**：LuCI 原生 JavaScript 视图 + ucode rpcd 后端（`menu.d` / `acl.d` / `rpcd/ucode`），**不再依赖 `luci-compat`、不引入 Lua 运行时**，也不需要 `ca-certificates`。`PKGARCH:=all`（纯脚本与静态资源，可在 x86_64、aarch64、MIPS 等平台安装）。

## 功能一览

菜单路径：**系统 → Vlucky**

| 模块 | 菜单 | 对应原脚本/命令 | 主要功能 |
| --- | --- | --- | --- |
| Aliyun IPv6 DDNS | 阿里云 IPv6 DDNS | `aliyun_ipv6_ddns.sh` | 阿里云 AAAA 记录更新；按接口取全球 IPv6（优先公网 2000::/3，跳过 deprecated/tentative 地址）、支持固定后缀；按分钟间隔定时更新 + 立即同步；下拉选择接口（选项内显示接口当前 IPv6） |
| UDP Connlimit | UDP 连接数限制 | `connlimit-rule.nft` | fw4/nftables 每源 IP UDP 并发连接数限制；可增删 IPv4 网段（严格校验、相同网段自动去重）、设置上限，点「保存并生效」先清旧规则再重新生成，点「关闭并生效」删除规则并重启防火墙；`fw4 check` 失败时 nft 规则与 UCI 配置一并回滚 |
| Port Forward | 端口转发 | `socat TCP6-LISTEN:5555,... TCP4:192.168.10.225:3389` | IPv6 端口转发到内网 IPv4；TCP/UDP、可增删规则；procd 托管 socat 进程；自动增减 fw4 入站放行端口；支持一键「清空旧转发」清理全部规则、残留 socat 与 fw4 放行规则 |
| Wake on LAN | 网络唤醒 | `50 8 * * * /usr/bin/etherwake -D -i br-lan B0:41:6F:0E:91:7B` | etherwake 网络唤醒；可增删设备、每台独立定时开关与 cron、单台/全部立即唤醒；默认预置上述 08:50 规则 |
| Backup | 配置备份 | — | 导出全部模块配置为 JSON 文件；导入时先清空现有配置再整体覆盖并自动重新生效 |

## 兼容性与依赖

- **包格式**：`.apk`（OpenWrt 25.12 及以上，或采用 apk 的第三方固件如 PonWrt）。24.10 及更旧版本使用 `opkg` / `.ipk`，不适用本包。
- **LuCI 运行依赖**：仅 `luci-base`（25.12 的 `luci-base` 基于 ucode，自带 `ucode`、`rpcd-mod-ucode`、`rpcd-mod-file` 等核心组件）。
- **业务依赖（与原脚本一致）**：

| 包 | 依赖 | 说明 |
| --- | --- | --- |
| `luci-app-vlucky` | `luci-base`、`curl`、`openssl-util`、`ip`、`firewall4`、`kmod-nft-connlimit`、`socat`、`etherwake` | **唯一总包**（自 r33 起不再提供拆分包），一次下载一次安装，全部依赖由 apk 从固件软件源自动解析 |

> `ip` 为虚拟依赖，`ip-tiny` 或 `ip-full` 任一均可，避免冲突。从旧版拆分包（`-base` / `-ddns` / `-connlimit` / `-forward` / `-wol`）迁移时，先 `apk del` 这些拆分包（保留 `/etc/config/vlucky`），再安装本总包即可。

- **不再包含**：`luci-compat`、`luci-mod-admin-full`、`ca-certificates`、Lua 控制器与 `.htm` 模板。HTTPS 证书由 `libcurl` 自带的 `ca-bundle` 提供。
- **定时任务**：由 busybox 内置 crond 执行（`/etc/init.d/cron`）。DDNS 与 WOL 的定时行分别以 `# >>> vlucky ddns >>>`、`# >>> vlucky wol >>>` 标记块写入 `/etc/crontabs/root`，保留用户其他 cron 任务；不再使用独立 crontab 文件（BusyBox crond 以文件名为用户名，非 root 文件名会被跳过）。
- **已验证目标**：OpenWrt 25.12 SDK `apk mkpkg` 打包；烽火 HG5585F（Airoha AN7581，aarch64，PonWrt/OpenWrt）等 `all` 架构包可跨架构安装，前提是固件软件源提供上述依赖。

## 在线编译与下载

仓库带 GitHub Actions 工作流 `.github/workflows/build-apk.yml`，使用 OpenWrt 25.12 SDK 自带的 `apk mkpkg` 直接打包纯文件包（无需编译 OpenSSL、内核模块等整条依赖链）。包清单统一维护在 `packages.json`（仅 `luci-app-vlucky` 一个总包）。

- **直接下载成品**：[Releases / latest-apk](https://github.com/su5685/luci-app-vlucky/releases/tag/latest-apk)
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

**安装（唯一总包，一次下载、一条命令，全部模块一次装齐）**：

```sh
wget -O /tmp/luci-app-vlucky.apk https://github.com/su5685/luci-app-vlucky/releases/download/latest-apk/luci-app-vlucky_1.0.0-r37_all.apk
apk add --allow-untrusted /tmp/luci-app-vlucky.apk
```

若提示缺少依赖，先执行 `apk update`；若提示 `kmod-nft-connlimit` 不存在，说明该固件内核未开启对应选项或软件源不完整。

> **覆盖升级时自动生效**：apk-tools 3 全新安装运行 `post-install` 脚本、覆盖升级运行 `post-upgrade` 脚本，本包把同一份安装脚本同时注册为两者，因此新装或升级后都会自动重启 rpcd 重新加载 ucode 后端，并重新应用 DDNS 定时、端口转发、连接数限制与网络唤醒配置。若页面出现「后端接口尚未加载（ubus code 3 / 方法未找到）」，SSH 执行 `/etc/init.d/rpcd restart` 后刷新页面即可恢复。

安装后在 LuCI **系统 → Vlucky** 下配置：

- **阿里云 IPv6 DDNS**：填 AccessKey ID / Secret、域名，添加解析记录（主机记录 RR、来源接口、IPv6 后缀、阿里云记录 ID），设置定时开关与更新间隔（支持 1/5/10/15/30/60 分钟）；**每条记录必须绑定阿里云记录 ID**（`UpdateDomainRecord` 的必需参数，不填无法更新）：填好 RR、接口和凭据后点该行「查询ID」，后端调用 `DescribeDomainRecords`（`RRKeyWord` + `SearchMode=EXACT`）按 RR + AAAA 精确查询——唯一匹配自动填入，多条时弹窗列出每条记录的记录 ID、主机记录（RR）、完整域名、当前值、线路与状态供选择；查询时凭据经 0600 临时文件传入脚本，不会出现在进程命令行里。保存前会逐行校验，缺少 RR / 接口 / 记录 ID 会直接提示并阻止保存，后端 `set_records` 同样拒绝不完整记录（不再静默丢弃）。点「立即同步」先保存再同步并查看执行结果（成功/失败按脚本退出码区分）；「查看运行日志」可看 `/tmp/vlucky-ddns.log` 中每次定时/手动执行记录。Secret 留空表示保持原值，仅保存在设备本地 UCI；不能同时填写新 Secret 并勾选清除。同步前按 RecordId 调用 `DescribeDomainRecordInfo` 读取当前值，并校验该记录确实属于所填域名与 RR；DDNS 选地址时优先公网 2000::/3（GUA）、排除 deprecated/tentative，找不到公网地址才退回 ULA。
- **UDP 连接数限制**：默认无规则；设置每源 IP UDP 连接上限并添加 IPv4 CIDR 网段后点「保存并生效」，会先删除原有网段与规则文件再按当前内容重新生成并重启防火墙（网段严格校验为 4 段 IPv4/0-32，重复网段自动去重；`fw4 check` 失败时回滚 nft 规则与 UCI 配置）；点「关闭并生效」清除规则、清空网段并重启防火墙。
- **端口转发**：添加监听端口、协议、目标 IPv4 与目标端口；保存后 socat 进程与防火墙放行规则同时生效，删除规则后对应端口自动不再放行。点「清空旧转发」并确认后，会删除已保存的全部转发规则（`/etc/config/vlucky` 中的 forward 段）、停止 `vlucky-forward` 服务并结束匹配的旧 socat 进程（`TCP6-LISTEN:` / `UDP6-RECVFROM:`），同时清理 `/etc/config/firewall` 中的 `vlucky_forward_*` 与同名历史规则、历史 `/etc/nftables.d/vlucky-forward.nft`，`fw4 check` 失败会自动回滚防火墙配置。
- **网络唤醒**：默认已有一条 `50 8 * * * /usr/bin/etherwake -D -i br-lan B0:41:6F:0E:91:7B`；可编辑/删除/新增设备，关闭某条的「定时」后仅保留手动唤醒；点「立即唤醒」或「立即唤醒全部」发送魔法包。

## 系统升级（sysupgrade）后的行为

**插件包本身不会被保留**：OpenWrt 的 sysupgrade 只还原配置，不还原已安装的软件包（除非固件镜像里自带）。因此固件升级后需要重新下载并 `apk add` 一次；若想升级后免装，需用 Image Builder / ASU 把 `luci-app-vlucky` 及其依赖打进固件镜像。

**配置（保留设置升级时）会保留**：本包自带 `/lib/upgrade/keep.d/vlucky`，把以下文件加入 sysupgrade 备份清单：

- `/etc/config/vlucky`：DDNS 域名/记录/AccessKey/间隔、连接数限制的网段与上限、端口转发规则、WOL 设备与定时
- `/etc/nftables.d/connlimit-rule.nft`：已生成的连接数限制 nft 规则

`/etc/config/firewall` 中的 `vlucky_forward_tcp` / `vlucky_forward_udp` 放行规则由 firewall4 自身的 conffile 机制保留。`/tmp/vlucky-ddns.log` 位于内存盘，重启即清空，属正常。

**重新安装后无需手动重新保存**：`postinst` 会自动

1. 重启 `rpcd`（加载 ucode 后端）；
2. `enable` 并重启 `vlucky`，按保留的 `enabled/interval` 重新生成 DDNS 定时块；
3. `enable` 并重启 `vlucky-forward`，若配置过端口转发则调用 `vlucky-forward apply` 重建 `/etc/config/firewall` 中的放行规则并拉起 socat 进程；
4. 若配置过连接数限制，自动重新执行 `vlucky-connlimit set` 生成规则；
5. 执行 `vlucky-wol apply`，按保留的设备重新生成 WOL 定时块。

装完可点一次各页面的状态/刷新确认；若升级时选择了**不保留配置**，则 `/etc/config/vlucky` 会回到默认值，需要重新填写并保存。

> r23 及更早版本没有 `keep.d`，用它们做的 sysupgrade 不会备份 `/etc/config/vlucky`，升级后配置需重填；从 r24 起解决。

## 卸载（apk del）时的清理行为

从 r32 起，包内注册了 `pre-deinstall` / `post-deinstall` 钩子（`/usr/bin/vlucky-cleanup`），`apk del` 时会自动清掉不属于包文件清单的运行期残留，无需再手工收拾：

- **DDNS / WOL 定时**：删除 `/etc/crontabs/root` 中 `# >>> vlucky ddns >>>` 与 `# >>> vlucky wol >>>` 两个标记块（块外用户自己的定时任务保留），删除 `/tmp/vlucky-ddns.log` 和旧版 `/etc/crontabs/vlucky*` 残留文件，并重启 cron；
- **UDP 连接数限制**：删除 `/etc/nftables.d/connlimit-rule.nft`（及 `.vlucky-bak`），重启防火墙卸载内核里的规则；
- **端口转发**：停止并 disable `vlucky-forward` 服务（socat 进程随之退出），删除 `/etc/config/firewall` 中 `vlucky_forward_tcp` / `vlucky_forward_udp` 放行规则，重启防火墙；
- **清理后**：`post-deinstall` 重启 `rpcd`（卸载内存中的 `vlucky` ubus 对象）并清除 LuCI 菜单缓存。

**保留不动的是 `/etc/config/vlucky`**（只要固件的 apk 保护策略保留它）：你的 DDNS 凭据/记录、连接数限制网段、端口转发规则、WOL 设备与定时都还在，重新安装后 `postinst` 会按这份配置自动重建定时任务、防火墙规则与 socat 进程。如果不希望卸载后还留配置，可手动 `rm -f /etc/config/vlucky`，或在卸载前到「配置备份」页导出留底。

## 模块隔离与冲突校验

四个模块共享一份 UCI 配置文件 `/etc/config/vlucky`，但使用**互不重叠的配置段**，且各自写独立运行时文件，顺序使用时不会相互冲突：

| 模块 | UCI 段 | 写入的文件 | 触发的服务 | 临时文件 |
| --- | --- | --- | --- | --- |
| DDNS | `general`、`record` | `/etc/crontabs/root` 的 vlucky ddns 标记块 | `/etc/init.d/vlucky restart` | 无常驻临时文件（ucode 直接捕获命令输出） |
| Connlimit | `connlimit`（含 `subnet` 列表） | `/etc/nftables.d/connlimit-rule.nft` | `fw4 check` + `/etc/init.d/firewall restart` | `/etc/nftables.d/connlimit-rule.nft.vlucky-bak` |
| Port Forward | `forward`（匿名段） | `/etc/config/firewall` 中的 `vlucky_forward_tcp` / `vlucky_forward_udp` 通信规则 | `fw4 check` + firewall restart + `/etc/init.d/vlucky-forward restart` | `/tmp/vlucky-firewall.bak` |
| Wake on LAN | `wol`（匿名段） | `/etc/crontabs/root` 的 vlucky wol 标记块 | `/etc/init.d/cron restart` | 无常驻临时文件 |

具体核对结果：

- **配置段**：DDNS 保存只改 `general`/`record`；Connlimit 只改 `connlimit`；Forward 只重建 `forward`；WOL 只重建 `wol`。DDNS 定时运行时对 UCI 只读。
- **定时任务**：DDNS 与 WOL 各自在 `/etc/crontabs/root` 中维护独立标记块（`# >>> vlucky ddns >>>` 与 `# >>> vlucky wol >>>`），互不覆盖，也不改动块外的用户任务。旧版本曾写入 `/etc/crontabs/vlucky`、`/etc/crontabs/vlucky-wol`，但 BusyBox crond 以 crontab 文件名为用户名，`vlucky` 不是系统用户，会报 `user vlucky: no such user` 并跳过，因此 r22 起改用 root 标记块并在启动/安装时自动清理旧文件。
- **防火墙规则**：Connlimit 生成 `chain connlimit_forward`（hook forward，priority 1，nftables.d include）；Forward 通过 `uci` 维护 `/etc/config/firewall` 中专属的 `vlucky_forward_tcp` / `vlucky_forward_udp` 通信规则（`src=wan`、入站 IPv6、目标为本设备、按协议放行监听端口），使放行规则进入 fw4 自身 input 链，避免被 fw4 默认 `policy drop` 覆盖。两者都带 `fw4 check` 失败自动回滚；只删除/重建自己前缀的规则段，不影响用户其他防火墙规则。
- **进程与启动**：`/etc/init.d/vlucky`（START=95，管 DDNS cron）与 `/etc/init.d/vlucky-forward`（START=96，procd 管 socat）是不同服务；`postinst` 自动 enable 这两个服务、重启 `vlucky` 写入 DDNS 定时块并生成 WOL 默认定时规则。
- **RPC 后端**：所有模块共用 `/usr/share/rpcd/ucode/vlucky` 一个 ucode 插件、一个 ACL 组 `luci-app-vlucky`，各方法彼此独立，无全局可变状态（每次调用重新加载 UCI cursor）。`luci-app-vlucky` 的 `postinst` 会自动 `/etc/init.d/rpcd restart`，无需重启路由器即可注册新的 ubus 对象与 ACL。
- **唯一边界情况**：UCI 提交是「整份配置读进内存再写回」，若在**同一瞬间**分别在两个页面点保存，后提交的进程可能覆盖先提交的段改动。人工逐页操作不会触发；如需规避，避免并发保存即可。

## 源码结构

```text
luci-app-vlucky/
├── Makefile                                   # OpenWrt 单包定义与 apk 依赖
├── packages.json                              # 在线打包清单（文件、依赖、安装/卸载钩子）
├── files/
│   ├── lib/upgrade/keep.d/vlucky                # sysupgrade 保留清单
│   ├── etc/config/vlucky                      # UCI 默认配置（含 WOL 默认规则）
│   ├── etc/init.d/vlucky                      # 维护 DDNS 定时块（/etc/crontabs/root）
│   ├── etc/init.d/vlucky-forward              # procd 托管 socat
│   ├── usr/bin/vlucky-cleanup                 # 卸载时清理 cron/fw4/nft/socat 残留
│   ├── usr/bin/vlucky-ddns                    # AliDNS 签名与 AAAA 更新
│   ├── usr/bin/vlucky-connlimit               # 生成 connlimit nft 规则
│   ├── usr/bin/vlucky-forward                 # 维护 fw4 通信规则并重启 socat（clear 清空旧转发）
│   ├── usr/bin/vlucky-wol                     # 维护 WOL 定时块 / 立即唤醒
│   ├── usr/share/luci/menu.d/
│   │   └── luci-app-vlucky.json               # 中文菜单
│   ├── usr/share/rpcd/acl.d/
│   │   └── luci-app-vlucky.json               # rpcd ACL
│   ├── usr/share/rpcd/ucode/vlucky            # ucode RPC 后端（替代 Lua controller）
│   └── www/luci-static/resources/view/vlucky/
│       ├── common.js                          # 页面标题、样式与通用控件
│       ├── backup.js                          # 配置备份与恢复（导出 / 导入）
│       ├── ddns.js                            # 阿里云 IPv6 DDNS
│       ├── connlimit.js                       # UDP 连接数限制
│       ├── forward.js                         # 端口转发
│       └── wol.js                             # 网络唤醒
└── .github/workflows/build-apk.yml            # 在线编译 apk 工作流
```

## 定时更新日志验证

DDNS 的定时任务与「立即同步」调用同一个 `/usr/bin/vlucky-ddns run`，每次执行都会带时间戳追加到 `/tmp/vlucky-ddns.log`（同时 `logger -t ipv6-ddns` 写入系统日志）。验证步骤：

```sh
uci show vlucky.general                 # 确认 enabled='1'，interval='1'（验证用 1 分钟）
cat /etc/crontabs/root                  # 应看到 # >>> vlucky ddns >>> 块内的 * * * * * 任务
ls /etc/crontabs/                       # 不应再有 vlucky / vlucky-wol 旧文件
logread -e crond | tail -20             # 若出现 user vlucky: no such user 说明是旧版本
# 等待 1～2 分钟
tail -n 20 /tmp/vlucky-ddns.log         # 应出现新的 [时间] === Aliyun IPv6 DDNS Start === 与 Done 记录
```

排障：

- 没有 `vlucky ddns` 标记块：在 DDNS 页面勾选「开启定时更新」并保存（或执行 `/etc/init.d/vlucky restart`）。
- 有标记块但日志不增长：`/etc/init.d/cron restart` 后执行 `ps w | grep crond` 确认 crond 在运行；`logread -e crond | tail -20` 查看 crond 报错。
- 日志文件在 `/tmp`（内存盘），路由器重启后清空，重启后首次定时执行会重新生成。

## 配置备份与恢复（导出 / 导入）

菜单位置：**系统 → Vlucky → 配置备份**。

- **导出配置**：点「生成备份」读取 `/etc/config/vlucky` 全部段落地生成 JSON（`format=vlucky-backup`、`version=1`），包含：
  - `general`：DDNS 开关、间隔、AccessKey ID / **Secret**、域名
  - `records`：各条 DNS 记录的 RR、接口、后缀、记录 ID、启用状态
  - `connlimit`：上限与网段列表
  - `forward`：各条端口转发规则
  - `wol`：各台唤醒设备的名称、MAC、接口、cron、启用状态
  点「下载备份文件」保存为 `vlucky-backup-YYYYMMDD-HHMMSS.json`。**备份文件含 AccessKey Secret 明文**，请妥善保管。
- **导入配置**：粘贴 JSON 或点「选择备份文件」载入。点「导入并生效」并确认后会：
  1. 先**清空**当前 `/etc/config/vlucky` 中除 `general`、`connlimit` 外的全部段（`record`/`forward`/`wol` 及任何未知段），`general` 各字段与 `connlimit` 随后按备份整体覆盖；校验在写入前完成，备份无效时**不会**改动现有配置。
  2. 按备份内容写入 UCI 并 `commit`。
  3. 依次重新生效：`/etc/init.d/vlucky restart`（重建 DDNS 定时块）、`vlucky-forward apply`（重建 fw4 放行规则并重启 socat）、`vlucky-connlimit set` 或 `disable`（重建或清除连接数规则）、`vlucky-wol apply`（重建 WOL 定时块）。
  4. 页面输出各步骤执行结果与导入条目统计。
- 导入不等同于系统备份：不包含系统日志、`/etc/config/firewall` 中其他规则、其他插件配置；端口转发依赖的防火墙规则会在第 3 步由插件自动重建，无需单独导出。
- 对应的 ubus 方法为 `vlucky.export_config` / `vlucky.import_config`（已加入 ACL），导入后刷新各功能页即可看到新配置。

## 注意事项

- Web 端可编辑规则并执行唤醒/同步命令，等同于一定的路由器管理权限，建议仅从 LAN 访问 LuCI，不要把管理页面暴露到公网。
- OpenWrt 升级安装（apk upgrade）会保留 `/etc/config/vlucky`，已填写的密钥、网段、转发和唤醒设备不会丢失；若要恢复出厂默认配置，可在「配置备份」页导入一份空配置备份，或删除 `/etc/config/vlucky` 后重启相关服务或重新安装。
- 安装或升级后若菜单未立即刷新，可删除 `/tmp/luci-indexcache*` 后刷新页面。
- WOL 需要目标主机在 BIOS/网卡中开启 Wake on LAN，并确保 `br-lan` 能收到广播包；etherwake 无法唤醒已断电或禁用 WoL 的机器。
- 端口转发和 IPv6 DDNS 配合使用时，动态 IPv6 前缀变化不需要改转发规则（socat 监听通配地址），但外部访问需使用新的 IPv6 地址，DDNS 模块会自动同步 AAAA 记录。
