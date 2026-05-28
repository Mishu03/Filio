/**
 * MCP (Model Context Protocol) compatible endpoint
 * Exposes backend actions as tools that AI assistants like Claude Desktop can use
 *
 * MCP Spec: Tools are discovered via GET /mcp/tools
 * Tools are called via POST /mcp/call with { tool, arguments }
 */
const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { v4: uuidv4 } = require('uuid');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const Folder = require('../models/Folder');
const Image = require('../models/Image');
const { getAllDescendantIds } = require('./folders');

// MCP Auth middleware (accepts token in Authorization header or query param)
const mcpAuth = async (req, res, next) => {
  let token = req.headers['authorization']?.replace('Bearer ', '') || req.query.token;
  if (!token) {
    return res.status(401).json({ error: 'Authentication required. Pass Bearer token in Authorization header.' });
  }
  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.user = await User.findById(decoded.id);
    if (!req.user) throw new Error('User not found');
    next();
  } catch {
    res.status(401).json({ error: 'Invalid token' });
  }
};

// MCP Tool Definitions
const TOOLS = [
  {
    name: 'create_folder',
    description: 'Create a new folder. Can create nested folders by specifying a parent folder name or ID.',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Name for the new folder' },
        parentName: { type: 'string', description: 'Name of the parent folder (optional). If provided, folder is created inside this parent.' },
        parentId: { type: 'string', description: 'ID of the parent folder (optional). Takes precedence over parentName.' }
      },
      required: ['name']
    }
  },
  {
    name: 'list_folders',
    description: 'List all folders. Optionally list contents of a specific folder.',
    inputSchema: {
      type: 'object',
      properties: {
        parentName: { type: 'string', description: 'Name of folder to list contents of (optional). If omitted, lists root folders.' },
        parentId: { type: 'string', description: 'ID of folder to list contents of (optional).' }
      }
    }
  },
  {
    name: 'upload_image',
    description: 'Upload an image to a folder from a URL.',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Display name for the image' },
        imageUrl: { type: 'string', description: 'URL of the image to upload' },
        folderName: { type: 'string', description: 'Name of the target folder' },
        folderId: { type: 'string', description: 'ID of the target folder (takes precedence over folderName)' }
      },
      required: ['name', 'imageUrl']
    }
  },
  {
    name: 'list_images',
    description: 'List images in a specific folder.',
    inputSchema: {
      type: 'object',
      properties: {
        folderName: { type: 'string', description: 'Name of the folder to list images from' },
        folderId: { type: 'string', description: 'ID of the folder (takes precedence over folderName)' }
      },
      required: []
    }
  },
  {
    name: 'delete_folder',
    description: 'Delete a folder and all its contents.',
    inputSchema: {
      type: 'object',
      properties: {
        folderName: { type: 'string', description: 'Name of the folder to delete' },
        folderId: { type: 'string', description: 'ID of the folder (takes precedence)' }
      }
    }
  },
  {
    name: 'get_folder_size',
    description: 'Get the total size of a folder including all nested contents.',
    inputSchema: {
      type: 'object',
      properties: {
        folderName: { type: 'string', description: 'Name of the folder' },
        folderId: { type: 'string', description: 'ID of the folder (takes precedence)' }
      }
    }
  }
];

// GET /mcp/tools - List available tools (MCP discovery)
router.get('/tools', (req, res) => {
  res.json({
    tools: TOOLS,
    description: 'Dobby Ads MCP Server - Manage folders and images via AI assistant',
    version: '1.0.0'
  });
});

// Helper: find folder by name or id
const findFolder = async (userId, folderId, folderName, parentId = undefined) => {
  if (folderId) {
    return Folder.findOne({ _id: folderId, owner: userId });
  }
  if (folderName) {
    const query = { name: folderName, owner: userId };
    if (parentId !== undefined) query.parent = parentId;
    return Folder.findOne(query);
  }
  return null;
};

