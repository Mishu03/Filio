# Dobby Ads — Media Manager

A full-stack file/image management app with nested folders, user-specific access, and an MCP server for AI assistant integration.

---

## Tech Stack

| Layer | Tech |
|---|---|
| Frontend | React + Vite |
| Backend | Node.js + Express |
| Database | MongoDB + Mongoose |
| Auth | JWT (bcryptjs) |
| File Storage | Multer (local disk) |
| MCP | Custom REST-based MCP server |

---

## Features

- **Signup / Login / Logout** — JWT-based auth, passwords hashed with bcrypt
- **Nested Folders** — Create folders inside folders (unlimited depth), like Google Drive
- **Folder Size** — Each folder shows cumulative size of all images, including nested folders at any depth
- **Upload Images** — Upload with custom name; supports drag & drop; max 10MB
- **User-Specific Access** — All data is scoped to the authenticated user
- **MCP Server (Bonus)** — Exposes create_folder, list_folders, upload_image, list_images, delete_folder, get_folder_size as MCP-compatible tools

---

## Getting Started

### Prerequisites
- Node.js 18+
- MongoDB (local or Atlas)

### Backend Setup

```bash
cd backend
npm install
cp .env.example .env   # Edit MONGO_URI and JWT_SECRET
npm run dev            # Runs on http://localhost:5000
```

### Frontend Setup

```bash
cd frontend
npm install
npm run dev            # Runs on http://localhost:3000
```

---

## Environment Variables

### Backend `.env`
```
PORT=5000
MONGO_URI=mongodb://localhost:27017/dobby-ads
JWT_SECRET=your_super_secret_key_here
CLIENT_URL=http://localhost:3000
BASE_URL=http://localhost:5000
```

### Frontend `.env`
```
VITE_API_URL=http://localhost:5000/api
```

---

## API Reference

### Auth
| Method | Endpoint | Description |
|---|---|---|
| POST | /api/auth/signup | Register new user |
| POST | /api/auth/login | Login |
| POST | /api/auth/logout | Logout |
| GET | /api/auth/me | Get current user |

### Folders
| Method | Endpoint | Description |
|---|---|---|
| GET | /api/folders?parentId= | List folders (root or children) |
| GET | /api/folders/:id | Get folder + breadcrumb |
| POST | /api/folders | Create folder |
| PUT | /api/folders/:id | Rename folder |
| DELETE | /api/folders/:id | Delete folder + all contents |

### Images
| Method | Endpoint | Description |
|---|---|---|
| GET | /api/images?folderId= | List images in folder |
| POST | /api/images | Upload image (multipart) |
| PUT | /api/images/:id | Rename image |
| DELETE | /api/images/:id | Delete image |

---

## MCP Server (Bonus)

The app exposes an MCP-compatible server so Claude Desktop or other AI assistants can interact with it.

### Discovery
```
GET /mcp/tools
```

### Execute Tool
```
POST /mcp/call
Authorization: Bearer <your_jwt_token>

{
  "tool": "create_folder",
  "arguments": {
    "name": "Campaigns",
    "parentName": "Projects"
  }
}
```

### Available Tools

| Tool | Description |
|---|---|
| `create_folder` | Create a folder, optionally inside another |
| `list_folders` | List folders at root or inside a parent |
| `upload_image` | Upload image to a folder from a URL |
| `list_images` | List images in a folder |
| `delete_folder` | Delete folder and all contents |
| `get_folder_size` | Get total size of folder including nested |

### Claude Desktop Config Example

Add to `claude_desktop_config.json`:
```json
{
  "mcpServers": {
    "dobby-ads": {
      "command": "node",
      "args": ["-e", "
        const https = require('https');
        // Minimal stdio bridge for HTTP MCP
        process.stdin.on('data', async (data) => {
          const msg = JSON.parse(data);
          // Forward to /mcp/call
        });
      "],
      "env": {
        "MCP_BASE_URL": "https://your-deployed-url.com/mcp",
        "MCP_TOKEN": "your_jwt_token_here"
      }
    }
  }
}
```

Or call the MCP endpoint directly from a custom Claude integration.

---

## Deployment

### Render.com (recommended)

**Backend:**
1. New Web Service → connect repo
2. Root: `backend/`
3. Build: `npm install`
4. Start: `node server.js`
5. Set env vars: `MONGO_URI`, `JWT_SECRET`, `BASE_URL`, `CLIENT_URL`

**Frontend:**
1. New Static Site → connect repo
2. Root: `frontend/`
3. Build: `npm run build`
4. Output: `dist`
5. Set: `VITE_API_URL=https://your-backend.onrender.com/api`

---

## Demo Credentials

After deploying, register via the signup page. For the assignment submission, use:

- **Email:** demo@dobbyads.com
- **Password:** demo123456

> Create this account after deployment via the signup form.

---

## Folder Size Algorithm

Folder size is calculated recursively:
1. Find all descendant folder IDs using BFS (breadth-first search)
2. Run MongoDB aggregation: `SUM(size)` for all images where `folder IN [self + all descendants]`

This is O(depth × branching) queries but correct at any depth. For production with very deep trees, a materialized path or MongoDB `$graphLookup` would be more efficient.
