const mongoose = require('mongoose');

const folderSchema = new mongoose.Schema({
  name: {
    type: String,
    required: [true, 'Folder name is required'],
    trim: true,
    minlength: 1,
    maxlength: 100
  },
  owner: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  parent: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Folder',
    default: null  // null = root level
  },
  path: {
    type: String,
    default: ''  // Materialized path for quick ancestor queries e.g. "/id1/id2"
  }
}, { timestamps: true });

// Index for fast queries
folderSchema.index({ owner: 1, parent: 1 });
folderSchema.index({ owner: 1, path: 1 });

module.exports = mongoose.model('Folder', folderSchema);