// POST /mcp/call - Execute a tool
router.post('/call', mcpAuth, async (req, res) => {
  const { tool, arguments: args = {} } = req.body;

  if (!tool) {
    return res.status(400).json({ error: 'Missing "tool" field' });
  }

  try {
    switch (tool) {
      case 'create_folder': {
        const { name, parentName, parentId } = args;
        if (!name) return res.status(400).json({ error: 'Folder name is required' });

        let resolvedParentId = parentId || null;

        if (!resolvedParentId && parentName) {
          const parent = await Folder.findOne({ name: parentName, owner: req.user._id });
          if (!parent) return res.json({ result: `Parent folder "${parentName}" not found`, success: false });
          resolvedParentId = parent._id;
        }

        let parentPath = '';
        if (resolvedParentId) {
          const pf = await Folder.findById(resolvedParentId);
          if (pf) parentPath = pf.path + '/' + pf._id;
        }

        const existing = await Folder.findOne({ name, parent: resolvedParentId, owner: req.user._id });
        if (existing) {
          return res.json({ result: `Folder "${name}" already exists here`, success: false, folder: existing });
        }

        const folder = await Folder.create({
          name, owner: req.user._id, parent: resolvedParentId, path: parentPath
        });

        return res.json({
          result: `Folder "${name}" created successfully${parentName ? ` inside "${parentName}"` : ''}`,
          success: true,
          folder
        });
      }

      case 'list_folders': {
        const { parentName, parentId } = args;
        let resolvedParentId = parentId || null;

        if (!resolvedParentId && parentName) {
          const parent = await Folder.findOne({ name: parentName, owner: req.user._id });
          if (!parent) return res.json({ result: `Folder "${parentName}" not found`, success: false });
          resolvedParentId = parent._id;
        }

        const folders = await Folder.find({ owner: req.user._id, parent: resolvedParentId }).sort({ createdAt: -1 });

        const foldersWithSize = await Promise.all(folders.map(async (f) => {
          const allIds = await getAllDescendantIds(f._id, req.user._id);
          const sizeResult = await Image.aggregate([
            { $match: { folder: { $in: allIds }, owner: req.user._id } },
            { $group: { _id: null, total: { $sum: '$size' } } }
          ]);
          return { id: f._id, name: f.name, totalSize: sizeResult[0]?.total || 0 };
        }));

        return res.json({
          result: `Found ${folders.length} folder(s)${parentName ? ` in "${parentName}"` : ' at root'}`,
          success: true,
          folders: foldersWithSize
        });
      }

      case 'list_images': {
        const { folderName, folderId } = args;
        const folder = await findFolder(req.user._id, folderId, folderName);
        if (!folder) return res.json({ result: 'Folder not found', success: false });

        const images = await Image.find({ folder: folder._id, owner: req.user._id }).sort({ createdAt: -1 });
        return res.json({
          result: `Found ${images.length} image(s) in "${folder.name}"`,
          success: true,
          images: images.map(i => ({ id: i._id, name: i.name, size: i.size, url: i.url }))
        });
      }

      case 'upload_image': {
        const { name, imageUrl, folderName, folderId } = args;
        if (!name || !imageUrl) return res.status(400).json({ error: 'name and imageUrl are required' });

        const folder = await findFolder(req.user._id, folderId, folderName);
        if (!folder) return res.json({ result: 'Folder not found', success: false });

        // Download image from URL
        const https = require('https');
        const http = require('http');
        const uploadDir = path.join(__dirname, '..', 'uploads');
        if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

        const ext = path.extname(new URL(imageUrl).pathname) || '.jpg';
        const filename = `${uuidv4()}${ext}`;
        const filePath = path.join(uploadDir, filename);

        await new Promise((resolve, reject) => {
          const protocol = imageUrl.startsWith('https') ? https : http;
          const file = fs.createWriteStream(filePath);
          protocol.get(imageUrl, (response) => {
            response.pipe(file);
            file.on('finish', () => { file.close(); resolve(); });
          }).on('error', (err) => { fs.unlinkSync(filePath); reject(err); });
        });

        const stats = fs.statSync(filePath);
        const baseUrl = process.env.BASE_URL || `http://localhost:${process.env.PORT || 5000}`;

        const image = await Image.create({
          name, filename, originalName: filename,
          mimetype: `image/${ext.replace('.', '')}`,
          size: stats.size,
          url: `${baseUrl}/uploads/${filename}`,
          folder: folder._id, owner: req.user._id
        });

        return res.json({
          result: `Image "${name}" uploaded to "${folder.name}"`,
          success: true, image
        });
      }

      case 'delete_folder': {
        const { folderName, folderId } = args;
        const folder = await findFolder(req.user._id, folderId, folderName);
        if (!folder) return res.json({ result: 'Folder not found', success: false });

        const allIds = await getAllDescendantIds(folder._id, req.user._id);
        const images = await Image.find({ folder: { $in: allIds }, owner: req.user._id });
        for (const img of images) {
          const fp = path.join(__dirname, '..', 'uploads', img.filename);
          if (fs.existsSync(fp)) fs.unlinkSync(fp);
        }
        await Image.deleteMany({ folder: { $in: allIds }, owner: req.user._id });
        await Folder.deleteMany({ _id: { $in: allIds }, owner: req.user._id });

        return res.json({ result: `Folder "${folder.name}" and all contents deleted`, success: true });
      }

      case 'get_folder_size': {
        const { folderName, folderId } = args;
        const folder = await findFolder(req.user._id, folderId, folderName);
        if (!folder) return res.json({ result: 'Folder not found', success: false });

        const allIds = await getAllDescendantIds(folder._id, req.user._id);
        const result = await Image.aggregate([
          { $match: { folder: { $in: allIds }, owner: req.user._id } },
          { $group: { _id: null, totalSize: { $sum: '$size' }, count: { $sum: 1 } } }
        ]);
        const totalSize = result[0]?.totalSize || 0;
        const count = result[0]?.count || 0;
        const formatted = totalSize > 1024 * 1024
          ? `${(totalSize / (1024 * 1024)).toFixed(2)} MB`
          : `${(totalSize / 1024).toFixed(2)} KB`;

        return res.json({
          result: `Folder "${folder.name}" contains ${count} image(s) totaling ${formatted}`,
          success: true, totalSize, imageCount: count
        });
      }

      default:
        return res.status(404).json({ error: `Unknown tool: ${tool}` });
    }
  } catch (err) {
    console.error('MCP error:', err);
    res.status(500).json({ error: err.message || 'Tool execution failed' });
  }
});

// GET /mcp/info - Server info for Claude Desktop config
router.get('/info', (req, res) => {
  const baseUrl = process.env.BASE_URL || `http://localhost:${process.env.PORT || 5000}`;
  res.json({
    name: 'dobby-ads-mcp',
    version: '1.0.0',
    description: 'Dobby Ads MCP Server',
    endpoints: {
      tools: `${baseUrl}/mcp/tools`,
      call: `${baseUrl}/mcp/call`
    },
    auth: 'Bearer token in Authorization header',
    usage: {
      example: {
        tool: 'create_folder',
        arguments: { name: 'Campaigns', parentName: 'Projects' }
      }
    }
  });
});

module.exports = router;
