import { useEffect, useState } from 'react'
import { FileSpreadsheet, FileText, Images, X, Upload } from 'lucide-react'
import ProductImportModal from '../../../components/ProductImportModal.jsx'
import DesignCatalogueImportModal from '../../../components/designCatalogue/DesignCatalogueImportModal.jsx'
import api from '../../../config/api.js'

// "Import (Excel / PDF)" — pick the file type, then the existing two-step importer
// (parse → review rows → save) does the work.
export default function BulkUploadProducts({ onClose, onDone }) {
  const [mode, setMode] = useState(null)
  const [categories, setCategories] = useState([])
  const [brands, setBrands] = useState([])

  useEffect(() => {
    api.get('/products/filter-options')
      .then(res => { setCategories(res?.data?.categories || []); setBrands(res?.data?.brands || []) })
      .catch(() => { setCategories([]); setBrands([]) })
  }, [])

  if (mode === 'catalogue') {
    return <DesignCatalogueImportModal open onClose={onClose} onDone={onDone} />
  }
  if (mode) {
    return (
      <ProductImportModal
        open
        mode={mode}
        categories={categories}
        brands={brands}
        onClose={onClose}
        onImported={() => onDone?.()}
      />
    )
  }

  const choice = (key, icon, title, desc) => (
    <button
      type="button"
      onClick={() => setMode(key)}
      style={{
        display:'flex', alignItems:'center', gap:12, width:'100%', textAlign:'left',
        padding:'14px 16px', border:'1px solid var(--border)', borderRadius:10,
        background:'var(--surface)', cursor:'pointer',
      }}
      onMouseEnter={e => { e.currentTarget.style.borderColor = '#FD5C02'; e.currentTarget.style.background = '#FFF3EC' }}
      onMouseLeave={e => { e.currentTarget.style.borderColor = 'var(--border)'; e.currentTarget.style.background = 'var(--surface)' }}
    >
      <div style={{ width:40, height:40, borderRadius:9, background:'#FFF3EC', display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0, color:'#FD5C02' }}>
        {icon}
      </div>
      <div>
        <div style={{ fontSize:14, fontWeight:700, color:'var(--text)' }}>{title}</div>
        <div style={{ fontSize:12, color:'var(--text-muted)', marginTop:2 }}>{desc}</div>
      </div>
    </button>
  )

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" style={{ maxWidth:480, width:'100%' }} onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <div style={{ display:'flex', alignItems:'center', gap:8 }}>
            <Upload size={16} style={{ color:'var(--primary)' }}/>
            <span className="modal-title">Import Products</span>
          </div>
          <button className="modal-close" onClick={onClose}><X size={16}/></button>
        </div>
        <div className="modal-body" style={{ display:'flex', flexDirection:'column', gap:10 }}>
          {choice('excel', <FileSpreadsheet size={20}/>, 'Excel file', 'Upload an .xlsx or .csv product sheet. You review every row before it is saved.')}
          {choice('pdf', <FileText size={20}/>, 'PDF price list', 'Read products from a PDF catalogue or price list, then review and save.')}
          {choice('catalogue', <Images size={20}/>, 'Design Catalogue PDF (With Images)', 'Read a picture-based design catalogue. Names, details and images are extracted for you to review and edit before saving.')}
        </div>
        <div className="modal-footer">
          <button className="btn btn-secondary" onClick={onClose}>Cancel</button>
        </div>
      </div>
    </div>
  )
}
