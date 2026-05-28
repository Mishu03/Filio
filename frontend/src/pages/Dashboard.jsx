import { useState, useEffect, useCallback } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { foldersAPI, imagesAPI } from '../services/api';
import { formatSize, formatDate, getErrorMessage } from '../utils/helpers';
import toast from 'react-hot-toast';
import {
  Folder, FolderPlus, Upload, LogOut, ChevronRight, Home,
  MoreVertical, Trash2, Pencil, X, Image as ImageIcon, Search,
  Loader2, FolderOpen, Check
} from 'lucide-react';
import styles from './Dashboard.module.css';

const Modal = ({ title, onClose, children }) => (
  <div className={styles.overlay} onClick={e => e.target === e.currentTarget && onClose()}>
    <div className={styles.modal}>
      <div className={styles.modalHeader}>
        <h3>{title}</h3>
        <button onClick={onClose} className={styles.closeBtn}><X size={18} /></button>
      </div>
      {children}
    </div>
  </div>
);

const FolderCard = ({ folder, onOpen, onRename, onDelete }) => {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <div className={styles.folderCard} onDoubleClick={() => onOpen(folder)}>
      <div className={styles.folderIcon}>
        <Folder size={32} strokeWidth={1.2} />
      </div>
      <div className={styles.folderInfo}>
        <span className={styles.folderName}>{folder.name}</span>
        <span className={styles.folderMeta}>
          {formatSize(folder.totalSize)} · {folder.imageCount || 0} img{folder.imageCount !== 1 ? 's' : ''}
        </span>
      </div>
      <div className={styles.cardMenu}>
        <button className={styles.menuBtn} onClick={e => { e.stopPropagation(); setMenuOpen(v => !v); }}>
          <MoreVertical size={15} />
        </button>
        {menuOpen && (
          <div className={styles.dropdown}>
            <button onClick={() => { setMenuOpen(false); onOpen(folder); }}>
              <FolderOpen size={14} /> Open
            </button>
            <button onClick={() => { setMenuOpen(false); onRename(folder); }}>
              <Pencil size={14} /> Rename
            </button>
            <button className={styles.danger} onClick={() => { setMenuOpen(false); onDelete(folder); }}>
              <Trash2 size={14} /> Delete
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

const ImageCard = ({ image, onDelete, onRename }) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const [imgError, setImgError] = useState(false);

  return (
    <div className={styles.imageCard}>
      <div className={styles.imageThumbnail}>
        {!imgError ? (
          <img src={image.url} alt={image.name} onError={() => setImgError(true)} />
        ) : (
          <div className={styles.imgFallback}><ImageIcon size={32} strokeWidth={1} /></div>
        )}
      </div>
      <div className={styles.imageInfo}>
        <span className={styles.imageName}>{image.name}</span>
        <span className={styles.imageMeta}>{formatSize(image.size)} · {formatDate(image.createdAt)}</span>
      </div>
      <div className={styles.cardMenu}>
        <button className={styles.menuBtn} onClick={e => { e.stopPropagation(); setMenuOpen(v => !v); }}>
          <MoreVertical size={15} />
        </button>
        {menuOpen && (
          <div className={styles.dropdown}>
            <a href={image.url} target="_blank" rel="noreferrer" onClick={() => setMenuOpen(false)}>
              <ImageIcon size={14} /> View
            </a>
            <button onClick={() => { setMenuOpen(false); onRename(image); }}>
              <Pencil size={14} /> Rename
            </button>
            <button className={styles.danger} onClick={() => { setMenuOpen(false); onDelete(image); }}>
              <Trash2 size={14} /> Delete
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export default function Dashboard() {
  const { folderId } = useParams();
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const [folders, setFolders] = useState([]);
  const [images, setImages] = useState([]);
  const [currentFolder, setCurrentFolder] = useState(null);
  const [breadcrumb, setBreadcrumb] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  // Modals
  const [showCreateFolder, setShowCreateFolder] = useState(false);
  const [showUpload, setShowUpload] = useState(false);
  const [showRename, setShowRename] = useState(null);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(null);

  // Form state
  const [newFolderName, setNewFolderName] = useState('');
  const [renameName, setRenameName] = useState('');
  const [uploadName, setUploadName] = useState('');
  const [uploadFile, setUploadFile] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [fRes, iRes] = await Promise.all([
        foldersAPI.list(folderId),
        folderId ? imagesAPI.list(folderId) : Promise.resolve({ data: { images: [] } })
      ]);
      setFolders(fRes.data.folders);
      setImages(iRes.data.images);

      if (folderId) {
        const fDetail = await foldersAPI.get(folderId);
        setCurrentFolder(fDetail.data.folder);
        setBreadcrumb(fDetail.data.breadcrumb);
      } else {
        setCurrentFolder(null);
        setBreadcrumb([]);
      }
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [folderId]);

  useEffect(() => { loadData(); }, [loadData]);

  const handleCreateFolder = async () => {
    if (!newFolderName.trim()) return toast.error('Enter a folder name');
    setSubmitting(true);
    try {
      await foldersAPI.create({ name: newFolderName, parentId: folderId });
      toast.success(`Folder "${newFolderName}" created`);
      setNewFolderName('');
      setShowCreateFolder(false);
      loadData();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpload = async () => {
    if (!uploadName.trim()) return toast.error('Enter an image name');
    if (!uploadFile) return toast.error('Select an image');
    if (!folderId) return toast.error('Open a folder first');
    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append('name', uploadName);
      fd.append('image', uploadFile);
      fd.append('folderId', folderId);
      await imagesAPI.upload(fd);
      toast.success('Image uploaded!');
      setUploadName('');
      setUploadFile(null);
      setShowUpload(false);
      loadData();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleRename = async () => {
    if (!renameName.trim()) return toast.error('Enter a name');
    setSubmitting(true);
    try {
      if (showRename.type === 'folder') {
        await foldersAPI.rename(showRename.item._id, renameName);
      } else {
        await imagesAPI.rename(showRename.item._id, renameName);
      }
      toast.success('Renamed!');
      setShowRename(null);
      loadData();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    setSubmitting(true);
    try {
      if (showDeleteConfirm.type === 'folder') {
        await foldersAPI.delete(showDeleteConfirm.item._id);
        toast.success('Folder deleted');
      } else {
        await imagesAPI.delete(showDeleteConfirm.item._id);
        toast.success('Image deleted');
      }
      setShowDeleteConfirm(null);
      loadData();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const filteredFolders = folders.filter(f => f.name.toLowerCase().includes(search.toLowerCase()));
  const filteredImages = images.filter(i => i.name.toLowerCase().includes(search.toLowerCase()));

  return (
    <div className={styles.page}>
      {/* Sidebar */}
      <aside className={styles.sidebar}>
        <div className={styles.brand}>
          <Folder size={22} strokeWidth={1.5} />
          <span>Dobby Ads</span>
        </div>
        <nav className={styles.nav}>
          <button className={`${styles.navItem} ${!folderId ? styles.active : ''}`} onClick={() => navigate('/')}>
            <Home size={16} /> My Drive
          </button>
        </nav>
        <div className={styles.userSection}>
          <div className={styles.avatar}>{user?.name?.[0]?.toUpperCase()}</div>
          <div className={styles.userInfo}>
            <span className={styles.userName}>{user?.name}</span>
            <span className={styles.userEmail}>{user?.email}</span>
          </div>
          <button className={styles.logoutBtn} onClick={handleLogout} title="Logout">
            <LogOut size={16} />
          </button>
        </div>
      </aside>

      {/* Main */}
      <main className={styles.main}>
        {/* Toolbar */}
        <div className={styles.toolbar}>
          <div className={styles.breadcrumb}>
            <button onClick={() => navigate('/')} className={styles.breadItem}>
              <Home size={14} /> Drive
            </button>
            {breadcrumb.map(b => (
              <span key={b.id} className={styles.breadRow}>
                <ChevronRight size={14} className={styles.breadSep} />
                <button className={styles.breadItem} onClick={() => navigate(`/folder/${b.id}`)}>{b.name}</button>
              </span>
            ))}
            {currentFolder && (
              <span className={styles.breadRow}>
                <ChevronRight size={14} className={styles.breadSep} />
                <span className={styles.breadCurrent}>{currentFolder.name}</span>
              </span>
            )}
          </div>
          <div className={styles.toolbarRight}>
            <div className={styles.searchBox}>
              <Search size={14} className={styles.searchIcon} />
              <input placeholder="Search..." value={search} onChange={e => setSearch(e.target.value)} className={styles.searchInput} />
            </div>
            <button className={styles.btn} onClick={() => setShowCreateFolder(true)}>
              <FolderPlus size={15} /> New Folder
            </button>
            {folderId && (
              <button className={`${styles.btn} ${styles.btnAccent}`} onClick={() => setShowUpload(true)}>
                <Upload size={15} /> Upload
              </button>
            )}
          </div>
        </div>

        {/* Content */}
        {loading ? (
          <div className={styles.loadingState}>
            <Loader2 size={28} className={styles.spinBig} />
            <span>Loading...</span>
          </div>
        ) : (
          <div className={styles.content}>
            {filteredFolders.length === 0 && filteredImages.length === 0 ? (
              <div className={styles.emptyState}>
                <Folder size={56} strokeWidth={0.7} className={styles.emptyIcon} />
                <p className={styles.emptyTitle}>{search ? 'No results found' : 'Empty here'}</p>
                <p className={styles.emptySub}>
                  {search ? 'Try a different search term' : folderId ? 'Upload images or create subfolders' : 'Create a folder to get started'}
                </p>
              </div>
            ) : (
              <>
                {filteredFolders.length > 0 && (
                  <section className={styles.section}>
                    <h2 className={styles.sectionTitle}>Folders</h2>
                    <div className={styles.grid}>
                      {filteredFolders.map(f => (
                        <FolderCard
                          key={f._id}
                          folder={f}
                          onOpen={f => navigate(`/folder/${f._id}`)}
                          onRename={f => { setShowRename({ type: 'folder', item: f }); setRenameName(f.name); }}
                          onDelete={f => setShowDeleteConfirm({ type: 'folder', item: f })}
                        />
                      ))}
                    </div>
                  </section>
                )}
                {filteredImages.length > 0 && (
                  <section className={styles.section}>
                    <h2 className={styles.sectionTitle}>Images</h2>
                    <div className={styles.imageGrid}>
                      {filteredImages.map(img => (
                        <ImageCard
                          key={img._id}
                          image={img}
                          onDelete={img => setShowDeleteConfirm({ type: 'image', item: img })}
                          onRename={img => { setShowRename({ type: 'image', item: img }); setRenameName(img.name); }}
                        />
                      ))}
                    </div>
                  </section>
                )}
              </>
            )}
          </div>
        )}
      </main>

      {/* Create Folder Modal */}
      {showCreateFolder && (
        <Modal title="New Folder" onClose={() => { setShowCreateFolder(false); setNewFolderName(''); }}>
          <div className={styles.modalBody}>
            <div className={styles.field}>
              <label>Folder Name</label>
              <input
                autoFocus
                placeholder="e.g. Campaigns"
                value={newFolderName}
                onChange={e => setNewFolderName(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && handleCreateFolder()}
              />
            </div>
            {folderId && <p className={styles.hint}>Creating inside: <b>{currentFolder?.name}</b></p>}
            <div className={styles.modalActions}>
              <button className={styles.btnOutline} onClick={() => setShowCreateFolder(false)}>Cancel</button>
              <button className={styles.btnPrimary} onClick={handleCreateFolder} disabled={submitting}>
                {submitting ? <Loader2 size={15} className={styles.spin} /> : <><Check size={15} /> Create</>}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* Upload Modal */}
      {showUpload && (
        <Modal title="Upload Image" onClose={() => { setShowUpload(false); setUploadName(''); setUploadFile(null); }}>
          <div className={styles.modalBody}>
            <div className={styles.field}>
              <label>Image Name *</label>
              <input
                autoFocus
                placeholder="Descriptive name"
                value={uploadName}
                onChange={e => setUploadName(e.target.value)}
              />
            </div>
            <div className={styles.field}>
              <label>Image File *</label>
              <div
                className={`${styles.dropzone} ${dragOver ? styles.dropOver : ''} ${uploadFile ? styles.dropDone : ''}`}
                onDragOver={e => { e.preventDefault(); setDragOver(true); }}
                onDragLeave={() => setDragOver(false)}
                onDrop={e => { e.preventDefault(); setDragOver(false); const f = e.dataTransfer.files[0]; if (f) { setUploadFile(f); if (!uploadName) setUploadName(f.name.replace(/\.[^/.]+$/, '')); } }}
                onClick={() => document.getElementById('fileInput').click()}
              >
                {uploadFile ? (
                  <div className={styles.filePreview}>
                    <img src={URL.createObjectURL(uploadFile)} alt="preview" />
                    <span>{uploadFile.name}</span>
                  </div>
                ) : (
                  <>
                    <Upload size={28} strokeWidth={1} className={styles.uploadIcon} />
                    <p>Drag & drop or <span>browse</span></p>
                    <p className={styles.hint}>Max 10MB · JPEG, PNG, GIF, WebP</p>
                  </>
                )}
                <input
                  id="fileInput"
                  type="file"
                  accept="image/*"
                  style={{ display: 'none' }}
                  onChange={e => { const f = e.target.files[0]; if (f) { setUploadFile(f); if (!uploadName) setUploadName(f.name.replace(/\.[^/.]+$/, '')); } }}
                />
              </div>
            </div>
            <div className={styles.modalActions}>
              <button className={styles.btnOutline} onClick={() => setShowUpload(false)}>Cancel</button>
              <button className={styles.btnPrimary} onClick={handleUpload} disabled={submitting}>
                {submitting ? <Loader2 size={15} className={styles.spin} /> : <><Upload size={15} /> Upload</>}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* Rename Modal */}
      {showRename && (
        <Modal title={`Rename ${showRename.type}`} onClose={() => setShowRename(null)}>
          <div className={styles.modalBody}>
            <div className={styles.field}>
              <label>New Name</label>
              <input
                autoFocus
                value={renameName}
                onChange={e => setRenameName(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && handleRename()}
              />
            </div>
            <div className={styles.modalActions}>
              <button className={styles.btnOutline} onClick={() => setShowRename(null)}>Cancel</button>
              <button className={styles.btnPrimary} onClick={handleRename} disabled={submitting}>
                {submitting ? <Loader2 size={15} className={styles.spin} /> : <><Check size={15} /> Rename</>}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* Delete Confirm Modal */}
      {showDeleteConfirm && (
        <Modal title="Confirm Delete" onClose={() => setShowDeleteConfirm(null)}>
          <div className={styles.modalBody}>
            <p className={styles.deleteWarning}>
              {showDeleteConfirm.type === 'folder'
                ? `Delete folder "${showDeleteConfirm.item.name}" and all its contents? This cannot be undone.`
                : `Delete image "${showDeleteConfirm.item.name}"? This cannot be undone.`}
            </p>
            <div className={styles.modalActions}>
              <button className={styles.btnOutline} onClick={() => setShowDeleteConfirm(null)}>Cancel</button>
              <button className={styles.btnDanger} onClick={handleDelete} disabled={submitting}>
                {submitting ? <Loader2 size={15} className={styles.spin} /> : <><Trash2 size={15} /> Delete</>}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
