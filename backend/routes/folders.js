const express = require('express');
const router = express.Router();
const Folder = require('../models/Folder');
const Image = require('../models/Image');
const { protect } = require('../middleware/auth');

// Helper: Get all descendant folder IDs (including self)
const getAllDescendantIds = async (folderId, ownerId) => {
  const allIds = [folderId];
  const queue = [folderId];

  while (queue.length > 0) {
    const currentId = queue.shift();
    const children = await Folder.find({ parent: currentId, owner: ownerId }).select('_id');
    const childIds = children.map(c => c._id);
    allIds.push(...childIds);
    queue.push(...childIds);
  }

  return allIds;
};

// Helper: Calculate total size of a folder (images in folder + all nested folders)
const calculateFolderSize = async (folderId, ownerId) => {
  const allIds = await getAllDescendantIds(folderId, ownerId);
  const result = await Image.aggregate([
    { $match: { folder: { $in: allIds }, owner: ownerId } },
    { $group: { _id: null, totalSize: { $sum: '$size' } } }
  ]);
  return result.length > 0 ? result[0].totalSize : 0;
};

// @GET /api/folders - Get root folders or children of a parent
router.get('/', protect, async (req, res) => {
  try {
    const { parentId } = req.query;
    const query = {
      owner: req.user._id,
      parent: parentId ? parentId : null
    };

    const folders = await Folder.find(query).sort({ createdAt: -1 });

    // Attach size and image count to each folder
    const foldersWithMeta = await Promise.all(folders.map(async (folder) => {
      const size = await calculateFolderSize(folder._id, req.user._id);
      const allIds = await getAllDescendantIds(folder._id, req.user._id);
      const imageCount = await Image.countDocuments({ folder: { $in: allIds }, owner: req.user._id });
      return {
        ...folder.toObject(),
        totalSize: size,
        imageCount
      };
    }));

    res.json({ success: true, folders: foldersWithMeta });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// @GET /api/folders/:id - Get single folder with breadcrumb
router.get('/:id', protect, async (req, res) => {
  try {
    const folder = await Folder.findOne({ _id: req.params.id, owner: req.user._id });
    if (!folder) {
      return res.status(404).json({ success: false, message: 'Folder not found' });
    }

    const size = await calculateFolderSize(folder._id, req.user._id);

    // Build breadcrumb
    const breadcrumb = [];
    let current = folder;
    while (current.parent) {
      const parent = await Folder.findById(current.parent);
      if (!parent) break;
      breadcrumb.unshift({ id: parent._id, name: parent.name });
      current = parent;
    }

    res.json({
      success: true,
      folder: { ...folder.toObject(), totalSize: size },
      breadcrumb
    });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// @POST /api/folders - Create a folder
router.post('/', protect, async (req, res) => {
  try {
    const { name, parentId } = req.body;

    if (!name || !name.trim()) {
      return res.status(400).json({ success: false, message: 'Folder name is required' });
    }

    // Verify parent belongs to user if provided
    let parentPath = '';
    if (parentId) {
      const parentFolder = await Folder.findOne({ _id: parentId, owner: req.user._id });
      if (!parentFolder) {
        return res.status(404).json({ success: false, message: 'Parent folder not found' });
      }
      parentPath = parentFolder.path + '/' + parentFolder._id;
    }

    // Check for duplicate name in same parent
    const existing = await Folder.findOne({
      name: name.trim(),
      parent: parentId || null,
      owner: req.user._id
    });
    if (existing) {
      return res.status(409).json({ success: false, message: 'A folder with this name already exists here' });
    }

    const folder = await Folder.create({
      name: name.trim(),
      owner: req.user._id,
      parent: parentId || null,
      path: parentPath
    });

    res.status(201).json({
      success: true,
      message: 'Folder created',
      folder: { ...folder.toObject(), totalSize: 0, imageCount: 0 }
    });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// @PUT /api/folders/:id - Rename a folder
router.put('/:id', protect, async (req, res) => {
  try {
    const { name } = req.body;
    if (!name || !name.trim()) {
      return res.status(400).json({ success: false, message: 'Folder name is required' });
    }

    const folder = await Folder.findOneAndUpdate(
      { _id: req.params.id, owner: req.user._id },
      { name: name.trim() },
      { new: true }
    );

    if (!folder) {
      return res.status(404).json({ success: false, message: 'Folder not found' });
    }

    res.json({ success: true, message: 'Folder renamed', folder });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// @DELETE /api/folders/:id - Delete folder and all contents
router.delete('/:id', protect, async (req, res) => {
  try {
    const folder = await Folder.findOne({ _id: req.params.id, owner: req.user._id });
    if (!folder) {
      return res.status(404).json({ success: false, message: 'Folder not found' });
    }

    // Get all descendant IDs
    const allIds = await getAllDescendantIds(folder._id, req.user._id);

    // Delete all images in these folders
    const fs = require('fs');
    const path = require('path');
    const images = await Image.find({ folder: { $in: allIds }, owner: req.user._id });
    for (const img of images) {
      const filePath = path.join(__dirname, '..', 'uploads', img.filename);
      if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    }
    await Image.deleteMany({ folder: { $in: allIds }, owner: req.user._id });

    // Delete all folders
    await Folder.deleteMany({ _id: { $in: allIds }, owner: req.user._id });

    res.json({ success: true, message: 'Folder and all contents deleted' });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

module.exports = router;
module.exports.getAllDescendantIds = getAllDescendantIds;
module.exports.calculateFolderSize = calculateFolderSize;
