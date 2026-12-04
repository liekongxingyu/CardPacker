# CardPacker Pro 接口文档

- **基础地址**: `http://localhost:3001`
- **数据格式**: `application/json`
- **通用响应格式**:
  ```json
  {
    "success": true,
    "data": {},
    "error": "错误信息（仅在 success 为 false 时出现）"
  }
  ```

---

## 1. 健康检查

### `GET /health`
检查后端服务是否正常运行。

- **响应示例**:
  ```json
  {
    "status": "ok",
    "timestamp": "2026-12-04T06:54:00.000Z"
  }
  ```

---

## 2. 工作区配置 (`/api/config`)

### `GET /api/config`
获取当前工作区路径配置及对应模式下的工程列表。

- **Query 参数**:
  - `mode` (可选): `'character'`（默认）或 `'worldbook'`
- **响应 `data`**:
  ```json
  {
    "workspaceRoot": "D:\\...\\cards",
    "defaultWorkspaceRoot": "D:\\...\\cards",
    "worldbookWorkspaceRoot": "D:\\...\\worldbooks",
    "defaultWorldbookWorkspaceRoot": "D:\\...\\worldbooks",
    "exists": true,
    "projects": ["工程A", "工程B"]
  }
  ```

### `POST /api/config/workspace`
切换指定模式的工作区扫描根目录。

- **请求体**:
  ```json
  {
    "path": "D:\\MyProjects\\Cards",
    "mode": "character"
  }
  ```
- **响应 `data`**: 同 `GET /api/config`

### `POST /api/config/reset-workspace`
将指定模式的工作区路径重置为默认目录。

- **请求体**:
  ```json
  {
    "mode": "character"
  }
  ```
- **响应 `data`**: 同 `GET /api/config`

### `POST /api/config/browse`
在服务端调用系统文件夹选择对话框（Windows PowerShell）选择目录。

- **请求体**:
  ```json
  {
    "mode": "character"
  }
  ```
- **响应 `data`**:
  ```json
  {
    "cancelled": false,
    "path": "D:\\Selected\\Folder"
  }
  ```

---

## 3. 角色卡工程 (`/api/projects`)

### `GET /api/projects`
获取角色卡工作区下所有可用工程文件夹名称列表。

- **响应 `data`**: `string[]`

### `GET /api/projects/:name`
扫描指定角色卡工程目录并与本地快照合并，返回工程详情。

- **路径参数**: `name` — 工程文件夹名称
- **响应 `data`**:
  ```json
  {
    "name": "工程A",
    "meta": {
      "cardName": "角色名",
      "tags": "标签1, 标签2",
      "cardDescription": "角色描述",
      "firstMes": "开场白",
      "creator": "作者",
      "characterVersion": "1.0"
    },
    "entries": [
      {
        "filename": "entry.json",
        "relPath": "entry.json",
        "fullPath": "D:\\...\\entry.json",
        "isValid": true,
        "errorMsg": null,
        "triggerKey": "关键词",
        "lightType": "selective",
        "position": "before_char",
        "enabled": true,
        "isNew": false
      }
    ],
    "snapshotLastUpdated": "2026-12-04T06:00:00.000Z"
  }
  ```

### `POST /api/projects/:name/save`
保存角色卡工程快照。

- **路径参数**: `name` — 工程文件夹名称
- **请求体**:
  ```json
  {
    "meta": { ... },
    "entries": [
      {
        "relPath": "entry.json",
        "triggerKey": "关键词",
        "lightType": "selective",
        "position": "before_char",
        "enabled": true
      }
    ]
  }
  ```
- **响应 `data`**: `{ "savedAt": "2026-12-04T06:54:00.000Z" }`

### `POST /api/projects/:name/export`
保存快照并组装 SillyTavern V3 角色卡 JSON，以文件流形式返回下载。

- **路径参数**: `name` — 工程文件夹名称
- **请求体**: 同 `POST /api/projects/:name/save`
- **响应**: 二进制 JSON 文件流（`Content-Disposition: attachment`）

---

## 4. 世界书工程 (`/api/worldbooks`)

### `GET /api/worldbooks`
获取世界书工作区下所有可用工程文件夹名称列表。

- **响应 `data`**: `string[]`

### `GET /api/worldbooks/:name`
扫描指定世界书工程目录并与本地快照合并，返回世界书详情。

- **路径参数**: `name` — 世界书工程文件夹名称
- **响应 `data`**:
  ```json
  {
    "name": "世界书A",
    "meta": {
      "name": "世界书A",
      "description": "简介",
      "scanDepth": 4,
      "tokenBudget": 2048,
      "recursiveScanning": false
    },
    "entries": [ ... ],
    "snapshotLastUpdated": "2026-12-04T06:00:00.000Z"
  }
  ```

### `POST /api/worldbooks/:name/save`
保存世界书工程快照。

- **路径参数**: `name` — 世界书工程文件夹名称
- **请求体**:
  ```json
  {
    "meta": { "name": "世界书A", "description": "简介" },
    "entries": [
      {
        "relPath": "lore.json",
        "triggerKey": "关键词",
        "lightType": "constant",
        "position": "after_char",
        "enabled": true
      }
    ]
  }
  ```
- **响应 `data`**: `{ "savedAt": "2026-12-04T06:54:00.000Z" }`

### `POST /api/worldbooks/:name/export`
保存快照并组装独立世界书（Lorebook）JSON，以文件流形式返回下载。

- **路径参数**: `name` — 世界书工程文件夹名称
- **请求体**: 同 `POST /api/worldbooks/:name/save`
- **响应**: 二进制 JSON 文件流（`Content-Disposition: attachment`）
