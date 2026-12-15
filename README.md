# Pangu Shipping

航运项目。主分支为 `main`。

本仓库公开，仅存放可公开的源码和文档。业务数据、合同、账单、访问密钥和运行配置保留在仓库之外。

## 开发与发布

- 直接在 `main` 分支开发并提交，不另开分支。
- 部署远端（`origin`）：`ssh://shipping-git@198.84.104.201/pangu-shipping.git`
- 推送到 `main` 后服务器自动同步最新代码：

  ```sh
  git push origin main
  ```

- 查询服务器当前同步到的提交：

  ```sh
  ssh shipping-git@198.84.104.201 pangu-shipping-status
  ```

- GitHub 镜像：<https://github.com/fangwater/pangu-shipping>
