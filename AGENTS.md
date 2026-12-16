# 航运数据交付

- WorkBuddy 在私有工作区直接生成完整 JSON 截面。业务数据和原件只走 [HTTPS REST API](https://198.84.104.201/shipping/api/v1/openapi.json)。禁止把数据注入脚本、静态资源、Git 仓库或服务器目录。
- 使用 [ops/snapshots.py](ops/snapshots.py) 和本机已登记的 Ed25519 密钥。私钥、令牌和生产数据不得写入日志或提交到仓库。命令和字段见 [README](README.md)。
- 先执行 status 和 validate，校验通过后用 put 提交完整截面。核对日期、提单数和费用行数。同日修订须先核对版本，禁止遇到冲突自动覆盖。
- 逐个用 upload 提交原件，传入 put 回执的 id 作为 --snapshot-id，并指定 --bl。核对附件回执的字节数和 SHA-256。保留成功回执，单独处理失败项。
- 代码维护使用 main。验收仅用合成数据和独立测试库，严禁向生产接口写入测试数据。
