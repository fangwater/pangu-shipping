# us_dev 业务备份

定时任务和凭据均在 VPS 上。采购每五分钟检查一次，航运错开 30 秒。业务文件存放在应用的数据目录，GitHub 只管理源码。备份不包含服务配置、访问密钥和 PostgreSQL 全局角色。

| 项目 | PostgreSQL | 文件来源 | Google Drive 目标 |
|---|---|---|---|
| purchase | pangu_purchase | /var/lib/pangu-purchase 下的 documents、uploads、pdc-data.js | 采购价格数据中心/us_dev |
| shipping | pangu_shipping | /var/lib/pangu-shipping | 航运项目/us_dev |

航运备份包含数据库和原件。应用使用其他路径或数据库名时需同步调整 snapshot。备份跳过符号链接、临时上传文件、.git、.env、.env.*、secrets、*.pem、*.key。文件和 PostgreSQL 分别读取，恢复时需核对上传记录及文件。

## 运行检查

以下命令在 us_dev 上以 root 执行。将 purchase 替换为 shipping 可查航运。

```sh
app=purchase
systemctl list-timers "pangu-*-backup.timer"
systemctl status "pangu-$app-backup.service" "pangu-backup@$app.service" --no-pager
journalctl -u "pangu-$app-backup.service" -u "pangu-backup@$app.service" -n 30
cd "/var/backups/pangu-$app"
cat local-checked drive-verified
readlink latest
(cd latest && sha256sum --quiet -c SHA256SUMS)
```

local-checked 记录本机快照检查时间。drive-verified 只在 rclone check 成功后写入，含 UTC 时间及已校验的快照编号。只检查本机服务的成功状态无法确认云端备份。Google 访问凭据由 root 保管在 /etc/pangu-backup/rclone.conf。Drive 权限范围为 drive.file。凭据失效时本机快照任务继续运行，重新授权后上传最新数据。

## 恢复校验

本机完整快照位于 /var/backups/pangu-项目名/snapshots/，latest 指向最近快照。未发生变化的文件通过硬链接共享，恢复时先复制到新目录。云端 current 为最近的文件集合，覆盖前的文件保存到 versions/UTC时间/。云端按文件复制，来源已删除的文件可能仍存在，恢复时以对应的 SHA256SUMS 为准。旧版本目录只含当次被替换的文件。未设置自动清理，需关注 VPS 和 Drive 可用空间。

以下示例将采购云端文件复制到 VPS 的新目录并核验。不会覆盖正在运行的数据。

```sh
set -eu
umask 077
dir=$(mktemp -d /var/backups/verify-purchase.XXXXXXXX)
rclone --config /etc/pangu-backup/rclone.conf copy 'gdrive:采购价格数据中心/us_dev/current' "$dir"
cd "$dir"
sha256sum --quiet -c SHA256SUMS
pg_restore --list database/pangu_purchase.dump >/dev/null
```

数据库恢复演练应使用独立空库并核对 purchase_records。

## 服务文件

VPS 上的脚本和部署文件副本位于 /usr/local/libexec/pangu-backup。采购沿用既有 timer，服务覆盖文件为 /etc/systemd/system/pangu-purchase-backup.service.d/10-snapshot.conf。航运 timer、service 及两个项目共用的 pangu-backup@.service 在 /etc/systemd/system 下。
